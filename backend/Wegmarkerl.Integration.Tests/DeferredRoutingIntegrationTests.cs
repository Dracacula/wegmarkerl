using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.Extensions.DependencyInjection;
using Wegmarkerl.API.Json;
using Wegmarkerl.Businesslogic.Interfaces;
using Wegmarkerl.Entities.DTOs;
using Wegmarkerl.Entities.Enums;
using Wegmarkerl.Entities.Helpers;
using Xunit;

namespace Wegmarkerl.Integration.Tests;

public sealed class DeferredRoutingIntegrationTests
{
    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        Converters = { new JsonStringEnumConverter(), new TimeOnlyJsonConverter() }
    };

    private static async Task<(Guid TripId, Guid DayId)> CreateTripWithUserAsync(HttpClient client, string email)
    {
        await GoogleMapsSettingsTests.RegisterAdminAsync(client, email);

        var tripResp = await client.PostAsJsonAsync("/api/trips", new CreateTripRequest("Async Route Trip", null, null, null));
        tripResp.EnsureSuccessStatusCode();
        var trip = (await tripResp.Content.ReadFromJsonAsync<TripDetailDto>(JsonOptions))!;
        return (trip.Id, trip.Days[0].Id);
    }

    [Fact]
    public async Task CreateStop_ReturnsImmediatelyWithPendingLeg_ThenSettlesAsynchronously()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var client = factory.CreateCookieClient();
        var (tripId, dayId) = await CreateTripWithUserAsync(client, "deferred-create@wegmarkerl.test");

        var routerStarted = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        var releaseRouter = new TaskCompletionSource<RouteResult?>(TaskCreationOptions.RunContinuationsAsynchronously);

        factory.FakeRouter.CustomHandler = async (_, ct) =>
        {
            routerStarted.TrySetResult();
            return await releaseRouter.Task.WaitAsync(ct);
        };

        await client.PostAsJsonAsync($"/api/trips/{tripId}/days/{dayId}/stops", new CreateStopRequest(
            "Stop 1", null, null, null, null, 48.2082, 16.3738, null, null, null, null, null));

        // Must complete even though the upstream router is blocked on releaseRouter!
        var s2Resp = await client.PostAsJsonAsync($"/api/trips/{tripId}/days/{dayId}/stops", new CreateStopRequest(
            "Stop 2", null, null, null, null, 48.2182, 16.3838, null, null, null, null, null));
        Assert.Equal(HttpStatusCode.Created, s2Resp.StatusCode);

        var s2Mut = (await s2Resp.Content.ReadFromJsonAsync<StopMutationResponse>(JsonOptions))!;
        var immediateLeg = Assert.Single(s2Mut.RecalculatedLegs);
        Assert.Equal(RouteCalculationStatus.Pending, immediateLeg.RoutingStatus);
        Assert.True(immediateLeg.DistanceMeters > 0);
        Assert.Null(immediateLeg.RouteGeoJson);

        await routerStarted.Task.WaitAsync(TimeSpan.FromSeconds(5));

        releaseRouter.SetResult(new RouteResult(
            DurationMinutes: 22,
            DistanceMeters: 1750,
            RouteGeoJson: """{"type":"LineString","coordinates":[[16.3738,48.2082],[16.3838,48.2182]]}"""));

        await factory.Services.GetRequiredService<IRouteCalculationQueue>().WaitForIdleAsync(
            new CancellationTokenSource(TimeSpan.FromSeconds(5)).Token);

        var trip = (await client.GetFromJsonAsync<TripDetailDto>($"/api/trips/{tripId}", JsonOptions))!;
        var settledLeg = Assert.Single(trip.Days.Single(d => d.Id == dayId).Legs);
        Assert.Equal(RouteCalculationStatus.Calculated, settledLeg.RoutingStatus);
        Assert.Equal(22, settledLeg.DurationMinutes);
        Assert.Equal(1750, settledLeg.DistanceMeters);
        Assert.NotNull(settledLeg.RouteGeoJson);
    }

    [Fact]
    public async Task ManualOverrideWhilePending_CancelsInFlightCalculationAndNeverClobbers()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var client = factory.CreateCookieClient();
        var (tripId, dayId) = await CreateTripWithUserAsync(client, "deferred-manual@wegmarkerl.test");

        var routerStarted = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        var routerCancelled = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);

        factory.FakeRouter.CustomHandler = async (_, ct) =>
        {
            routerStarted.TrySetResult();
            try
            {
                await Task.Delay(Timeout.InfiniteTimeSpan, ct);
            }
            catch (OperationCanceledException)
            {
                routerCancelled.TrySetResult();
                throw;
            }
            return null;
        };

        await client.PostAsJsonAsync($"/api/trips/{tripId}/days/{dayId}/stops", new CreateStopRequest(
            "Point A", null, null, null, null, 48.20, 16.37, null, null, null, null, null));
        var s2Mut = await (await client.PostAsJsonAsync($"/api/trips/{tripId}/days/{dayId}/stops", new CreateStopRequest(
            "Point B", null, null, null, null, 48.21, 16.38, null, null, null, null, null)))
            .Content.ReadFromJsonAsync<StopMutationResponse>(JsonOptions);
        var legId = Assert.Single(s2Mut!.RecalculatedLegs).Id;

        await routerStarted.Task.WaitAsync(TimeSpan.FromSeconds(5));

        var putResp = await client.PutAsJsonAsync($"/api/trips/{tripId}/legs/{legId}", new UpdateLegRequest(
            TravelMode.Train, true, 17, 2500, "OBB", "S1", null, null, null, "Manual override"));
        putResp.EnsureSuccessStatusCode();
        var updatedLeg = (await putResp.Content.ReadFromJsonAsync<TravelLegDto>(JsonOptions))!;
        Assert.Equal(RouteCalculationStatus.Manual, updatedLeg.RoutingStatus);

        // In-flight provider HTTP call must be cancelled promptly.
        await routerCancelled.Task.WaitAsync(TimeSpan.FromSeconds(5));
        await factory.Services.GetRequiredService<IRouteCalculationQueue>().WaitForIdleAsync(
            new CancellationTokenSource(TimeSpan.FromSeconds(5)).Token);

        var trip = (await client.GetFromJsonAsync<TripDetailDto>($"/api/trips/{tripId}", JsonOptions))!;
        var finalLeg = Assert.Single(trip.Days.Single(d => d.Id == dayId).Legs);
        Assert.True(finalLeg.IsManualOverride);
        Assert.Equal(RouteCalculationStatus.Manual, finalLeg.RoutingStatus);
        Assert.Equal(17, finalLeg.DurationMinutes);
        Assert.Equal(2500, finalLeg.DistanceMeters);
    }

    [Fact]
    public async Task RapidCoordUpdate_CancelsFirstJobAndCommitsOnlyLatestRoute()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var client = factory.CreateCookieClient();
        var (tripId, dayId) = await CreateTripWithUserAsync(client, "deferred-supersede@wegmarkerl.test");

        var firstStarted = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        var firstCancelled = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        var invocation = 0;

        factory.FakeRouter.CustomHandler = async (req, ct) =>
        {
            var current = Interlocked.Increment(ref invocation);
            if (current == 1)
            {
                firstStarted.TrySetResult();
                try
                {
                    await Task.Delay(Timeout.InfiniteTimeSpan, ct);
                }
                catch (OperationCanceledException)
                {
                    firstCancelled.TrySetResult();
                    throw;
                }
                return new RouteResult(99, 9999, """{"type":"LineString","coordinates":[[0,0],[1,1]]}""");
            }

            return new RouteResult(31, 2400, """{"type":"LineString","coordinates":[[16.37,48.20],[16.40,48.23]]}""");
        };

        await client.PostAsJsonAsync($"/api/trips/{tripId}/days/{dayId}/stops", new CreateStopRequest(
            "Start", null, null, null, null, 48.20, 16.37, null, null, null, null, null));
        var s2Mut = await (await client.PostAsJsonAsync($"/api/trips/{tripId}/days/{dayId}/stops", new CreateStopRequest(
            "Dest", null, null, null, null, 48.21, 16.38, null, null, null, null, null)))
            .Content.ReadFromJsonAsync<StopMutationResponse>(JsonOptions);
        var stop2Id = s2Mut!.Stop.Id;

        await firstStarted.Task.WaitAsync(TimeSpan.FromSeconds(5));

        // Update Stop 2 coordinates while Job 1 is still blocked
        var patchResp = await client.PatchAsJsonAsync($"/api/trips/{tripId}/stops/{stop2Id}", new UpdateStopRequest(
            Latitude: 48.23,
            Longitude: 16.40));
        patchResp.EnsureSuccessStatusCode();

        await firstCancelled.Task.WaitAsync(TimeSpan.FromSeconds(5));
        await factory.Services.GetRequiredService<IRouteCalculationQueue>().WaitForIdleAsync(
            new CancellationTokenSource(TimeSpan.FromSeconds(5)).Token);

        var trip = (await client.GetFromJsonAsync<TripDetailDto>($"/api/trips/{tripId}", JsonOptions))!;
        var leg = Assert.Single(trip.Days.Single(d => d.Id == dayId).Legs);
        Assert.Equal(RouteCalculationStatus.Calculated, leg.RoutingStatus);
        Assert.Equal(31, leg.DurationMinutes);
        Assert.Equal(2400, leg.DistanceMeters);
    }

    [Fact]
    public async Task MetadataOnlyLegUpdate_DoesNotTriggerRouting_AndRouteCacheAvoidsDuplicateCalls()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var client = factory.CreateCookieClient();
        var (tripId, dayId) = await CreateTripWithUserAsync(client, "deferred-meta@wegmarkerl.test");

        await client.PostAsJsonAsync($"/api/trips/{tripId}/days/{dayId}/stops", new CreateStopRequest(
            "Origin", null, null, null, null, 48.25, 16.35, null, null, null, null, null));
        var s2Mut = await (await client.PostAsJsonAsync($"/api/trips/{tripId}/days/{dayId}/stops", new CreateStopRequest(
            "Target", null, null, null, null, 48.26, 16.36, null, null, null, null, null)))
            .Content.ReadFromJsonAsync<StopMutationResponse>(JsonOptions);
        var legId = Assert.Single(s2Mut!.RecalculatedLegs).Id;

        var queue = factory.Services.GetRequiredService<IRouteCalculationQueue>();
        await queue.WaitForIdleAsync(new CancellationTokenSource(TimeSpan.FromSeconds(5)).Token);
        var callsAfterCreate = factory.FakeRouter.CallCount;
        Assert.Equal(1, callsAfterCreate);

        // Update only notes/bookingRef on the already-calculated non-manual Walk leg
        var putResp = await client.PutAsJsonAsync($"/api/trips/{tripId}/legs/{legId}", new UpdateLegRequest(
            TravelMode.Walk, false, null, null, null, null, null, null, "REF-1", "Scenic walk"));
        putResp.EnsureSuccessStatusCode();
        var updatedLeg = (await putResp.Content.ReadFromJsonAsync<TravelLegDto>(JsonOptions))!;
        Assert.Equal(RouteCalculationStatus.Calculated, updatedLeg.RoutingStatus);
        Assert.Equal("Scenic walk", updatedLeg.Notes);
        Assert.Equal(callsAfterCreate, factory.FakeRouter.CallCount);

        // Delete stop 2 and re-add the exact same coordinates -> served synchronously from route cache!
        (await client.DeleteAsync($"/api/trips/{tripId}/stops/{s2Mut.Stop.Id}")).EnsureSuccessStatusCode();
        var readded = await (await client.PostAsJsonAsync($"/api/trips/{tripId}/days/{dayId}/stops", new CreateStopRequest(
            "Target Again", null, null, null, null, 48.26, 16.36, null, null, null, null, null)))
            .Content.ReadFromJsonAsync<StopMutationResponse>(JsonOptions);

        var cachedLeg = Assert.Single(readded!.RecalculatedLegs);
        Assert.Equal(RouteCalculationStatus.Calculated, cachedLeg.RoutingStatus);
        Assert.Equal(14, cachedLeg.DurationMinutes);
        Assert.Equal(callsAfterCreate, factory.FakeRouter.CallCount);
    }

    [Fact]
    public async Task ForceRecalculate_OnFallbackAndCalculatedLeg_TriggersFreshRouterCallBypassingCache()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var client = factory.CreateCookieClient();
        var (tripId, dayId) = await CreateTripWithUserAsync(client, "deferred-force-recalc@wegmarkerl.test");

        // First call fails -> leg settles as Fallback.
        factory.FakeRouter.CustomHandler = (_, _) => Task.FromResult<RouteResult?>(null);

        await client.PostAsJsonAsync($"/api/trips/{tripId}/days/{dayId}/stops", new CreateStopRequest(
            "Fallback Start", null, null, null, null, 48.30, 16.30, null, null, null, null, null));
        var s2Mut = await (await client.PostAsJsonAsync($"/api/trips/{tripId}/days/{dayId}/stops", new CreateStopRequest(
            "Fallback End", null, null, null, null, 48.31, 16.31, null, null, null, null, null)))
            .Content.ReadFromJsonAsync<StopMutationResponse>(JsonOptions);
        var legId = Assert.Single(s2Mut!.RecalculatedLegs).Id;

        var queue = factory.Services.GetRequiredService<IRouteCalculationQueue>();
        await queue.WaitForIdleAsync(new CancellationTokenSource(TimeSpan.FromSeconds(5)).Token);

        var tripAfterFail = (await client.GetFromJsonAsync<TripDetailDto>($"/api/trips/{tripId}", JsonOptions))!;
        Assert.Equal(RouteCalculationStatus.Fallback, Assert.Single(tripAfterFail.Days.Single(d => d.Id == dayId).Legs).RoutingStatus);

        // Provider recovers; single-leg ForceRecalculate must recalculate the Fallback leg.
        var durationToReturn = 19;
        factory.FakeRouter.CustomHandler = (_, _) => Task.FromResult<RouteResult?>(new RouteResult(
            durationToReturn, 1600, """{"type":"LineString","coordinates":[[16.30,48.30],[16.31,48.31]]}"""));

        var recalc1 = await client.PutAsJsonAsync($"/api/trips/{tripId}/legs/{legId}", new UpdateLegRequest(
            TravelMode.Walk, false, null, null, null, null, null, null, null, null, ForceRecalculate: true));
        recalc1.EnsureSuccessStatusCode();
        await queue.WaitForIdleAsync(new CancellationTokenSource(TimeSpan.FromSeconds(5)).Token);

        var tripAfterRecover = (await client.GetFromJsonAsync<TripDetailDto>($"/api/trips/{tripId}", JsonOptions))!;
        var recoveredLeg = Assert.Single(tripAfterRecover.Days.Single(d => d.Id == dayId).Legs);
        Assert.Equal(RouteCalculationStatus.Calculated, recoveredLeg.RoutingStatus);
        Assert.Equal(19, recoveredLeg.DurationMinutes);

        // ForceRecalculate on an already Calculated leg must bypass the 20-minute route cache.
        durationToReturn = 27;
        var callsBeforeForce = factory.FakeRouter.CallCount;
        var recalc2 = await client.PutAsJsonAsync($"/api/trips/{tripId}/legs/{legId}", new UpdateLegRequest(
            TravelMode.Walk, false, null, null, null, null, null, null, null, null, ForceRecalculate: true));
        recalc2.EnsureSuccessStatusCode();
        await queue.WaitForIdleAsync(new CancellationTokenSource(TimeSpan.FromSeconds(5)).Token);

        Assert.Equal(callsBeforeForce + 1, factory.FakeRouter.CallCount);
        var tripAfterForce = (await client.GetFromJsonAsync<TripDetailDto>($"/api/trips/{tripId}", JsonOptions))!;
        Assert.Equal(27, Assert.Single(tripAfterForce.Days.Single(d => d.Id == dayId).Legs).DurationMinutes);
    }

    [Fact]
    public async Task RecalculateDayLegs_BypassesRouteCache_AndDoesNotChargeBudgetForUnsupportedModes()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        using var factory = baseFactory.WithWebHostBuilder(b => b.UseSetting("RateLimiting:StopRoutingPermitLimit", "2"));
        using var client = factory.CreateClient(new Microsoft.AspNetCore.Mvc.Testing.WebApplicationFactoryClientOptions
        {
            HandleCookies = true,
            AllowAutoRedirect = false
        });
        var (tripId, dayId) = await CreateTripWithUserAsync(client, "deferred-day-cache@wegmarkerl.test");

        var durationToReturn = 15;
        baseFactory.FakeRouter.CustomHandler = (_, _) => Task.FromResult<RouteResult?>(new RouteResult(
            durationToReturn, 1200, """{"type":"LineString","coordinates":[[16.41,48.31],[16.42,48.32]]}"""));

        // 3 stops -> 2 legs (Walk, Flight) so only 1 permit is consumed initially, leaving 1 permit for day recalc.
        await client.PostAsJsonAsync($"/api/trips/{tripId}/days/{dayId}/stops", new CreateStopRequest(
            "A", null, null, null, null, 48.41, 16.41, null, null, null, null, null));
        await client.PostAsJsonAsync($"/api/trips/{tripId}/days/{dayId}/stops", new CreateStopRequest(
            "B", null, null, null, null, 48.42, 16.42, null, null, null, null, null));

        var queue = factory.Services.GetRequiredService<IRouteCalculationQueue>();
        await queue.WaitForIdleAsync(new CancellationTokenSource(TimeSpan.FromSeconds(5)).Token);

        // Add stop C without coords (0 routing calls) so we don't spend the 2nd permit yet, then set B->C to Flight (unsupported by OSM router).
        var s3Mut = await (await client.PostAsJsonAsync($"/api/trips/{tripId}/days/{dayId}/stops", new CreateStopRequest(
            "C", null, null, null, null, null, null, null, null, null, null, null)))
            .Content.ReadFromJsonAsync<StopMutationResponse>(JsonOptions);
        var leg2Id = Assert.Single(s3Mut!.RecalculatedLegs).Id;
        (await client.PutAsJsonAsync($"/api/trips/{tripId}/legs/{leg2Id}", new UpdateLegRequest(
            TravelMode.Flight, false, null, null, null, null, null, null, null, null))).EnsureSuccessStatusCode();
        // Give stop C coordinates now; Flight is unsupported so it spends 0 permits!
        (await client.PatchAsJsonAsync($"/api/trips/{tripId}/stops/{s3Mut.Stop.Id}", new UpdateStopRequest(
            Latitude: 48.43, Longitude: 16.43))).EnsureSuccessStatusCode();
        // Add stop D without coordinates -> leg C->D is Walk without coordinates (must also spend 0 permits!).
        (await client.PostAsJsonAsync($"/api/trips/{tripId}/days/{dayId}/stops", new CreateStopRequest(
            "D (no coords)", null, null, null, null, null, null, null, null, null, null, null))).EnsureSuccessStatusCode();
        await queue.WaitForIdleAsync(new CancellationTokenSource(TimeSpan.FromSeconds(5)).Token);

        // Only 1 permit left out of 2. Day has 3 non-manual legs (1 Walk with coords, 1 Flight, 1 Walk without coords).
        // Day recalc must succeed (charging only 1 permit for the routable Walk leg) AND bypass the 20-min cache!
        durationToReturn = 33;
        var callsBefore = baseFactory.FakeRouter.CallCount;
        var recalcResp = await client.PostAsync($"/api/trips/{tripId}/days/{dayId}/recalculate-legs", null);
        Assert.Equal(HttpStatusCode.OK, recalcResp.StatusCode);
        await queue.WaitForIdleAsync(new CancellationTokenSource(TimeSpan.FromSeconds(5)).Token);

        Assert.Equal(callsBefore + 1, baseFactory.FakeRouter.CallCount);
        var trip = (await client.GetFromJsonAsync<TripDetailDto>($"/api/trips/{tripId}", JsonOptions))!;
        var legs = trip.Days.Single(d => d.Id == dayId).Legs;
        Assert.Equal(33, legs.Single(l => l.Mode == TravelMode.Walk && l.RoutingStatus == RouteCalculationStatus.Calculated).DurationMinutes);
        Assert.Equal(RouteCalculationStatus.None, legs.Single(l => l.Mode == TravelMode.Flight).RoutingStatus);
        Assert.Equal(RouteCalculationStatus.None, legs.Single(l => l.Mode == TravelMode.Walk && l.DurationMinutes is null).RoutingStatus);
    }

    [Fact]
    public async Task ModeSwitchToUnsupportedMode_AndStopMoveOnManualLeg_ClearStaleRouteGeometry()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var client = factory.CreateCookieClient();
        var (tripId, dayId) = await CreateTripWithUserAsync(client, "deferred-stale-geom@wegmarkerl.test");

        await client.PostAsJsonAsync($"/api/trips/{tripId}/days/{dayId}/stops", new CreateStopRequest(
            "Station A", null, null, null, null, 48.51, 16.51, null, null, null, null, null));
        var s2Mut = await (await client.PostAsJsonAsync($"/api/trips/{tripId}/days/{dayId}/stops", new CreateStopRequest(
            "Station B", null, null, null, null, 48.52, 16.52, null, null, null, null, null)))
            .Content.ReadFromJsonAsync<StopMutationResponse>(JsonOptions);
        var legId = Assert.Single(s2Mut!.RecalculatedLegs).Id;

        var queue = factory.Services.GetRequiredService<IRouteCalculationQueue>();
        await queue.WaitForIdleAsync(new CancellationTokenSource(TimeSpan.FromSeconds(5)).Token);

        // Verify Walk leg initially has calculated geometry.
        var initialTrip = (await client.GetFromJsonAsync<TripDetailDto>($"/api/trips/{tripId}", JsonOptions))!;
        Assert.NotNull(Assert.Single(initialTrip.Days.Single(d => d.Id == dayId).Legs).RouteGeoJson);

        // 1) Switch Walk -> Flight (non-manual) must clear old walking geometry AND old walking estimates.
        var flightResp = await client.PutAsJsonAsync($"/api/trips/{tripId}/legs/{legId}", new UpdateLegRequest(
            TravelMode.Flight, false, null, null, null, null, null, null, null, null));
        flightResp.EnsureSuccessStatusCode();
        var flightLeg = (await flightResp.Content.ReadFromJsonAsync<TravelLegDto>(JsonOptions))!;
        Assert.Equal(RouteCalculationStatus.None, flightLeg.RoutingStatus);
        Assert.Null(flightLeg.RouteGeoJson);
        Assert.Null(flightLeg.DurationMinutes);
        Assert.Null(flightLeg.DistanceMeters);

        // 2) Switch back to Walk -> gets calculated geometry again, then toggle manual Walk (keeps geometry), then move stop -> clears stale geometry while keeping manual duration!
        (await client.PutAsJsonAsync($"/api/trips/{tripId}/legs/{legId}", new UpdateLegRequest(
            TravelMode.Walk, false, null, null, null, null, null, null, null, null))).EnsureSuccessStatusCode();
        await queue.WaitForIdleAsync(new CancellationTokenSource(TimeSpan.FromSeconds(5)).Token);

        var manualWalk = await (await client.PutAsJsonAsync($"/api/trips/{tripId}/legs/{legId}", new UpdateLegRequest(
            TravelMode.Walk, true, 42, 3000, null, null, null, null, null, null)))
            .Content.ReadFromJsonAsync<TravelLegDto>(JsonOptions);
        Assert.NotNull(manualWalk!.RouteGeoJson);

        var moveResp = await client.PatchAsJsonAsync($"/api/trips/{tripId}/stops/{s2Mut.Stop.Id}", new UpdateStopRequest(
            Latitude: 48.55, Longitude: 16.55));
        moveResp.EnsureSuccessStatusCode();
        var moveMut = (await moveResp.Content.ReadFromJsonAsync<StopMutationResponse>(JsonOptions))!;
        var movedLeg = Assert.Single(moveMut.RecalculatedLegs);
        Assert.Null(movedLeg.RouteGeoJson);
        Assert.Equal(42, movedLeg.DurationMinutes);
        Assert.Equal(3000, movedLeg.DistanceMeters);
        Assert.True(movedLeg.IsManualOverride);
    }
}
