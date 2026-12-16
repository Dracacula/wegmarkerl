using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.Extensions.DependencyInjection;
using Wegmarkerl.Businesslogic.Helpers;
using Wegmarkerl.Businesslogic.Interfaces;
using Wegmarkerl.Entities.DTOs;
using Wegmarkerl.Entities.Enums;
using Wegmarkerl.Entities.Helpers;
using Wegmarkerl.DataAccess.Persistence;
using Xunit;

namespace Wegmarkerl.Integration.Tests;

public sealed class RecalculateGoogleLegsTests
{
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web)
    {
        Converters = { new JsonStringEnumConverter() }
    };

    private const string LegacyLine = """{"type":"LineString","coordinates":[[1,1],[2,2]]}""";

    private static async Task<(Guid TripId, Guid DayId, Guid GoogleLegId, Guid LegacyLegId)> TripWithTwoLegsAsync(
        WegmarkerlWebApplicationFactory factory, HttpClient client)
    {
        var trip = await (await client.PostAsJsonAsync("/api/trips", new CreateTripRequest("Google legs", null, null, null)))
            .Content.ReadFromJsonAsync<TripDetailDto>(JsonOptions);
        var dayId = trip!.Days[0].Id;
        foreach (var (lat, lon) in new[] { (48.20, 16.37), (48.21, 16.38), (48.22, 16.39) })
        {
            (await client.PostAsJsonAsync($"/api/trips/{trip.Id}/days/{dayId}/stops", new CreateStopRequest(
                "Stop", null, null, null, null, lat, lon, null, null, null, null, null))).EnsureSuccessStatusCode();
        }
        await factory.Services.GetRequiredService<IRouteCalculationQueue>().WaitForIdleAsync();

        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<WegmarkerlDbContext>();
        var legs = db.TravelLegs.Where(l => l.TripDayId == dayId).ToList();
        Assert.Equal(2, legs.Count);
        legs[0].RouteGeoJson = RouteGeometry.TagProvider(LegacyLine, "google");
        legs[1].RouteGeoJson = LegacyLine;
        foreach (var l in legs) l.DurationMinutes = 99;
        await db.SaveChangesAsync();
        return (trip.Id, dayId, legs[0].Id, legs[1].Id);
    }

    [Fact]
    public async Task OnlyProviderGoogle_ReroutesOnlyGoogleTaggedLegs()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var client = factory.CreateCookieClient();
        await GoogleMapsSettingsTests.RegisterAdminAsync(client, "recalc-google@wegmarkerl.test");
        var (tripId, dayId, googleLegId, legacyLegId) = await TripWithTwoLegsAsync(factory, client);

        var resp = await client.PostAsync($"/api/trips/{tripId}/days/{dayId}/recalculate-legs?onlyProvider=google", null);
        Assert.Equal(HttpStatusCode.OK, resp.StatusCode);
        var immediateLegs = (await resp.Content.ReadFromJsonAsync<List<TravelLegDto>>(JsonOptions))!;
        Assert.False(RouteGeometry.IsFromProvider(immediateLegs.Single(l => l.Id == googleLegId).RouteGeoJson, "google"));

        await factory.Services.GetRequiredService<IRouteCalculationQueue>().WaitForIdleAsync();
        var updatedTrip = await client.GetFromJsonAsync<TripDetailDto>($"/api/trips/{tripId}", JsonOptions);
        var legs = updatedTrip!.Days.Single(d => d.Id == dayId).Legs;

        var google = legs.Single(l => l.Id == googleLegId);
        Assert.Equal(RouteCalculationStatus.Calculated, google.RoutingStatus);
        Assert.Equal(14, google.DurationMinutes);
        Assert.False(RouteGeometry.IsFromProvider(google.RouteGeoJson, "google"));

        var legacy = legs.Single(l => l.Id == legacyLegId);
        Assert.Equal(99, legacy.DurationMinutes);
        Assert.Equal(LegacyLine, legacy.RouteGeoJson);
    }

    [Fact]
    public async Task UnknownOnlyProvider_IsRejected()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var client = factory.CreateCookieClient();
        await GoogleMapsSettingsTests.RegisterAdminAsync(client, "recalc-unknown@wegmarkerl.test");
        var (tripId, dayId, _, _) = await TripWithTwoLegsAsync(factory, client);

        var resp = await client.PostAsync($"/api/trips/{tripId}/days/{dayId}/recalculate-legs?onlyProvider=osrm", null);
        Assert.Equal(HttpStatusCode.BadRequest, resp.StatusCode);
    }
}
