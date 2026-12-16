using System.Net;
using System.Text;
using System.Text.Json;
using Wegmarkerl.Businesslogic.Google;
using Wegmarkerl.Businesslogic.Helpers;
using Wegmarkerl.Businesslogic.Interfaces;
using Wegmarkerl.Businesslogic.Services;
using Wegmarkerl.DataAccess.Interfaces;
using Wegmarkerl.Entities;
using Wegmarkerl.Entities.DTOs;
using Wegmarkerl.Entities.Enums;
using Wegmarkerl.Entities.Helpers;
using Xunit;

namespace Wegmarkerl.Integration.Tests;

/// <summary>Records every request and answers with queued responses (last one repeats).</summary>
public sealed class StubHttpHandler : HttpMessageHandler
{
    private readonly Queue<Func<HttpResponseMessage>> _responses = new();
    private Func<HttpResponseMessage>? _last;

    public List<(HttpRequestMessage Request, string? Body)> Requests { get; } = [];

    public StubHttpHandler Respond(HttpStatusCode status, string body = "{}", string contentType = "application/json")
    {
        _responses.Enqueue(() => new HttpResponseMessage(status)
        {
            Content = new StringContent(body, Encoding.UTF8, contentType)
        });
        return this;
    }

    public StubHttpHandler RespondBytes(HttpStatusCode status, byte[] body, string contentType)
    {
        _responses.Enqueue(() =>
        {
            var content = new ByteArrayContent(body);
            content.Headers.ContentType = new System.Net.Http.Headers.MediaTypeHeaderValue(contentType);
            return new HttpResponseMessage(status) { Content = content };
        });
        return this;
    }

    protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
    {
        var body = request.Content is null ? null : await request.Content.ReadAsStringAsync(cancellationToken);
        Requests.Add((request, body));
        if (_responses.Count > 0)
        {
            _last = _responses.Dequeue();
        }
        return (_last ?? (() => new HttpResponseMessage(HttpStatusCode.InternalServerError)))();
    }
}

public sealed class GoogleProviderTests
{
    private const string RouteResponse = """
        {"routes":[{"distanceMeters":1234,"duration":"605s",
          "polyline":{"geoJsonLinestring":{"type":"LineString","coordinates":[[16.37,48.2],[16.38,48.21]]}}}]}
        """;

    private static RouteRequest Req(TravelMode mode, string? key = "AIza-key") =>
        new(48.2, 16.37, 48.21, 16.38, mode, "https://router.project-osrm.org", key);

    [Fact]
    public async Task Routes_Car_SendsDriveRequestWithKeyFieldMaskAndParsesResult()
    {
        var handler = new StubHttpHandler().Respond(HttpStatusCode.OK, RouteResponse);
        var provider = new GoogleRoutesProvider(new HttpClient(handler));

        var result = await provider.CalculateRouteAsync(Req(TravelMode.Car));

        Assert.NotNull(result);
        Assert.Equal(11, result!.DurationMinutes);
        Assert.Equal(1234, result.DistanceMeters);
        using (var geo = JsonDocument.Parse(result.RouteGeoJson!))
        {
            Assert.Equal("LineString", geo.RootElement.GetProperty("type").GetString());
            Assert.Equal(2, geo.RootElement.GetProperty("coordinates").GetArrayLength());
        }

        var (request, body) = Assert.Single(handler.Requests);
        Assert.Equal(HttpMethod.Post, request.Method);
        // Base URL from OSM routing settings must be ignored
        Assert.Equal("https://routes.googleapis.com/directions/v2:computeRoutes", request.RequestUri!.ToString());
        Assert.Equal("AIza-key", request.Headers.GetValues("X-Goog-Api-Key").Single());
        Assert.Equal(
            "routes.duration,routes.distanceMeters,routes.polyline.geoJsonLinestring",
            request.Headers.GetValues("X-Goog-FieldMask").Single());

        using var doc = JsonDocument.Parse(body!);
        var root = doc.RootElement;
        Assert.Equal("DRIVE", root.GetProperty("travelMode").GetString());
        Assert.Equal("TRAFFIC_UNAWARE", root.GetProperty("routingPreference").GetString());
        Assert.Equal("GEO_JSON_LINESTRING", root.GetProperty("polylineEncoding").GetString());
        var origin = root.GetProperty("origin").GetProperty("location").GetProperty("latLng");
        Assert.Equal(48.2, origin.GetProperty("latitude").GetDouble());
        Assert.Equal(16.37, origin.GetProperty("longitude").GetDouble());
        var dest = root.GetProperty("destination").GetProperty("location").GetProperty("latLng");
        Assert.Equal(48.21, dest.GetProperty("latitude").GetDouble());
        Assert.Equal(16.38, dest.GetProperty("longitude").GetDouble());
    }

    [Theory]
    [InlineData(TravelMode.Walk, "WALK")]
    [InlineData(TravelMode.Bike, "BICYCLE")]
    [InlineData(TravelMode.Transit, "TRANSIT")]
    [InlineData(TravelMode.Train, "TRANSIT")]
    public async Task Routes_NonDriveModes_MapTravelModeWithoutRoutingPreference(TravelMode mode, string expected)
    {
        var handler = new StubHttpHandler().Respond(HttpStatusCode.OK, RouteResponse);
        var provider = new GoogleRoutesProvider(new HttpClient(handler));

        await provider.CalculateRouteAsync(Req(mode));

        using var doc = JsonDocument.Parse(handler.Requests.Single().Body!);
        Assert.Equal(expected, doc.RootElement.GetProperty("travelMode").GetString());
        Assert.False(doc.RootElement.TryGetProperty("routingPreference", out _));
    }

    [Fact]
    public async Task Routes_Train_IsRestrictedToRail()
    {
        var handler = new StubHttpHandler().Respond(HttpStatusCode.OK, RouteResponse);
        await new GoogleRoutesProvider(new HttpClient(handler)).CalculateRouteAsync(Req(TravelMode.Train));

        using var doc = JsonDocument.Parse(handler.Requests.Single().Body!);
        var modes = doc.RootElement.GetProperty("transitPreferences").GetProperty("allowedTravelModes");
        Assert.Equal(["RAIL"], modes.EnumerateArray().Select(m => m.GetString()!).ToArray());
    }

    [Fact]
    public async Task Routes_Transit_HasNoTransitPreferences()
    {
        var handler = new StubHttpHandler().Respond(HttpStatusCode.OK, RouteResponse);
        await new GoogleRoutesProvider(new HttpClient(handler)).CalculateRouteAsync(Req(TravelMode.Transit));

        using var doc = JsonDocument.Parse(handler.Requests.Single().Body!);
        Assert.False(doc.RootElement.TryGetProperty("transitPreferences", out _));
        Assert.False(doc.RootElement.TryGetProperty("departureTime", out _));
    }

    [Fact]
    public async Task Routes_TransitWithFutureDepartureTime_IncludesDepartureTime_AndOmitsPast()
    {
        var future = DateTimeOffset.UtcNow.AddDays(2);
        var handler = new StubHttpHandler().Respond(HttpStatusCode.OK, RouteResponse);
        var provider = new GoogleRoutesProvider(new HttpClient(handler));

        await provider.CalculateRouteAsync(Req(TravelMode.Transit) with { DepartureTimeUtc = future });
        using (var doc = JsonDocument.Parse(handler.Requests[0].Body!))
        {
            Assert.Equal(future.ToUniversalTime().ToString("O"), doc.RootElement.GetProperty("departureTime").GetString());
        }

        await provider.CalculateRouteAsync(Req(TravelMode.Transit) with { DepartureTimeUtc = DateTimeOffset.UtcNow.AddHours(-2) });
        using (var doc = JsonDocument.Parse(handler.Requests[1].Body!))
        {
            Assert.False(doc.RootElement.TryGetProperty("departureTime", out _));
        }
    }

    [Theory]
    [InlineData(TravelMode.Walk, true)]
    [InlineData(TravelMode.Bike, true)]
    [InlineData(TravelMode.Car, true)]
    [InlineData(TravelMode.Transit, true)]
    [InlineData(TravelMode.Train, true)]
    [InlineData(TravelMode.Flight, false)]
    [InlineData(TravelMode.Custom, false)]
    public void Routes_SupportsRoadAndTransitModesOnly(TravelMode mode, bool expected)
    {
        IRoutingProvider provider = new GoogleRoutesProvider(new HttpClient(new StubHttpHandler()));
        Assert.Equal(expected, provider.SupportsMode(mode));
    }

    [Fact]
    public void DefaultRoutingProviders_DoNotSupportTransit()
    {
        IRoutingProvider fake = new FakeRoutingProvider();
        Assert.True(fake.SupportsMode(TravelMode.Car));
        Assert.False(fake.SupportsMode(TravelMode.Transit));
        Assert.False(fake.SupportsMode(TravelMode.Train));
    }

    [Theory]
    [InlineData(HttpStatusCode.OK, "{}")]
    [InlineData(HttpStatusCode.OK, """{"routes":[]}""")]
    [InlineData(HttpStatusCode.Forbidden, """{"error":{"code":403}}""")]
    public async Task Routes_NoRouteOrUpstreamError_ReturnsNull(HttpStatusCode status, string body)
    {
        var handler = new StubHttpHandler().Respond(status, body);
        var provider = new GoogleRoutesProvider(new HttpClient(handler));

        Assert.Null(await provider.CalculateRouteAsync(Req(TravelMode.Transit)));
    }

    [Fact]
    public async Task Routes_MissingKey_ReturnsNullWithoutCallingGoogle()
    {
        var handler = new StubHttpHandler().Respond(HttpStatusCode.OK, RouteResponse);
        var provider = new GoogleRoutesProvider(new HttpClient(handler));

        Assert.Null(await provider.CalculateRouteAsync(Req(TravelMode.Car, key: null)));
        Assert.Empty(handler.Requests);
    }

    [Fact]
    public async Task Places_SendsTextSearchAndParsesPlaces()
    {
        const string response = """
            {"places":[
              {"displayName":{"text":"Stephansdom","languageCode":"de"},
               "formattedAddress":"Stephansplatz 3, 1010 Wien, Österreich",
               "location":{"latitude":48.2084,"longitude":16.3731}},
              {"displayName":{"text":"No location"}}
            ]}
            """;
        var handler = new StubHttpHandler().Respond(HttpStatusCode.OK, response);
        var provider = new GooglePlacesGeocodingProvider(new HttpClient(handler));

        var results = await provider.SearchAsync("Stephansdom", "de", "https://photon.komoot.io", "AIza-key");

        var r = Assert.Single(results);
        Assert.Equal("Stephansdom", r.Name);
        Assert.Equal("Stephansplatz 3, 1010 Wien, Österreich", r.Address);
        Assert.Equal("Stephansdom - Stephansplatz 3, 1010 Wien, Österreich", r.DisplayName);
        Assert.Equal(48.2084, r.Latitude);
        Assert.Equal(16.3731, r.Longitude);

        var (request, body) = Assert.Single(handler.Requests);
        Assert.Equal("https://places.googleapis.com/v1/places:searchText", request.RequestUri!.ToString());
        Assert.Equal("AIza-key", request.Headers.GetValues("X-Goog-Api-Key").Single());
        Assert.Equal(
            "places.displayName,places.formattedAddress,places.location",
            request.Headers.GetValues("X-Goog-FieldMask").Single());
        using var doc = JsonDocument.Parse(body!);
        Assert.Equal("Stephansdom", doc.RootElement.GetProperty("textQuery").GetString());
        Assert.Equal("de", doc.RootElement.GetProperty("languageCode").GetString());
        Assert.Equal(8, doc.RootElement.GetProperty("pageSize").GetInt32());
    }

    [Fact]
    public async Task Places_MissingKey_ReturnsEmptyWithoutCallingGoogle()
    {
        var handler = new StubHttpHandler().Respond(HttpStatusCode.OK, "{}");
        var provider = new GooglePlacesGeocodingProvider(new HttpClient(handler));

        Assert.Empty(await provider.SearchAsync("Wien", "en", "", null));
        Assert.Empty(handler.Requests);
    }

    [Theory]
    [InlineData(HttpStatusCode.OK, "{}")]
    [InlineData(HttpStatusCode.BadRequest, """{"error":{"code":400}}""")]
    public async Task Places_NoResultsOrError_ReturnsEmpty(HttpStatusCode status, string body)
    {
        var handler = new StubHttpHandler().Respond(status, body);
        var provider = new GooglePlacesGeocodingProvider(new HttpClient(handler));

        Assert.Empty(await provider.SearchAsync("Wien", "en", "", "AIza-key"));
    }
}

public sealed class RoutingServiceGoogleTests
{
    private sealed class StaticSettingsStore(RuntimeSettings settings) : ISettingsStore
    {
        public long Version => 1;
        public Task<RuntimeSettings> GetAsync(CancellationToken cancellationToken = default) => Task.FromResult(settings);
        public Task<RuntimeSettings> UpdateAsync(UpdateAdminSettingsRequest request, Guid updatedByUserId, CancellationToken cancellationToken = default) =>
            throw new NotSupportedException();
        public Task EnsureDefaultsAsync(CancellationToken cancellationToken = default) => Task.CompletedTask;
    }

    private sealed class RecordingProvider(string key, RouteResult? result, bool transit) : IRoutingProvider
    {
        public string ProviderKey => key;
        public List<RouteRequest> Calls { get; } = [];
        public bool SupportsMode(TravelMode mode) =>
            transit ? mode is not (TravelMode.Flight or TravelMode.Custom) : mode is TravelMode.Walk or TravelMode.Bike or TravelMode.Car;
        public Task<RouteResult?> CalculateRouteAsync(RouteRequest request, CancellationToken cancellationToken = default)
        {
            Calls.Add(request);
            return Task.FromResult(result);
        }
    }

    private sealed class SingleResolver(IRoutingProvider provider) : IRoutingProviderResolver
    {
        public IRoutingProvider Resolve(string providerKey) => provider;
    }

    private static (TravelLeg Leg, TripStop From, TripStop To) Leg(TravelMode mode) => (
        new TravelLeg { Mode = mode, DurationMinutes = 42, DistanceMeters = 4200, RouteGeoJson = "old" },
        new TripStop { Latitude = 48.2, Longitude = 16.37 },
        new TripStop { Latitude = 48.3, Longitude = 16.5 });

    private static RoutingService Service(RuntimeSettings settings, IRoutingProvider provider) =>
        new(null!, null!, new StaticSettingsStore(settings), new SingleResolver(provider));

    [Fact]
    public async Task GoogleProvider_GetsGoogleKeyAndRoutesTransit()
    {
        var provider = new RecordingProvider("google", new RouteResult(55, 9000, """{"type":"LineString","coordinates":[]}"""), transit: true);
        var settings = new RuntimeSettings
        {
            RoutingProvider = "google",
            RoutingApiKey = "ors-key",
            GoogleApiKey = "AIza-key"
        };
        var (leg, from, to) = Leg(TravelMode.Transit);

        await Service(settings, provider).PopulateRouteAsync(leg, from, to);

        var call = Assert.Single(provider.Calls);
        Assert.Equal("AIza-key", call.ApiKey);
        Assert.Equal(55, leg.DurationMinutes);
        Assert.Equal(9000, leg.DistanceMeters);
    }

    [Fact]
    public async Task GoogleRoute_IsSavedAsFeatureTaggedWithGoogle()
    {
        var provider = new RecordingProvider("google", new RouteResult(55, 9000, """{"type":"LineString","coordinates":[[16.37,48.2],[16.5,48.3]]}"""), transit: true);
        var settings = new RuntimeSettings { RoutingProvider = "google", GoogleApiKey = "AIza-key" };
        var (leg, from, to) = Leg(TravelMode.Car);

        await Service(settings, provider).PopulateRouteAsync(leg, from, to);

        using var doc = JsonDocument.Parse(leg.RouteGeoJson!);
        Assert.Equal("Feature", doc.RootElement.GetProperty("type").GetString());
        Assert.Equal("google", doc.RootElement.GetProperty("properties").GetProperty("provider").GetString());
        var geometry = doc.RootElement.GetProperty("geometry");
        Assert.Equal("LineString", geometry.GetProperty("type").GetString());
        Assert.Equal(2, geometry.GetProperty("coordinates").GetArrayLength());
        Assert.True(RouteGeometry.IsFromProvider(leg.RouteGeoJson, "google"));
    }

    [Fact]
    public async Task OsmRouter_RoutesGoogleCarLegAgain_WithoutTag()
    {
        var provider = new RecordingProvider("osrm", new RouteResult(12, 1200, """{"type":"LineString","coordinates":[]}"""), transit: false);
        var settings = new RuntimeSettings { RoutingProvider = "osrm" };
        var (leg, from, to) = Leg(TravelMode.Car);
        leg.RouteGeoJson = RouteGeometry.TagProvider("""{"type":"LineString","coordinates":[]}""", "google");

        await Service(settings, provider).PopulateRouteAsync(leg, from, to);

        Assert.Equal(12, leg.DurationMinutes);
        Assert.False(RouteGeometry.IsFromProvider(leg.RouteGeoJson, "google"));
    }

    [Fact]
    public async Task OsmRouter_DropsGoogleLineOfTrainLeg_ButKeepsTimeAndDistance()
    {
        var provider = new RecordingProvider("osrm", new RouteResult(12, 1200, null), transit: false);
        var settings = new RuntimeSettings { RoutingProvider = "osrm" };
        var (leg, from, to) = Leg(TravelMode.Train);
        leg.RouteGeoJson = RouteGeometry.TagProvider("""{"type":"LineString","coordinates":[]}""", "google");

        await Service(settings, provider).PopulateRouteAsync(leg, from, to);

        Assert.Empty(provider.Calls);
        Assert.Null(leg.RouteGeoJson);
        Assert.Equal(42, leg.DurationMinutes);
        Assert.Equal(4200, leg.DistanceMeters);
    }

    [Theory]
    [InlineData(null, false)]
    [InlineData("old", false)]
    [InlineData("""{"type":"LineString","coordinates":[]}""", false)]
    [InlineData("""{"type":"Feature","properties":{"provider":"osrm"},"geometry":null}""", false)]
    [InlineData("""{"type":"Feature","properties":{"provider":"google"},"geometry":{"type":"LineString","coordinates":[]}}""", true)]
    public void IsFromProvider_OnlyMatchesTaggedFeatures(string? geoJson, bool expected) =>
        Assert.Equal(expected, RouteGeometry.IsFromProvider(geoJson, "google"));

    [Fact]
    public async Task TransitWithoutRoute_KeepsExistingValuesInsteadOfWalkingSpeedFallback()
    {
        var provider = new RecordingProvider("google", null, transit: true);
        var settings = new RuntimeSettings { RoutingProvider = "google", GoogleApiKey = "AIza-key" };
        var (leg, from, to) = Leg(TravelMode.Train);

        await Service(settings, provider).PopulateRouteAsync(leg, from, to);

        Assert.Single(provider.Calls);
        Assert.Equal(42, leg.DurationMinutes);
        Assert.Equal(4200, leg.DistanceMeters);
        Assert.Equal("old", leg.RouteGeoJson);
    }

    [Fact]
    public async Task NonGoogleProvider_SkipsTransitAndUsesRoutingKey()
    {
        var provider = new RecordingProvider("openrouteservice", new RouteResult(10, 1000, null), transit: false);
        var settings = new RuntimeSettings { RoutingProvider = "openrouteservice", RoutingApiKey = "ors-key", GoogleApiKey = "AIza-key" };

        var (transitLeg, f1, t1) = Leg(TravelMode.Transit);
        await Service(settings, provider).PopulateRouteAsync(transitLeg, f1, t1);
        Assert.Empty(provider.Calls);
        Assert.Equal(42, transitLeg.DurationMinutes);

        var (carLeg, f2, t2) = Leg(TravelMode.Car);
        await Service(settings, provider).PopulateRouteAsync(carLeg, f2, t2);
        Assert.Equal("ors-key", Assert.Single(provider.Calls).ApiKey);
    }
}
