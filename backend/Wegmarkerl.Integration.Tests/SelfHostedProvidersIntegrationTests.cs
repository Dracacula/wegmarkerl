using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.DependencyInjection;
using Wegmarkerl.Businesslogic.Interfaces;
using Wegmarkerl.Entities.DTOs;
using Wegmarkerl.Entities.Enums;
using Xunit;

namespace Wegmarkerl.Integration.Tests;

public sealed class SelfHostedProvidersIntegrationTests : IDisposable
{
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web)
    {
        Converters = { new JsonStringEnumConverter() }
    };

    private readonly string _tempTilesDir = Path.Combine(Path.GetTempPath(), $"wegmarkerl-tiles-{Guid.NewGuid():N}");

    public SelfHostedProvidersIntegrationTests()
    {
        Directory.CreateDirectory(_tempTilesDir);
        File.WriteAllBytes(Path.Combine(_tempTilesDir, "region.pmtiles"), Encoding.ASCII.GetBytes("PMTiles0123456789ABCDEF"));
        var fontsDir = Path.Combine(_tempTilesDir, "fonts", "Noto Sans Regular");
        Directory.CreateDirectory(fontsDir);
        File.WriteAllBytes(Path.Combine(fontsDir, "0-255.pbf"), [0x0A, 0x0B, 0x0C, 0x0D]);
    }

    public void Dispose()
    {
        if (Directory.Exists(_tempTilesDir))
        {
            Directory.Delete(_tempTilesDir, recursive: true);
        }
    }

    [Fact]
    public async Task SelfHostedPmTiles_RequiresAuthOrShare_SupportsHttpRange_AndRejectsTraversal()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        using var factory = baseFactory.WithWebHostBuilder(b => b.UseSetting("Storage:TilesPath", _tempTilesDir));
        using var anonClient = factory.CreateClient(new WebApplicationFactoryClientOptions { HandleCookies = false, AllowAutoRedirect = false });
        using var authClient = factory.CreateClient(new WebApplicationFactoryClientOptions { HandleCookies = true, AllowAutoRedirect = false });

        await GoogleMapsSettingsTests.RegisterAdminAsync(authClient, "tiles-admin@wegmarkerl.test");

        // Anonymous requests without share token -> 401 (both archive and font glyphs).
        Assert.Equal(HttpStatusCode.Unauthorized, (await anonClient.GetAsync("/api/map/selfhosted/region.pmtiles")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await anonClient.GetAsync("/api/map/selfhosted/fonts/Noto%20Sans%20Regular/0-255.pbf")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await anonClient.GetAsync("/api/map/selfhosted/region.pmtiles?share=invalid-token")).StatusCode);

        // Public config reports local fonts available.
        var cfg = await authClient.GetFromJsonAsync<PublicConfigDto>("/api/config", JsonOptions);
        Assert.True(cfg!.HasLocalTileFonts);

        // Admin can save the same-origin PMTiles URL without enabling AllowPrivateProviderUrls.
        var current = await authClient.GetFromJsonAsync<AdminSettingsDto>("/api/admin/settings", JsonOptions);
        var saveResp = await authClient.PutAsJsonAsync("/api/admin/settings",
            GoogleMapsSettingsTests.ToUpdate(current!, mapProvider: "osm", tileMaxZoom: 15) with
            {
                OsmTileUrl = "/api/map/selfhosted/region.pmtiles",
                OsmTileAttribution = "© OpenStreetMap contributors"
            });
        Assert.Equal(HttpStatusCode.OK, saveResp.StatusCode);

        // Authenticated Range request returns 206 Partial Content with exact bytes.
        using var rangeReq = new HttpRequestMessage(HttpMethod.Get, "/api/map/selfhosted/region.pmtiles");
        rangeReq.Headers.Range = new RangeHeaderValue(0, 6);
        var rangeResp = await authClient.SendAsync(rangeReq);
        Assert.Equal(HttpStatusCode.PartialContent, rangeResp.StatusCode);
        Assert.Equal("PMTiles", await rangeResp.Content.ReadAsStringAsync());

        // Font glyph PBF serves cleanly.
        var fontResp = await authClient.GetAsync("/api/map/selfhosted/fonts/Noto%20Sans%20Regular/0-255.pbf");
        Assert.Equal(HttpStatusCode.OK, fontResp.StatusCode);
        Assert.Equal([0x0A, 0x0B, 0x0C, 0x0D], await fontResp.Content.ReadAsByteArrayAsync());

        // Path traversal and non-.pmtiles files are rejected.
        Assert.Equal(HttpStatusCode.BadRequest, (await authClient.GetAsync("/api/map/selfhosted/secret.txt")).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await authClient.GetAsync("/api/map/selfhosted/fonts/..%2Fetc/0-255.pbf")).StatusCode);

        // Active share link allows anonymous range access.
        var trip = await (await authClient.PostAsJsonAsync("/api/trips", new CreateTripRequest("Shared Tile Trip", null, null, null)))
            .Content.ReadFromJsonAsync<TripDetailDto>(JsonOptions);
        var share = await (await authClient.PostAsJsonAsync($"/api/trips/{trip!.Id}/shares",
            new CreateShareLinkRequest("Public", ShareScopeType.FullTrip, null, null)))
            .Content.ReadFromJsonAsync<ShareLinkDto>(JsonOptions);

        var sharedResp = await anonClient.GetAsync($"/api/map/selfhosted/region.pmtiles?share={share!.Token}");
        Assert.Equal(HttpStatusCode.OK, sharedResp.StatusCode);
    }

    [Fact]
    public async Task TrustedProviderHosts_AllowsConfiguredInternalRouter_AndExemptsFromDemoRoutingBudget()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        using var factory = baseFactory.WithWebHostBuilder(b => b
            .UseSetting("Wegmarkerl:AllowPrivateProviderUrls", "false")
            .UseSetting("Wegmarkerl:TrustedProviderHosts", "valhalla")
            .UseSetting("RateLimiting:StopRoutingPermitLimit", "1")
            .UseSetting("RateLimiting:RoutingGlobalPermitLimit", "1"));
        using var client = factory.CreateClient(new WebApplicationFactoryClientOptions { HandleCookies = true, AllowAutoRedirect = false });

        await GoogleMapsSettingsTests.RegisterAdminAsync(client, "trusted-host@wegmarkerl.test");
        var current = await client.GetFromJsonAsync<AdminSettingsDto>("/api/admin/settings", JsonOptions);

        // Untrusted internal host is still rejected when global AllowPrivateProviderUrls is false.
        var badResp = await client.PutAsJsonAsync("/api/admin/settings",
            GoogleMapsSettingsTests.ToUpdate(current!, routingProvider: "osrm") with
            {
                RoutingBaseUrl = "http://untrusted-router:5000"
            });
        Assert.Equal(HttpStatusCode.BadRequest, badResp.StatusCode);

        // OIDC issuer does NOT use TrustedProviderHosts — stays strictly rejected without AllowPrivateProviderUrls.
        var badOidcResp = await client.PutAsJsonAsync("/api/admin/settings",
            GoogleMapsSettingsTests.ToUpdate(current!) with
            {
                OidcIssuerUrl = "http://valhalla:8080/realms/test"
            });
        Assert.Equal(HttpStatusCode.BadRequest, badOidcResp.StatusCode);

        // Trusted host `http://valhalla:8002` is accepted even with AllowPrivateProviderUrls=false.
        var goodResp = await client.PutAsJsonAsync("/api/admin/settings",
            GoogleMapsSettingsTests.ToUpdate(current!, routingProvider: "osrm") with
            {
                RoutingBaseUrl = "http://valhalla:8002"
            });
        Assert.Equal(HttpStatusCode.OK, goodResp.StatusCode);

        // Create 3 stops (2 legs) + recalculate day: exceeds the 1-call demo budget, but succeeds because `valhalla` is trusted!
        var trip = await (await client.PostAsJsonAsync("/api/trips", new CreateTripRequest("Local Router Trip", null, null, null)))
            .Content.ReadFromJsonAsync<TripDetailDto>(JsonOptions);
        var dayId = trip!.Days[0].Id;
        await client.PostAsJsonAsync($"/api/trips/{trip.Id}/days/{dayId}/stops", new CreateStopRequest(
            "A", null, null, null, null, 47.14, 9.52, null, null, null, null, null));
        await client.PostAsJsonAsync($"/api/trips/{trip.Id}/days/{dayId}/stops", new CreateStopRequest(
            "B", null, null, null, null, 47.15, 9.51, null, null, null, null, null));
        await client.PostAsJsonAsync($"/api/trips/{trip.Id}/days/{dayId}/stops", new CreateStopRequest(
            "C", null, null, null, null, 47.16, 9.50, null, null, null, null, null));

        var queue = factory.Services.GetRequiredService<IRouteCalculationQueue>();
        await queue.WaitForIdleAsync(new CancellationTokenSource(TimeSpan.FromSeconds(5)).Token);
        Assert.Equal(2, baseFactory.FakeRouter.CallCount);

        var recalcResp = await client.PostAsync($"/api/trips/{trip.Id}/days/{dayId}/recalculate-legs", null);
        Assert.Equal(HttpStatusCode.OK, recalcResp.StatusCode);
        await queue.WaitForIdleAsync(new CancellationTokenSource(TimeSpan.FromSeconds(5)).Token);
        Assert.Equal(4, baseFactory.FakeRouter.CallCount);
    }

    [Fact]
    public async Task AdminBulkRecalculate_RetriesFallbackLegs_AndStopInsertPreservesLegAttachmentsAndInfersMode()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var client = factory.CreateCookieClient();
        await GoogleMapsSettingsTests.RegisterAdminAsync(client, "phase3-admin@wegmarkerl.test");

        // Enable MOTIS transit routing in admin settings -> public config reports TransitRoutingEnabled=true.
        var current = await client.GetFromJsonAsync<AdminSettingsDto>("/api/admin/settings", JsonOptions);
        var motisResp = await client.PutAsJsonAsync("/api/admin/settings",
            GoogleMapsSettingsTests.ToUpdate(current!) with
            {
                TransitRoutingProvider = "motis",
                TransitRoutingBaseUrl = "https://api.transitous.org"
            });
        Assert.Equal(HttpStatusCode.OK, motisResp.StatusCode);
        var publicCfg = await client.GetFromJsonAsync<PublicConfigDto>("/api/config", JsonOptions);
        Assert.True(publicCfg!.TransitRoutingEnabled);

        // Simulate router outage during initial stop creation -> leg settles as Fallback.
        factory.FakeRouter.ShouldFail = true;
        var trip = await (await client.PostAsJsonAsync("/api/trips", new CreateTripRequest("Phase 3 Trip", null, null, null)))
            .Content.ReadFromJsonAsync<TripDetailDto>(JsonOptions);
        var dayId = trip!.Days[0].Id;

        await client.PostAsJsonAsync($"/api/trips/{trip.Id}/days/{dayId}/stops", new CreateStopRequest(
            "Vienna", null, null, null, null, 48.2082, 16.3738, null, null, null, null, null));
        var s2Mut = await (await client.PostAsJsonAsync($"/api/trips/{trip.Id}/days/{dayId}/stops", new CreateStopRequest(
            "Vienna Nearby", null, null, null, null, 48.2150, 16.3800, null, null, null, null, null)))
            .Content.ReadFromJsonAsync<StopMutationResponse>(JsonOptions);
        var legId = Assert.Single(s2Mut!.RecalculatedLegs).Id;

        var queue = factory.Services.GetRequiredService<IRouteCalculationQueue>();
        await queue.WaitForIdleAsync(new CancellationTokenSource(TimeSpan.FromSeconds(5)).Token);

        // Attach a ticket link to the leg, then insert a stop between A and B -> attachment moves to Trip instead of being deleted!
        using (var form = new MultipartFormDataContent())
        {
            form.Add(new StringContent("Leg"), "ownerType");
            form.Add(new StringContent(legId.ToString()), "ownerId");
            form.Add(new StringContent("Link"), "kind");
            form.Add(new StringContent("Rail Ticket"), "label");
            form.Add(new StringContent("https://tickets.example.org/rail/42"), "externalUrl");
            var attResp = await client.PostAsync($"/api/trips/{trip.Id}/attachments", form);
            Assert.Equal(HttpStatusCode.Created, attResp.StatusCode);
        }

        // Insert a long-distance stop (Tokyo) at index 1 between Vienna and Vienna Nearby -> infers Flight (>300 km) & preserves ticket on Day!
        var inserted = await (await client.PostAsJsonAsync($"/api/trips/{trip.Id}/days/{dayId}/stops", new CreateStopRequest(
            "Tokyo", null, 1, null, null, 35.6762, 139.6503, null, null, null, null, null)))
            .Content.ReadFromJsonAsync<StopMutationResponse>(JsonOptions);
        Assert.All(inserted!.RecalculatedLegs, l => Assert.Equal(TravelMode.Flight, l.Mode));

        var tripAfterInsert = await client.GetFromJsonAsync<TripDetailDto>($"/api/trips/{trip.Id}", JsonOptions);
        var preserved = Assert.Single(tripAfterInsert!.Attachments);
        Assert.Equal("Rail Ticket", preserved.Label);
        Assert.Equal(AttachmentOwnerType.Trip, preserved.OwnerType);
        Assert.Equal(trip.Id, preserved.OwnerId);

        // Add another short local pair while router is down -> Fallback; then recover router and trigger admin bulk retry!
        await client.PostAsJsonAsync($"/api/trips/{trip.Id}/days/{dayId}/stops", new CreateStopRequest(
            "Vienna South", null, null, null, null, 48.2190, 16.3820, null, null, null, null, null));
        await queue.WaitForIdleAsync(new CancellationTokenSource(TimeSpan.FromSeconds(5)).Token);

        factory.FakeRouter.ShouldFail = false;
        var bulkResp = await client.PostAsync("/api/admin/routing/recalculate?onlyFallback=true", null);
        Assert.Equal(HttpStatusCode.OK, bulkResp.StatusCode);
        var bulk = await bulkResp.Content.ReadFromJsonAsync<BulkRouteRecalculateResponse>(JsonOptions);
        Assert.Equal(1, bulk!.QueuedCount);
        Assert.False(bulk.Truncated);

        await queue.WaitForIdleAsync(new CancellationTokenSource(TimeSpan.FromSeconds(5)).Token);
        var finalTrip = await client.GetFromJsonAsync<TripDetailDto>($"/api/trips/{trip.Id}", JsonOptions);
        var walkLeg = finalTrip!.Days.Single(d => d.Id == dayId).Legs.Single(l => l.Mode == TravelMode.Walk);
        Assert.Equal(RouteCalculationStatus.Calculated, walkLeg.RoutingStatus);
    }

    [Fact]
    public async Task AdminBulkRecalculate_RespectsGlobalRoutingCallBudget_AndTruncatesExcessOnPublicProviders()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        using var factory = baseFactory.WithWebHostBuilder(b => b
            .UseSetting("RateLimiting:StopRoutingPermitLimit", "10")
            .UseSetting("RateLimiting:RoutingGlobalPermitLimit", "3"));
        using var client = factory.CreateClient(new WebApplicationFactoryClientOptions { HandleCookies = true, AllowAutoRedirect = false });
        await GoogleMapsSettingsTests.RegisterAdminAsync(client, "phase3-budget@wegmarkerl.test");

        // Create 3 stops (2 Walk legs) while router fails -> spends 2 of 3 global permits, leaving 1 permit.
        baseFactory.FakeRouter.ShouldFail = true;
        var trip = await (await client.PostAsJsonAsync("/api/trips", new CreateTripRequest("Budget Bulk Trip", null, null, null)))
            .Content.ReadFromJsonAsync<TripDetailDto>(JsonOptions);
        var dayId = trip!.Days[0].Id;

        await client.PostAsJsonAsync($"/api/trips/{trip.Id}/days/{dayId}/stops", new CreateStopRequest(
            "Stop 1", null, null, null, null, 48.10, 16.10, null, null, null, null, null));
        await client.PostAsJsonAsync($"/api/trips/{trip.Id}/days/{dayId}/stops", new CreateStopRequest(
            "Stop 2", null, null, null, null, 48.105, 16.105, null, null, null, null, null));
        await client.PostAsJsonAsync($"/api/trips/{trip.Id}/days/{dayId}/stops", new CreateStopRequest(
            "Stop 3", null, null, null, null, 48.110, 16.110, null, null, null, null, null));

        var queue = factory.Services.GetRequiredService<IRouteCalculationQueue>();
        await queue.WaitForIdleAsync(new CancellationTokenSource(TimeSpan.FromSeconds(5)).Token);
        Assert.Equal(2, baseFactory.FakeRouter.CallCount);

        // Recover router: 2 Fallback legs exist, but only 1 global permit remains -> bulk retry must queue 1 and set Truncated=true!
        baseFactory.FakeRouter.ShouldFail = false;
        var bulkResp = await client.PostAsync("/api/admin/routing/recalculate?onlyFallback=true", null);
        Assert.Equal(HttpStatusCode.OK, bulkResp.StatusCode);
        var bulk = await bulkResp.Content.ReadFromJsonAsync<BulkRouteRecalculateResponse>(JsonOptions);
        Assert.Equal(1, bulk!.QueuedCount);
        Assert.Equal(1, bulk.SkippedCount);
        Assert.True(bulk.Truncated);

        await queue.WaitForIdleAsync(new CancellationTokenSource(TimeSpan.FromSeconds(5)).Token);
        Assert.Equal(3, baseFactory.FakeRouter.CallCount);
    }
}
