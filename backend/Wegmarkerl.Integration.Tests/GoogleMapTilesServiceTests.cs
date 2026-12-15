using System.Net;
using System.Text.Json;
using Wegmarkerl.Businesslogic.Google;
using Wegmarkerl.Businesslogic.Interfaces;
using Wegmarkerl.DataAccess.Interfaces;
using Wegmarkerl.Entities.DTOs;
using Xunit;

namespace Wegmarkerl.Integration.Tests;

public sealed class GoogleMapTilesServiceTests
{
    private const string SessionJson = """{"session":"SESSION_A","expiry":"4102444800","tileWidth":256,"tileHeight":256,"imageFormat":"png"}""";
    private const string SessionJsonB = """{"session":"SESSION_B","expiry":"4102444800","tileWidth":256,"tileHeight":256,"imageFormat":"png"}""";
    private static readonly byte[] Png = [0x89, 0x50, 0x4E, 0x47];
    private const string SessionError = """{"error":{"code":400,"message":"The session token is invalid or expired.","status":"INVALID_ARGUMENT"}}""";

    private sealed class MutableSettingsStore(RuntimeSettings settings) : ISettingsStore
    {
        public RuntimeSettings Settings { get; set; } = settings;
        public long Version => 1;
        public Task<RuntimeSettings> GetAsync(CancellationToken cancellationToken = default) => Task.FromResult(Settings);
        public Task<RuntimeSettings> UpdateAsync(UpdateAdminSettingsRequest request, Guid updatedByUserId, CancellationToken cancellationToken = default) =>
            throw new NotSupportedException();
        public Task EnsureDefaultsAsync(CancellationToken cancellationToken = default) => Task.CompletedTask;
    }

    private sealed class StubClientFactory(HttpMessageHandler handler) : IHttpClientFactory
    {
        public HttpClient CreateClient(string name) => new(handler, disposeHandler: false);
    }

    private static RuntimeSettings Google(string mapType = "roadmap", string? key = "AIza-key") =>
        new() { MapProvider = "google", GoogleMapType = mapType, GoogleApiKey = key };

    private static (GoogleMapTilesService Service, StubHttpHandler Handler, MutableSettingsStore Store) Create(RuntimeSettings settings)
    {
        var handler = new StubHttpHandler();
        var store = new MutableSettingsStore(settings);
        return (new GoogleMapTilesService(new StubClientFactory(handler), store), handler, store);
    }

    private static bool IsCreateSession(HttpRequestMessage r) =>
        r.RequestUri!.AbsolutePath == "/v1/createSession";

    [Fact]
    public async Task Tiles_CreateSessionOnceAndReuseIt()
    {
        var (service, handler, _) = Create(Google());
        handler.Respond(HttpStatusCode.OK, SessionJson)
            .RespondBytes(HttpStatusCode.OK, Png, "image/png");

        var t1 = await service.GetTileAsync(3, 4, 5, "en");
        var t2 = await service.GetTileAsync(3, 4, 6, "en");

        Assert.NotNull(t1);
        Assert.NotNull(t2);
        Assert.Equal(Png, t1!.Content);
        Assert.Equal("image/png", t1.ContentType);
        Assert.Equal(1, handler.Requests.Count(r => IsCreateSession(r.Request)));

        var tileReq = handler.Requests[1].Request.RequestUri!;
        Assert.Equal("tile.googleapis.com", tileReq.Host);
        Assert.Equal("/v1/2dtiles/3/4/5", tileReq.AbsolutePath);
        Assert.Contains("session=SESSION_A", tileReq.Query);
        Assert.Contains("key=AIza-key", tileReq.Query);
    }

    [Theory]
    [InlineData("roadmap", "roadmap", false)]
    [InlineData("satellite", "satellite", false)]
    [InlineData("hybrid", "satellite", true)]
    [InlineData("terrain", "terrain", true)]
    public async Task CreateSession_BodyMatchesMapTypeAndLanguage(string configured, string expectedMapType, bool roadLayer)
    {
        var (service, handler, _) = Create(Google(configured));
        handler.Respond(HttpStatusCode.OK, SessionJson)
            .RespondBytes(HttpStatusCode.OK, Png, "image/png");

        await service.GetTileAsync(1, 0, 0, "de");

        var (req, body) = handler.Requests[0];
        Assert.Equal(HttpMethod.Post, req.Method);
        Assert.Contains("key=AIza-key", req.RequestUri!.Query);
        using var doc = JsonDocument.Parse(body!);
        var root = doc.RootElement;
        Assert.Equal(expectedMapType, root.GetProperty("mapType").GetString());
        Assert.Equal("de", root.GetProperty("language").GetString());
        Assert.Equal("DE", root.GetProperty("region").GetString());
        Assert.Equal("scaleFactor2x", root.GetProperty("scale").GetString());
        Assert.True(root.GetProperty("highDpi").GetBoolean());
        if (roadLayer)
        {
            Assert.Equal("layerRoadmap", root.GetProperty("layerTypes")[0].GetString());
        }
        else
        {
            Assert.False(root.TryGetProperty("layerTypes", out _));
        }
    }

    [Fact]
    public async Task UnsupportedLanguage_FallsBackToEnglish()
    {
        var (service, handler, _) = Create(Google());
        handler.Respond(HttpStatusCode.OK, SessionJson)
            .RespondBytes(HttpStatusCode.OK, Png, "image/png");

        await service.GetTileAsync(1, 0, 0, "xx\"; drop");

        using var doc = JsonDocument.Parse(handler.Requests[0].Body!);
        Assert.Equal("en", doc.RootElement.GetProperty("language").GetString());
        Assert.Equal("US", doc.RootElement.GetProperty("region").GetString());
    }

    [Fact]
    public async Task RejectedSession_IsRefreshedOnceAndTileRetried()
    {
        var (service, handler, _) = Create(Google());
        handler.Respond(HttpStatusCode.OK, SessionJson)
            .Respond(HttpStatusCode.BadRequest, SessionError)
            .Respond(HttpStatusCode.OK, SessionJsonB)
            .RespondBytes(HttpStatusCode.OK, Png, "image/png");

        var tile = await service.GetTileAsync(2, 1, 1, "en");

        Assert.NotNull(tile);
        Assert.Equal(4, handler.Requests.Count);
        Assert.Contains("session=SESSION_B", handler.Requests[3].Request.RequestUri!.Query);
    }

    [Fact]
    public async Task PersistentTileFailure_ReturnsNullAfterSingleRetry()
    {
        var (service, handler, _) = Create(Google());
        handler.Respond(HttpStatusCode.OK, SessionJson)
            .Respond(HttpStatusCode.BadRequest, SessionError)
            .Respond(HttpStatusCode.OK, SessionJsonB)
            .Respond(HttpStatusCode.BadRequest, SessionError);

        Assert.Null(await service.GetTileAsync(2, 1, 1, "en"));
        Assert.Equal(4, handler.Requests.Count);
    }

    [Fact]
    public async Task ChangedMapTypeOrKey_CreatesNewSession()
    {
        var (service, handler, store) = Create(Google("roadmap"));
        handler.Respond(HttpStatusCode.OK, SessionJson)
            .RespondBytes(HttpStatusCode.OK, Png, "image/png")
            .Respond(HttpStatusCode.OK, SessionJsonB)
            .RespondBytes(HttpStatusCode.OK, Png, "image/png")
            .Respond(HttpStatusCode.OK, SessionJson)
            .RespondBytes(HttpStatusCode.OK, Png, "image/png");

        await service.GetTileAsync(1, 0, 0, "en");
        store.Settings = Google("satellite");
        await service.GetTileAsync(1, 0, 0, "en");
        store.Settings = Google("satellite", key: "AIza-other");
        await service.GetTileAsync(1, 0, 0, "en");

        Assert.Equal(3, handler.Requests.Count(r => IsCreateSession(r.Request)));
    }

    [Fact]
    public async Task InactiveGoogleMap_ReturnsNullWithoutCallingGoogle()
    {
        var (osm, osmHandler, _) = Create(new RuntimeSettings { MapProvider = "osm", GoogleApiKey = "AIza-key" });
        Assert.Null(await osm.GetTileAsync(1, 0, 0, "en"));
        Assert.Null(await osm.GetViewportAsync(5, 49, 48, 17, 16, "en"));
        Assert.Empty(osmHandler.Requests);

        var (noKey, noKeyHandler, _) = Create(Google(key: null));
        Assert.Null(await noKey.GetTileAsync(1, 0, 0, "en"));
        Assert.Empty(noKeyHandler.Requests);
    }

    [Fact]
    public async Task CreateSessionFailure_ReturnsNull()
    {
        var (service, handler, _) = Create(Google());
        handler.Respond(HttpStatusCode.Forbidden, """{"error":{"message":"API not enabled"}}""");

        Assert.Null(await service.GetTileAsync(1, 0, 0, "en"));
    }

    [Fact]
    public async Task Viewport_ReturnsCopyrightForBounds()
    {
        var (service, handler, _) = Create(Google());
        handler.Respond(HttpStatusCode.OK, SessionJson)
            .Respond(HttpStatusCode.OK, """{"copyright":"Map data ©2026 Google","maxZoomRects":[]}""");

        var viewport = await service.GetViewportAsync(12, 48.3, 48.1, 16.5, 16.2, "en");

        Assert.Equal("Map data ©2026 Google", viewport!.Copyright);
        var uri = handler.Requests[1].Request.RequestUri!;
        Assert.Equal("/tile/v1/viewport", uri.AbsolutePath);
        Assert.Contains("session=SESSION_A", uri.Query);
        Assert.Contains("zoom=12", uri.Query);
        Assert.Contains("north=48.3", uri.Query);
        Assert.Contains("south=48.1", uri.Query);
        Assert.Contains("east=16.5", uri.Query);
        Assert.Contains("west=16.2", uri.Query);
    }

    /// <summary>createSession hands out S1, S2, ...; tiles on S1 are rejected only after all
    /// concurrent S1 requests are in flight, reproducing a page load hitting an expired session.</summary>
    private sealed class ExpiringSessionHandler(int concurrentRequests) : HttpMessageHandler
    {
        private int _sessions;
        private int _s1Arrivals;
        private readonly TaskCompletionSource _allArrived = new(TaskCreationOptions.RunContinuationsAsynchronously);
        private readonly TaskCompletionSource _refreshedSessionUsed = new(TaskCreationOptions.RunContinuationsAsynchronously);
        public int CreateSessionCalls => _sessions;

        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            var uri = request.RequestUri!;
            if (uri.AbsolutePath == "/v1/createSession")
            {
                var n = Interlocked.Increment(ref _sessions);
                return new HttpResponseMessage(HttpStatusCode.OK)
                {
                    Content = new StringContent($$"""{"session":"S{{n}}","expiry":"4102444800"}""")
                };
            }

            if (uri.AbsolutePath == "/tile/v1/viewport")
            {
                return new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent("""{"copyright":"Google"}""") };
            }

            if (uri.Query.Contains("session=S1&"))
            {
                var arrival = Interlocked.Increment(ref _s1Arrivals);
                if (arrival == concurrentRequests) _allArrived.TrySetResult();
                await _allArrived.Task.WaitAsync(TimeSpan.FromSeconds(5), cancellationToken);
                // The first rejection goes out at once; the rest only after the refreshed
                // session is already in use, i.e. they are late 403s for the old session.
                if (arrival != 1)
                {
                    await _refreshedSessionUsed.Task.WaitAsync(TimeSpan.FromSeconds(5), cancellationToken);
                }
                return new HttpResponseMessage(HttpStatusCode.BadRequest) { Content = new StringContent(SessionError) };
            }

            _refreshedSessionUsed.TrySetResult();
            return new HttpResponseMessage(HttpStatusCode.OK) { Content = new ByteArrayContent(Png) };
        }
    }

    [Fact]
    public async Task ConcurrentRejections_ShareOneRefreshedSession()
    {
        const int concurrent = 8;
        var handler = new ExpiringSessionHandler(concurrent);
        var service = new GoogleMapTilesService(new StubClientFactory(handler), new MutableSettingsStore(Google()));

        // Warm the cache with S1 (viewport request), then burst tiles on the now-expired S1.
        Assert.Equal("Google", (await service.GetViewportAsync(1, 1, 0, 1, 0, "en"))!.Copyright);
        Assert.Equal(1, handler.CreateSessionCalls);

        var tiles = await Task.WhenAll(Enumerable.Range(0, concurrent)
            .Select(i => Task.Run(() => service.GetTileAsync(5, i, 0, "en"))));

        Assert.All(tiles, Assert.NotNull);
        Assert.Equal(2, handler.CreateSessionCalls);
    }

    [Fact]
    public async Task TileErrorNotAboutTheSession_FailsOnlyThatTile()
    {
        var (service, handler, _) = Create(Google());
        handler.Respond(HttpStatusCode.OK, SessionJson)
            .Respond(HttpStatusCode.BadRequest, """{"error":{"code":400,"message":"Requested tile is out of range.","status":"INVALID_ARGUMENT"}}""");

        Assert.Null(await service.GetTileAsync(22, 0, 0, "en"));
        Assert.Equal(2, handler.Requests.Count);
        Assert.Equal(1, handler.Requests.Count(r => IsCreateSession(r.Request)));

        // Not remembered: the next tile still goes to Google with the same session
        handler.RespondBytes(HttpStatusCode.OK, Png, "image/png");
        Assert.NotNull(await service.GetTileAsync(3, 0, 0, "en"));
        Assert.Equal(3, handler.Requests.Count);
    }

    [Theory]
    [InlineData(HttpStatusCode.Forbidden, "API_KEY_SERVICE_BLOCKED", "Requests to this API tile.googleapis.com method are blocked.")]
    [InlineData(HttpStatusCode.BadRequest, "API_KEY_INVALID", "API key not valid. Please pass a valid API key.")]
    [InlineData(HttpStatusCode.Forbidden, "SERVICE_DISABLED", "Map Tiles API has not been used in project 123 before or it is disabled.")]
    public async Task KeyGoingBadWhileSessionIsValid_IsRememberedFor30Seconds(HttpStatusCode status, string reason, string message)
    {
        var (service, handler, _) = Create(Google());
        handler.Respond(HttpStatusCode.OK, SessionJson)
            .Respond(status, $$$"""{"error":{"code":{{{(int)status}}},"message":"{{{message}}}","details":[{"@type":"type.googleapis.com/google.rpc.ErrorInfo","reason":"{{{reason}}}"}]}}""");

        Assert.Null(await service.GetTileAsync(3, 0, 0, "en"));
        Assert.Null(await service.GetTileAsync(3, 0, 1, "en"));
        Assert.Null(await service.GetViewportAsync(5, 49, 48, 17, 16, "en"));

        Assert.Equal(2, handler.Requests.Count);
    }

    [Fact]
    public async Task FailedCreateSession_IsRememberedFor30Seconds()
    {
        var (service, handler, _) = Create(Google());
        handler.Respond(HttpStatusCode.Forbidden, """{"error":{"code":403,"message":"Map Tiles API has not been used"}}""");

        Assert.Null(await service.GetTileAsync(1, 0, 0, "en"));
        Assert.Null(await service.GetTileAsync(1, 0, 1, "en"));
        Assert.Null(await service.GetViewportAsync(5, 49, 48, 17, 16, "en"));
        Assert.Single(handler.Requests);
    }

    private sealed class ThrowingHandler : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken) =>
            throw new HttpRequestException("Network unreachable");
    }

    [Fact]
    public async Task NetworkFailure_ReturnsNullInsteadOfThrowing()
    {
        var service = new GoogleMapTilesService(new StubClientFactory(new ThrowingHandler()), new MutableSettingsStore(Google()));

        Assert.Null(await service.GetTileAsync(1, 0, 0, "en"));
        Assert.Null(await service.GetViewportAsync(5, 49, 48, 17, 16, "en"));
    }

    [Fact]
    public async Task Viewport_MaxZoomComesFromMostSpecificRectContainingTheCentre()
    {
        var (service, handler, _) = Create(Google("satellite"));
        handler.Respond(HttpStatusCode.OK, SessionJson)
            .Respond(HttpStatusCode.OK, """
                {"copyright":"Imagery ©2026 Google","maxZoomRects":[
                  {"maxZoom":19,"north":90,"south":-90,"east":180,"west":-180},
                  {"maxZoom":9,"north":48.5,"south":48.0,"east":16.6,"west":16.0},
                  {"maxZoom":21,"north":10,"south":0,"east":10,"west":0}
                ]}
                """);

        var viewport = await service.GetViewportAsync(12, 48.3, 48.1, 16.5, 16.2, "en");

        Assert.Equal(9, viewport!.MaxZoom);
        // The browser gets the areas too, so it can stop zooming without waiting for a new request
        Assert.Equal(
            [new MaxZoomRect(19, 90, -90, 180, -180), new MaxZoomRect(9, 48.5, 48.0, 16.6, 16.0), new MaxZoomRect(21, 10, 0, 10, 0)],
            viewport.MaxZoomRects);
    }

    [Fact]
    public async Task Viewport_WithoutRectsForTheCentre_AllowsZoom22()
    {
        var (service, handler, _) = Create(Google());
        handler.Respond(HttpStatusCode.OK, SessionJson)
            .Respond(HttpStatusCode.OK, """{"copyright":"Map data ©2026 Google","maxZoomRects":[]}""");

        Assert.Equal(22, (await service.GetViewportAsync(12, 48.3, 48.1, 16.5, 16.2, "en"))!.MaxZoom);
    }
}
