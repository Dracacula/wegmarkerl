using System.Net;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.DependencyInjection;
using Wegmarkerl.API.Json;
using Wegmarkerl.API.Middleware;
using Wegmarkerl.Businesslogic.Interfaces;
using Wegmarkerl.Entities.DTOs;
using Wegmarkerl.Entities.Enums;
using Xunit;

namespace Wegmarkerl.Integration.Tests;

public sealed class AbuseThrottlingTests
{
    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        Converters = { new JsonStringEnumConverter(), new TimeOnlyJsonConverter() }
    };

    [Fact]
    public async Task StopMutations_BeyondRoutingBudget_StillSucceed_AndFallBackWithoutCallingProvider()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        using var factory = baseFactory.WithWebHostBuilder(b => b.UseSetting("RateLimiting:StopRoutingPermitLimit", "3"));
        using var client = CreateClient(factory);
        await RegisterAsync(client, "owner@throttle.test", "Owner", TestSetup.Token);

        // Route calculation runs in a background queue; wait for it so every budgeted job really
        // reaches the provider instead of being superseded by the next edit.
        Task RoutingIdleAsync() => factory.Services.GetRequiredService<IRouteCalculationQueue>()
            .WaitForIdleAsync(new CancellationTokenSource(TimeSpan.FromSeconds(10)).Token);

        var trip = await CreateTripAsync(client);
        var dayId = trip.Days[0].Id;
        await CreateStopAsync(client, trip.Id, dayId, "A", 48.20, 16.37);
        var stopB = await CreateStopAsync(client, trip.Id, dayId, "B", 48.21, 16.38);
        await RoutingIdleAsync();
        Assert.Equal(1, baseFactory.FakeRouter.CallCount);

        // Each coordinate edit wants one provider call for the A->B leg; only 2 remain in the budget.
        StopMutationResponse? last = null;
        for (var i = 0; i < 10; i++)
        {
            using var body = new StringContent(
                $$"""{"latitude":{{48.22 + i * 0.01}},"longitude":16.39}""", Encoding.UTF8, "application/json");
            var resp = await client.PatchAsync($"/api/trips/{trip.Id}/stops/{stopB.Id}", body);
            Assert.Equal(HttpStatusCode.OK, resp.StatusCode);
            last = await resp.Content.ReadFromJsonAsync<StopMutationResponse>(JsonOptions);
            await RoutingIdleAsync();
        }

        var thirdStop = await CreateStopAsync(client, trip.Id, dayId, "C", 48.40, 16.40);
        var reorder = await client.PostAsJsonAsync($"/api/trips/{trip.Id}/stops/reorder",
            new ReorderStopRequest(thirdStop.Id, dayId, 0), JsonOptions);
        Assert.Equal(HttpStatusCode.OK, reorder.StatusCode);
        var delete = await client.DeleteAsync($"/api/trips/{trip.Id}/stops/{thirdStop.Id}");
        Assert.True(delete.IsSuccessStatusCode, $"Delete returned {delete.StatusCode}");

        await RoutingIdleAsync();
        Assert.Equal(3, baseFactory.FakeRouter.CallCount);

        // The over-budget edit got the provider-failure fallback: straight line, no geometry.
        var leg = Assert.Single(last!.RecalculatedLegs);
        Assert.Null(leg.RouteGeoJson);
        Assert.NotNull(leg.DistanceMeters);
        Assert.NotEqual(1100, leg.DistanceMeters);

        // The budget is per user: another user's edits still reach the provider.
        using var other = CreateClient(factory);
        await RegisterAsync(other, "other@throttle.test", "Other", setupToken: null);
        var otherTrip = await CreateTripAsync(other);
        // Different coordinates than above: identical legs would be served from the route cache.
        await CreateStopAsync(other, otherTrip.Id, otherTrip.Days[0].Id, "X", 47.80, 13.04);
        await CreateStopAsync(other, otherTrip.Id, otherTrip.Days[0].Id, "Y", 47.81, 13.05);
        await RoutingIdleAsync();
        Assert.Equal(4, baseFactory.FakeRouter.CallCount);
    }

    [Fact]
    public async Task Login_AfterRepeatedFailuresForSameEmail_Returns429_ForKnownAndUnknownAccountsAlike()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        using var factory = baseFactory.WithWebHostBuilder(b => b.UseSetting("RateLimiting:LoginFailureLimit", "3"));
        using var client = CreateClient(factory);
        await RegisterAsync(client, "alice@throttle.test", "Alice", TestSetup.Token);

        foreach (var email in new[] { "alice@throttle.test", "ghost@throttle.test" })
        {
            for (var i = 0; i < 3; i++)
            {
                Assert.Equal(HttpStatusCode.Unauthorized, await LoginAsync(client, email, "WrongPassword1!"));
            }

            // Normalized email shares the counter; locked regardless of password correctness.
            Assert.Equal(HttpStatusCode.TooManyRequests, await LoginAsync(client, $"  {email.ToUpperInvariant()} ", "WrongPassword1!"));
            Assert.Equal(HttpStatusCode.TooManyRequests, await LoginAsync(client, email, "Password123!"));
        }

        // Other accounts are unaffected.
        Assert.Equal(HttpStatusCode.Unauthorized, await LoginAsync(client, "someone-else@throttle.test", "WrongPassword1!"));
    }

    [Fact]
    public async Task Login_Success_ResetsFailureCounter()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        using var factory = baseFactory.WithWebHostBuilder(b => b.UseSetting("RateLimiting:LoginFailureLimit", "3"));
        using var client = CreateClient(factory);
        await RegisterAsync(client, "bob@throttle.test", "Bob", TestSetup.Token);

        Assert.Equal(HttpStatusCode.Unauthorized, await LoginAsync(client, "bob@throttle.test", "WrongPassword1!"));
        Assert.Equal(HttpStatusCode.Unauthorized, await LoginAsync(client, "bob@throttle.test", "WrongPassword1!"));
        Assert.Equal(HttpStatusCode.OK, await LoginAsync(client, "bob@throttle.test", "Password123!"));

        for (var i = 0; i < 3; i++)
        {
            Assert.Equal(HttpStatusCode.Unauthorized, await LoginAsync(client, "bob@throttle.test", "WrongPassword1!"));
        }
        Assert.Equal(HttpStatusCode.TooManyRequests, await LoginAsync(client, "bob@throttle.test", "WrongPassword1!"));
    }

    [Theory]
    [InlineData("2001:db8:1:2::1", "2001:db8:1:2:ffff:ffff:ffff:ffff", true)]
    [InlineData("2001:db8:1:2::1", "2001:db8:1:3::1", false)]
    [InlineData("203.0.113.5", "203.0.113.6", false)]
    [InlineData("203.0.113.5", "::ffff:203.0.113.5", true)]
    [InlineData("::ffff:203.0.113.5", "::ffff:203.0.113.6", false)]
    public void ClientIpPartition_GroupsIpv6By64_AndKeepsIpv4PerAddress(string a, string b, bool samePartition)
    {
        var keyA = ClientIpPartition.KeyFor(IPAddress.Parse(a));
        var keyB = ClientIpPartition.KeyFor(IPAddress.Parse(b));
        Assert.Equal(samePartition, keyA == keyB);
    }

    [Fact]
    public void ClientIpPartition_FormatsKeys()
    {
        Assert.Equal("2001:db8:1:2::/64", ClientIpPartition.KeyFor(IPAddress.Parse("2001:db8:1:2:abcd::1")));
        Assert.Equal("203.0.113.5", ClientIpPartition.KeyFor(IPAddress.Parse("::ffff:203.0.113.5")));
        Assert.Equal("unknown", ClientIpPartition.KeyFor((IPAddress?)null));
    }

    [Fact]
    public async Task Recalculate_OverUserBudget_Returns429_AndLeavesLegsUntouched()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        using var factory = baseFactory.WithWebHostBuilder(b => b.UseSetting("RateLimiting:StopRoutingPermitLimit", "2"));
        using var client = CreateClient(factory);
        await RegisterAsync(client, "recalc-over@throttle.test", "Owner", TestSetup.Token);

        var trip = await CreateTripAsync(client);
        var dayId = trip.Days[0].Id;
        await CreateStopAsync(client, trip.Id, dayId, "A", 46.60, 14.30);
        await CreateStopAsync(client, trip.Id, dayId, "B", 46.61, 14.31);
        await CreateStopAsync(client, trip.Id, dayId, "C", 46.62, 14.32);
        await RoutingIdleAsync(factory);
        Assert.Equal(2, baseFactory.FakeRouter.CallCount);
        var before = await GetDayLegsAsync(client, trip.Id, dayId);
        Assert.Equal(2, before.Count);
        Assert.All(before, l => Assert.NotNull(l.RouteGeoJson));

        var resp = await client.PostAsync($"/api/trips/{trip.Id}/days/{dayId}/recalculate-legs", null);

        Assert.Equal(HttpStatusCode.TooManyRequests, resp.StatusCode);
        await RoutingIdleAsync(factory);
        Assert.Equal(2, baseFactory.FakeRouter.CallCount);
        var after = await GetDayLegsAsync(client, trip.Id, dayId);
        Assert.Equal(
            before.OrderBy(l => l.Id).Select(l => (l.Id, l.RouteGeoJson, l.DistanceMeters, l.RoutingStatus)),
            after.OrderBy(l => l.Id).Select(l => (l.Id, l.RouteGeoJson, l.DistanceMeters, l.RoutingStatus)));
    }

    [Fact]
    public async Task Recalculate_WithinBudget_Succeeds_AndLegsStayRouted()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var client = CreateClient(factory);
        await RegisterAsync(client, "recalc-ok@throttle.test", "Owner", TestSetup.Token);

        var trip = await CreateTripAsync(client);
        var dayId = trip.Days[0].Id;
        await CreateStopAsync(client, trip.Id, dayId, "A", 46.70, 14.40);
        await CreateStopAsync(client, trip.Id, dayId, "B", 46.71, 14.41);
        await CreateStopAsync(client, trip.Id, dayId, "C", 46.72, 14.42);
        await RoutingIdleAsync(factory);
        Assert.Equal(2, factory.FakeRouter.CallCount);

        var resp = await client.PostAsync($"/api/trips/{trip.Id}/days/{dayId}/recalculate-legs", null);

        Assert.Equal(HttpStatusCode.OK, resp.StatusCode);
        await RoutingIdleAsync(factory);
        var legs = await GetDayLegsAsync(client, trip.Id, dayId);
        Assert.Equal(2, legs.Count);
        Assert.All(legs, l =>
        {
            Assert.Equal(RouteCalculationStatus.Calculated, l.RoutingStatus);
            Assert.NotNull(l.RouteGeoJson);
        });
    }

    [Fact]
    public async Task Recalculate_DayWithoutLegs_SucceedsEvenWithSpentBudget()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        using var factory = baseFactory.WithWebHostBuilder(b => b.UseSetting("RateLimiting:StopRoutingPermitLimit", "1"));
        using var client = CreateClient(factory);
        await RegisterAsync(client, "recalc-empty@throttle.test", "Owner", TestSetup.Token);

        var trip = await CreateTripAsync(client);
        await CreateStopAsync(client, trip.Id, trip.Days[0].Id, "A", 46.80, 14.50);
        await CreateStopAsync(client, trip.Id, trip.Days[0].Id, "B", 46.81, 14.51);
        await CreateStopAsync(client, trip.Id, trip.Days[1].Id, "Lonely", 46.82, 14.52);
        await RoutingIdleAsync(factory);

        var resp = await client.PostAsync($"/api/trips/{trip.Id}/days/{trip.Days[1].Id}/recalculate-legs", null);

        Assert.Equal(HttpStatusCode.OK, resp.StatusCode);
    }

    [Fact]
    public async Task GlobalCeiling_SpentByOneUser_SecondUsersStopFallsBack()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        using var factory = baseFactory.WithWebHostBuilder(b => b.UseSetting("RateLimiting:RoutingGlobalPermitLimit", "1"));
        using var first = CreateClient(factory);
        await RegisterAsync(first, "global-a@throttle.test", "First", TestSetup.Token);
        var firstTrip = await CreateTripAsync(first);
        await CreateStopAsync(first, firstTrip.Id, firstTrip.Days[0].Id, "A", 46.90, 14.60);
        await CreateStopAsync(first, firstTrip.Id, firstTrip.Days[0].Id, "B", 46.91, 14.61);
        await RoutingIdleAsync(factory);
        Assert.Equal(1, baseFactory.FakeRouter.CallCount);

        using var second = CreateClient(factory);
        await RegisterAsync(second, "global-b@throttle.test", "Second", setupToken: null);
        var secondTrip = await CreateTripAsync(second);
        var dayId = secondTrip.Days[0].Id;
        await CreateStopAsync(second, secondTrip.Id, dayId, "X", 47.00, 14.70);
        await CreateStopAsync(second, secondTrip.Id, dayId, "Y", 47.01, 14.71);
        await RoutingIdleAsync(factory);

        Assert.Equal(1, baseFactory.FakeRouter.CallCount);
        var leg = Assert.Single(await GetDayLegsAsync(second, secondTrip.Id, dayId));
        Assert.Equal(RouteCalculationStatus.Fallback, leg.RoutingStatus);
        Assert.Null(leg.RouteGeoJson);
        Assert.NotNull(leg.DistanceMeters);
    }

    private static Task RoutingIdleAsync(WebApplicationFactory<Program> factory) =>
        factory.Services.GetRequiredService<IRouteCalculationQueue>()
            .WaitForIdleAsync(new CancellationTokenSource(TimeSpan.FromSeconds(10)).Token);

    private static async Task<IReadOnlyList<TravelLegDto>> GetDayLegsAsync(HttpClient client, Guid tripId, Guid dayId)
    {
        var trip = await client.GetFromJsonAsync<TripDetailDto>($"/api/trips/{tripId}", JsonOptions);
        return trip!.Days.Single(d => d.Id == dayId).Legs;
    }

    private static HttpClient CreateClient(WebApplicationFactory<Program> factory) =>
        factory.CreateClient(new WebApplicationFactoryClientOptions { AllowAutoRedirect = false, HandleCookies = true });

    private static async Task RegisterAsync(HttpClient client, string email, string name, string? setupToken)
    {
        var resp = await client.PostAsJsonAsync("/api/auth/register",
            new RegisterRequest(email, name, "Password123!", SetupToken: setupToken), JsonOptions);
        Assert.Equal(HttpStatusCode.Created, resp.StatusCode);
        var me = await resp.Content.ReadFromJsonAsync<UserMeDto>(JsonOptions);
        client.DefaultRequestHeaders.Remove("X-CSRF-Token");
        client.DefaultRequestHeaders.Add("X-CSRF-Token", me!.CsrfToken);
    }

    private static async Task<HttpStatusCode> LoginAsync(HttpClient client, string email, string password)
    {
        using var resp = await client.PostAsJsonAsync("/api/auth/login", new LoginRequest(email, password), JsonOptions);
        return resp.StatusCode;
    }

    private static async Task<TripDetailDto> CreateTripAsync(HttpClient client)
    {
        var resp = await client.PostAsJsonAsync("/api/trips",
            new CreateTripRequest("Throttle Trip", null, new DateOnly(2026, 7, 1), new DateOnly(2026, 7, 2), false), JsonOptions);
        Assert.Equal(HttpStatusCode.Created, resp.StatusCode);
        return (await resp.Content.ReadFromJsonAsync<TripDetailDto>(JsonOptions))!;
    }

    private static async Task<TripStopDto> CreateStopAsync(HttpClient client, Guid tripId, Guid dayId, string title, double lat, double lng)
    {
        var resp = await client.PostAsJsonAsync($"/api/trips/{tripId}/days/{dayId}/stops",
            new CreateStopRequest(title, null, null, null, null, lat, lng, null, null, null, null, null), JsonOptions);
        Assert.Equal(HttpStatusCode.Created, resp.StatusCode);
        return (await resp.Content.ReadFromJsonAsync<StopMutationResponse>(JsonOptions))!.Stop;
    }
}
