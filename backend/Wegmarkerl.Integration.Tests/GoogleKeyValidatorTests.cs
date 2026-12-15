using System.Net;
using System.Text.Json;
using Wegmarkerl.Businesslogic.Google;
using Wegmarkerl.Businesslogic.Interfaces;
using Wegmarkerl.Entities.DTOs;
using Xunit;

namespace Wegmarkerl.Integration.Tests;

public sealed class GoogleKeyValidatorTests
{
    private sealed class StubClientFactory(HttpMessageHandler handler) : IHttpClientFactory
    {
        public HttpClient CreateClient(string name) => new(handler, disposeHandler: false);
    }

    private sealed class ThrowingHandler : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken) =>
            throw new HttpRequestException("No route to host");
    }

    private static string GoogleError(int code, string reason) =>
        $$$"""{"error":{"code":{{{code}}},"message":"Denied","status":"PERMISSION_DENIED","details":[{"@type":"type.googleapis.com/google.rpc.ErrorInfo","reason":"{{{reason}}}","domain":"googleapis.com"}]}}""";

    private const string Session = """{"session":"S1","expiry":"4102444800"}""";

    private static GoogleKeyValidator Create(HttpMessageHandler handler) => new(new StubClientFactory(handler));

    [Fact]
    public async Task ValidKey_ChecksAllThreeApisWithCheapestRequests()
    {
        var handler = new StubHttpHandler()
            .Respond(HttpStatusCode.OK, Session)
            .Respond(HttpStatusCode.OK, """{"routes":[{"duration":"300s"}]}""")
            .Respond(HttpStatusCode.OK, """{"places":[{"id":"abc"}]}""");

        Assert.Null(await Create(handler).ValidateAsync("AIza-key"));

        Assert.Equal(3, handler.Requests.Count);
        var (tiles, _) = handler.Requests[0];
        Assert.Equal("/v1/createSession", tiles.RequestUri!.AbsolutePath);
        Assert.Contains("key=AIza-key", tiles.RequestUri.Query);

        var (routes, routesBody) = handler.Requests[1];
        Assert.Equal(GoogleRoutesProvider.Endpoint, routes.RequestUri!.ToString());
        Assert.Equal("routes.duration", routes.Headers.GetValues("X-Goog-FieldMask").Single());
        Assert.Equal("AIza-key", routes.Headers.GetValues("X-Goog-Api-Key").Single());
        using (var doc = JsonDocument.Parse(routesBody!))
        {
            Assert.Equal("DRIVE", doc.RootElement.GetProperty("travelMode").GetString());
        }

        var (places, _) = handler.Requests[2];
        Assert.Equal(GooglePlacesGeocodingProvider.Endpoint, places.RequestUri!.ToString());
        Assert.Equal("places.id", places.Headers.GetValues("X-Goog-FieldMask").Single());
    }

    [Fact]
    public async Task InvalidKey_IsReportedFromFirstCheck()
    {
        var handler = new StubHttpHandler().Respond(HttpStatusCode.BadRequest, GoogleError(400, "API_KEY_INVALID"));

        var problem = await Create(handler).ValidateAsync("bad");

        Assert.Equal(new GoogleKeyProblem("invalidKey", "Map Tiles API"), problem);
        Assert.Single(handler.Requests);
    }

    [Fact]
    public async Task DisabledRoutesApi_StopsBeforePlaces()
    {
        var handler = new StubHttpHandler()
            .Respond(HttpStatusCode.OK, Session)
            .Respond(HttpStatusCode.Forbidden, GoogleError(403, "SERVICE_DISABLED"));

        var problem = await Create(handler).ValidateAsync("AIza-key");

        Assert.Equal(new GoogleKeyProblem("serviceDisabled", "Routes API"), problem);
        Assert.Equal(2, handler.Requests.Count);
    }

    [Fact]
    public async Task KeyRestrictedAwayFromPlaces_IsServiceDisabled()
    {
        var handler = new StubHttpHandler()
            .Respond(HttpStatusCode.OK, Session)
            .Respond(HttpStatusCode.OK, """{"routes":[]}""")
            .Respond(HttpStatusCode.Forbidden, GoogleError(403, "API_KEY_SERVICE_BLOCKED"));

        Assert.Equal(new GoogleKeyProblem("serviceDisabled", "Places API (New)"), await Create(handler).ValidateAsync("AIza-key"));
    }

    [Fact]
    public async Task OtherRefusal_IsRejectedWithApiName()
    {
        var handler = new StubHttpHandler()
            .Respond(HttpStatusCode.OK, Session)
            .Respond(HttpStatusCode.OK, """{"routes":[]}""")
            .Respond(HttpStatusCode.Forbidden, GoogleError(403, "API_KEY_HTTP_REFERRER_BLOCKED"));

        Assert.Equal(new GoogleKeyProblem("rejected", "Places API (New)"), await Create(handler).ValidateAsync("AIza-key"));
    }

    [Theory]
    [InlineData(HttpStatusCode.InternalServerError)]
    [InlineData(HttpStatusCode.ServiceUnavailable)]
    public async Task GoogleServerError_IsUnreachable_NotBlamedOnTheKey(HttpStatusCode status)
    {
        var handler = new StubHttpHandler()
            .Respond(HttpStatusCode.OK, Session)
            .Respond(status, "oops", "text/plain");

        Assert.Equal(new GoogleKeyProblem("unreachable", null), await Create(handler).ValidateAsync("AIza-key"));
    }

    private static string QuotaError =>
        GoogleError(429, "RATE_LIMIT_EXCEEDED").Replace("PERMISSION_DENIED", "RESOURCE_EXHAUSTED");

    [Fact]
    public async Task UsedUpQuota_IsReportedAsQuota_AfterCheckingTheOtherApis()
    {
        var handler = new StubHttpHandler()
            .Respond(HttpStatusCode.TooManyRequests, QuotaError)
            .Respond(HttpStatusCode.OK, """{"routes":[]}""")
            .Respond(HttpStatusCode.OK, """{"places":[]}""");

        Assert.Equal(new GoogleKeyProblem("quota", "Map Tiles API"), await Create(handler).ValidateAsync("AIza-key"));
        Assert.Equal(3, handler.Requests.Count);
    }

    [Fact]
    public async Task UsedUpQuota_DoesNotHideARealKeyProblemOnAnotherApi()
    {
        var handler = new StubHttpHandler()
            .Respond(HttpStatusCode.OK, Session)
            .Respond(HttpStatusCode.TooManyRequests, QuotaError)
            .Respond(HttpStatusCode.Forbidden, GoogleError(403, "API_KEY_SERVICE_BLOCKED"));

        Assert.Equal(new GoogleKeyProblem("serviceDisabled", "Places API (New)"), await Create(handler).ValidateAsync("AIza-key"));
    }

    [Fact]
    public async Task NetworkFailure_IsUnreachable()
    {
        Assert.Equal(new GoogleKeyProblem("unreachable", null), await Create(new ThrowingHandler()).ValidateAsync("AIza-key"));
    }
}
