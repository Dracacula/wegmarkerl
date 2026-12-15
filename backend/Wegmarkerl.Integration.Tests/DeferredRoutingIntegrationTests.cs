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
            using var reg = ct.Register(() => routerCancelled.TrySetResult());
            await Task.Delay(Timeout.InfiniteTimeSpan, ct);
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
                using var reg = ct.Register(() => firstCancelled.TrySetResult());
                await Task.Delay(Timeout.InfiniteTimeSpan, ct);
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
}
