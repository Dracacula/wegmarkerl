using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Hosting;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.DependencyInjection;
using Wegmarkerl.Entities.DTOs;
using Wegmarkerl.Entities.Enums;
using Xunit;

namespace Wegmarkerl.Integration.Tests;

public sealed class MapTileEndpointTests
{
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web)
    {
        Converters = { new JsonStringEnumConverter() }
    };

    private static async Task EnableGoogleMapAsync(HttpClient admin)
    {
        var s = await GoogleMapsSettingsTests.GetSettingsAsync(admin);
        var resp = await admin.PutAsJsonAsync(
            "/api/admin/settings",
            GoogleMapsSettingsTests.ToUpdate(s, mapProvider: "google", googleApiKey: "AIza-key"));
        Assert.Equal(HttpStatusCode.OK, resp.StatusCode);
    }

    private static async Task<ShareLinkDto> CreateShareAsync(HttpClient owner, DateTimeOffset? expiresAt = null)
    {
        var trip = await (await owner.PostAsJsonAsync("/api/trips", new CreateTripRequest("Tiles Trip", null, null, null)))
            .Content.ReadFromJsonAsync<TripDetailDto>(JsonOptions);
        var share = await (await owner.PostAsJsonAsync($"/api/trips/{trip!.Id}/shares", new CreateShareLinkRequest(
            "Everyone", ShareScopeType.FullTrip, null, null, false, false, expiresAt)))
            .Content.ReadFromJsonAsync<ShareLinkDto>(JsonOptions);
        return share!;
    }

    [Fact]
    public async Task LoggedInUser_GetsTileWithCacheHeaders()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var admin = factory.CreateCookieClient();
        await GoogleMapsSettingsTests.RegisterAdminAsync(admin, "tiles-user@wegmarkerl.test");
        await EnableGoogleMapAsync(admin);

        var resp = await admin.GetAsync("/api/map/tiles/3/4/5?lang=de");

        Assert.Equal(HttpStatusCode.OK, resp.StatusCode);
        Assert.Equal("image/png", resp.Content.Headers.ContentType!.MediaType);
        Assert.Equal(FakeGoogleMapTiles.TileBytes, await resp.Content.ReadAsByteArrayAsync());
        Assert.True(resp.Headers.CacheControl!.Private);
        Assert.Equal(TimeSpan.FromHours(1), resp.Headers.CacheControl.MaxAge);
        Assert.Equal("de", factory.FakeTiles.LastLang);
    }

    [Fact]
    public async Task Anonymous_WithoutShareToken_IsUnauthorized()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var admin = factory.CreateCookieClient();
        using var anon = factory.CreateCookieClient();
        await GoogleMapsSettingsTests.RegisterAdminAsync(admin, "tiles-anon@wegmarkerl.test");
        await EnableGoogleMapAsync(admin);

        Assert.Equal(HttpStatusCode.Unauthorized, (await anon.GetAsync("/api/map/tiles/3/4/5")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await anon.GetAsync("/api/map/tiles/3/4/5?share=not-a-token")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await anon.GetAsync("/api/map/viewport?zoom=3&north=1&south=0&east=1&west=0")).StatusCode);
        Assert.Equal(0, factory.FakeTiles.TileCalls);
    }

    [Fact]
    public async Task Anonymous_WithActiveShare_GetsTilesAndCopyright_RevokedShareDoesNot()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var admin = factory.CreateCookieClient();
        using var anon = factory.CreateCookieClient();
        await GoogleMapsSettingsTests.RegisterAdminAsync(admin, "tiles-share@wegmarkerl.test");
        await EnableGoogleMapAsync(admin);

        var active = await CreateShareAsync(admin);
        var tile = await anon.GetAsync($"/api/map/tiles/3/4/5?share={active.Token}");
        Assert.Equal(HttpStatusCode.OK, tile.StatusCode);

        var viewport = await anon.GetFromJsonAsync<JsonElement>(
            $"/api/map/viewport?zoom=12&north=48.3&south=48.1&east=16.5&west=16.2&share={active.Token}");
        Assert.Equal("Map data ©2026 Google", viewport.GetProperty("copyright").GetString());
        Assert.Equal(21, viewport.GetProperty("maxZoom").GetInt32());
        var rect = Assert.Single(viewport.GetProperty("maxZoomRects").EnumerateArray());
        Assert.Equal(21, rect.GetProperty("maxZoom").GetInt32());
        Assert.Equal(90, rect.GetProperty("north").GetDouble());

        var revoked = await CreateShareAsync(admin);
        var del = await admin.DeleteAsync($"/api/trips/{revoked.TripId}/shares/{revoked.Id}");
        Assert.True(del.IsSuccessStatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await anon.GetAsync($"/api/map/tiles/3/4/5?share={revoked.Token}")).StatusCode);
    }

    [Fact]
    public async Task OsmProvider_ReturnsNotFound()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var admin = factory.CreateCookieClient();
        await GoogleMapsSettingsTests.RegisterAdminAsync(admin, "tiles-osm@wegmarkerl.test");

        Assert.Equal(HttpStatusCode.NotFound, (await admin.GetAsync("/api/map/tiles/3/4/5")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await admin.GetAsync("/api/map/viewport?zoom=3&north=1&south=0&east=1&west=0")).StatusCode);
        Assert.Equal(0, factory.FakeTiles.TileCalls);
    }

    [Theory]
    [InlineData("/api/map/tiles/23/0/0")]
    [InlineData("/api/map/tiles/2/4/0")]
    [InlineData("/api/map/tiles/2/0/-1")]
    public async Task OutOfRangeTileCoordinates_AreBadRequest(string url)
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var admin = factory.CreateCookieClient();
        await GoogleMapsSettingsTests.RegisterAdminAsync(admin, $"tiles-range-{url.GetHashCode()}@wegmarkerl.test");
        await EnableGoogleMapAsync(admin);

        Assert.Equal(HttpStatusCode.BadRequest, (await admin.GetAsync(url)).StatusCode);
        Assert.Equal(0, factory.FakeTiles.TileCalls);
    }

    [Fact]
    public async Task ShareToken_HasOneTileBudgetAcrossAllViewers()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        using var factory = baseFactory.WithWebHostBuilder(b => b.UseSetting("Wegmarkerl:ShareTilesPerMinute", "2"));
        using var admin = factory.CreateClient(new Microsoft.AspNetCore.Mvc.Testing.WebApplicationFactoryClientOptions { HandleCookies = true });
        using var viewerA = factory.CreateClient();
        using var viewerB = factory.CreateClient();
        await GoogleMapsSettingsTests.RegisterAdminAsync(admin, "tiles-budget@wegmarkerl.test");
        await EnableGoogleMapAsync(admin);
        var share = await CreateShareAsync(admin);

        Assert.Equal(HttpStatusCode.OK, (await viewerA.GetAsync($"/api/map/tiles/1/0/0?share={share.Token}")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await viewerB.GetAsync($"/api/map/tiles/1/0/1?share={share.Token}")).StatusCode);
        Assert.Equal(HttpStatusCode.TooManyRequests, (await viewerA.GetAsync($"/api/map/tiles/1/1/0?share={share.Token}")).StatusCode);

        // Signed-in users are not charged against share budgets
        Assert.Equal(HttpStatusCode.OK, (await admin.GetAsync("/api/map/tiles/1/1/1")).StatusCode);
    }

    [Fact]
    public async Task RevokedShare_IsRefusedOnTheVeryNextTile()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var admin = factory.CreateCookieClient();
        using var anon = factory.CreateCookieClient();
        await GoogleMapsSettingsTests.RegisterAdminAsync(admin, "tiles-revoke-now@wegmarkerl.test");
        await EnableGoogleMapAsync(admin);
        var share = await CreateShareAsync(admin);

        Assert.Equal(HttpStatusCode.OK, (await anon.GetAsync($"/api/map/tiles/3/4/5?share={share.Token}")).StatusCode);
        Assert.True((await admin.DeleteAsync($"/api/trips/{share.TripId}/shares/{share.Id}")).IsSuccessStatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await anon.GetAsync($"/api/map/tiles/3/4/6?share={share.Token}")).StatusCode);
    }

    [Fact]
    public async Task ExpiringShare_StopsAtItsExpiryTime()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var admin = factory.CreateCookieClient();
        using var anon = factory.CreateCookieClient();
        await GoogleMapsSettingsTests.RegisterAdminAsync(admin, "tiles-expiry@wegmarkerl.test");
        await EnableGoogleMapAsync(admin);
        // 5 s leaves a slow CI runner ample time for the first tile; the wait is measured from the
        // link's real expiry, so the second tile is always past it.
        var expiresAt = DateTimeOffset.UtcNow.AddSeconds(5);
        var share = await CreateShareAsync(admin, expiresAt);

        Assert.Equal(HttpStatusCode.OK, (await anon.GetAsync($"/api/map/tiles/3/4/5?share={share.Token}")).StatusCode);
        var untilExpired = expiresAt - DateTimeOffset.UtcNow + TimeSpan.FromMilliseconds(300);
        if (untilExpired > TimeSpan.Zero) await Task.Delay(untilExpired);
        Assert.Equal(HttpStatusCode.Unauthorized, (await anon.GetAsync($"/api/map/tiles/3/4/6?share={share.Token}")).StatusCode);
    }

    [Fact]
    public async Task AlreadyExpiredShare_IsRefused()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var admin = factory.CreateCookieClient();
        using var anon = factory.CreateCookieClient();
        await GoogleMapsSettingsTests.RegisterAdminAsync(admin, "tiles-expired@wegmarkerl.test");
        await EnableGoogleMapAsync(admin);
        var share = await CreateShareAsync(admin);

        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<Wegmarkerl.DataAccess.Persistence.WegmarkerlDbContext>();
            var link = db.ShareLinks.Single(s => s.Token == share.Token);
            link.ExpiresAt = DateTimeOffset.UtcNow.AddMinutes(-1);
            await db.SaveChangesAsync();
        }

        Assert.Equal(HttpStatusCode.Unauthorized, (await anon.GetAsync($"/api/map/tiles/3/4/5?share={share.Token}")).StatusCode);
    }

    [Fact]
    public async Task RevokedShare_StaysRefused_EvenIfALookupStillInFlightCachesItAsActive()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var admin = factory.CreateCookieClient();
        using var anon = factory.CreateCookieClient();
        await GoogleMapsSettingsTests.RegisterAdminAsync(admin, "tiles-revoke-race@wegmarkerl.test");
        await EnableGoogleMapAsync(admin);
        var share = await CreateShareAsync(admin);

        Assert.True((await admin.DeleteAsync($"/api/trips/{share.TripId}/shares/{share.Id}")).IsSuccessStatusCode);
        // A tile lookup that read the row just before the revoke committed writes its result afterwards
        factory.Services.GetRequiredService<IMemoryCache>()
            .Set($"share-active:{share.Token}", true, new MemoryCacheEntryOptions
            {
                AbsoluteExpirationRelativeToNow = TimeSpan.FromSeconds(30),
                Size = 1
            });

        Assert.Equal(HttpStatusCode.Unauthorized, (await anon.GetAsync($"/api/map/tiles/3/4/6?share={share.Token}")).StatusCode);
    }

    [Fact]
    public async Task DeletingTheTrip_StopsItsShareLinksTilesImmediately()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var admin = factory.CreateCookieClient();
        using var anon = factory.CreateCookieClient();
        await GoogleMapsSettingsTests.RegisterAdminAsync(admin, "tiles-trip-deleted@wegmarkerl.test");
        await EnableGoogleMapAsync(admin);
        var share = await CreateShareAsync(admin);

        Assert.Equal(HttpStatusCode.OK, (await anon.GetAsync($"/api/map/tiles/3/4/5?share={share.Token}")).StatusCode);
        Assert.True((await admin.DeleteAsync($"/api/trips/{share.TripId}")).IsSuccessStatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await anon.GetAsync($"/api/map/tiles/3/4/6?share={share.Token}")).StatusCode);
    }
}
