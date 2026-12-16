using System.Net;
using System.Text;
using System.Text.Json;
using Wegmarkerl.Businesslogic.Routing;
using Wegmarkerl.Businesslogic.Services;
using Wegmarkerl.Entities.DTOs;
using Wegmarkerl.Entities.Enums;
using Xunit;

namespace Wegmarkerl.Businesslogic.Tests;

public sealed class RoutingProvidersTests
{
    private sealed class CaptureHandler(Func<HttpRequestMessage, HttpResponseMessage> responder) : HttpMessageHandler
    {
        public HttpRequestMessage? LastRequest { get; private set; }
        public string? LastBody { get; private set; }

        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            LastRequest = request;
            LastBody = request.Content is not null
                ? await request.Content.ReadAsStringAsync(cancellationToken)
                : null;
            return responder(request);
        }
    }

    private static HttpResponseMessage JsonResponse(string json, HttpStatusCode status = HttpStatusCode.OK) =>
        new(status) { Content = new StringContent(json, Encoding.UTF8, "application/json") };

    [Theory]
    [InlineData(TravelMode.Walk, "routed-foot", "foot")]
    [InlineData(TravelMode.Bike, "routed-bike", "bicycle")]
    [InlineData(TravelMode.Car, "routed-car", "driving")]
    public async Task OsrmProvider_ExpandsProfileTemplateForPerModeServers(TravelMode mode, string expectedSegment, string expectedRouteProfile)
    {
        const string payload = """
            {"routes":[{"duration":600,"distance":1500,"geometry":{"type":"LineString","coordinates":[[16.37,48.20],[16.38,48.21]]}}]}
            """;
        var handler = new CaptureHandler(_ => JsonResponse(payload));
        var provider = new OsrmRoutingProvider(new HttpClient(handler));

        var result = await provider.CalculateRouteAsync(new RouteRequest(
            48.20, 16.37, 48.21, 16.38, mode, "https://routing.openstreetmap.de/routed-{profile}", null));

        Assert.NotNull(result);
        Assert.Equal(10, result!.DurationMinutes);
        Assert.Equal(1500, result.DistanceMeters);
        Assert.Contains("LineString", result.RouteGeoJson);
        Assert.StartsWith(
            $"https://routing.openstreetmap.de/{expectedSegment}/route/v1/{expectedRouteProfile}/",
            handler.LastRequest!.RequestUri!.ToString());
    }

    [Fact]
    public async Task OsrmProvider_WithoutTemplate_KeepsLegacyBaseUrl()
    {
        const string payload = """
            {"routes":[{"duration":300,"distance":1000,"geometry":{"type":"LineString","coordinates":[[16.37,48.20],[16.38,48.21]]}}]}
            """;
        var handler = new CaptureHandler(_ => JsonResponse(payload));
        var provider = new OsrmRoutingProvider(new HttpClient(handler));

        var result = await provider.CalculateRouteAsync(new RouteRequest(
            48.20, 16.37, 48.21, 16.38, TravelMode.Car, "https://router.project-osrm.org/", null));

        Assert.NotNull(result);
        Assert.StartsWith(
            "https://router.project-osrm.org/route/v1/driving/",
            handler.LastRequest!.RequestUri!.ToString());
    }

    [Fact]
    public async Task ValhallaProvider_RequestsOsrmGeoJsonFormat_AndParsesGeometry()
    {
        const string payload = """
            {"routes":[{"duration":1866.3,"distance":2404.2,"geometry":{"type":"LineString","coordinates":[[16.37313,48.20849],[16.38092,48.19152]]}}]}
            """;
        var handler = new CaptureHandler(_ => JsonResponse(payload));
        var provider = new ValhallaRoutingProvider(new HttpClient(handler));

        var result = await provider.CalculateRouteAsync(new RouteRequest(
            48.20849, 16.37313, 48.19152, 16.38092, TravelMode.Walk, "https://valhalla1.openstreetmap.de", null));

        Assert.NotNull(result);
        Assert.Equal(32, result!.DurationMinutes);
        Assert.Equal(2404, result.DistanceMeters);
        Assert.NotNull(result.RouteGeoJson);

        using var geo = JsonDocument.Parse(result.RouteGeoJson!);
        Assert.Equal("LineString", geo.RootElement.GetProperty("type").GetString());
        Assert.Equal(2, geo.RootElement.GetProperty("coordinates").GetArrayLength());

        using var reqDoc = JsonDocument.Parse(handler.LastBody!);
        Assert.Equal("pedestrian", reqDoc.RootElement.GetProperty("costing").GetString());
        Assert.Equal("osrm", reqDoc.RootElement.GetProperty("format").GetString());
        Assert.Equal("geojson", reqDoc.RootElement.GetProperty("shape_format").GetString());
        Assert.Equal("none", reqDoc.RootElement.GetProperty("directions_type").GetString());
    }

    [Fact]
    public async Task ValhallaProvider_NativeTripResponse_DecodesPolyline6IntoGeoJsonLineString()
    {
        // Encodes (lat=48.200000, lon=16.370000) -> (lat=48.210000, lon=16.380000) at precision 1e-6.
        var encodedShape = EncodePolyline6([(48.200000, 16.370000), (48.210000, 16.380000)]);
        var payload = JsonSerializer.Serialize(new
        {
            trip = new
            {
                summary = new { time = 674.4, length = 2.86 },
                legs = new[] { new { shape = encodedShape } }
            }
        });

        var handler = new CaptureHandler(_ => JsonResponse(payload));
        var provider = new ValhallaRoutingProvider(new HttpClient(handler));

        var result = await provider.CalculateRouteAsync(new RouteRequest(
            48.20, 16.37, 48.21, 16.38, TravelMode.Bike, "https://valhalla1.openstreetmap.de", null));

        Assert.NotNull(result);
        Assert.Equal(12, result!.DurationMinutes);
        Assert.Equal(2860, result.DistanceMeters);
        Assert.NotNull(result.RouteGeoJson);

        using var geo = JsonDocument.Parse(result.RouteGeoJson!);
        Assert.Equal("LineString", geo.RootElement.GetProperty("type").GetString());
        var coords = geo.RootElement.GetProperty("coordinates");
        Assert.Equal(2, coords.GetArrayLength());
        Assert.Equal(16.37, coords[0][0].GetDouble(), 5);
        Assert.Equal(48.20, coords[0][1].GetDouble(), 5);
        Assert.Equal(16.38, coords[1][0].GetDouble(), 5);
        Assert.Equal(48.21, coords[1][1].GetDouble(), 5);
    }

    [Fact]
    public void ValhallaDecodePolyline6_MalformedInput_ReturnsNullWithoutThrowing()
    {
        Assert.Null(ValhallaRoutingProvider.DecodePolyline6(string.Empty));
        Assert.Null(ValhallaRoutingProvider.DecodePolyline6("   "));
        Assert.Null(ValhallaRoutingProvider.DecodePolyline6("~~~"));
    }

    [Fact]
    public async Task OpenRouteServiceProvider_BuildsHeiGitAndSelfHostedUrlsWithAuthHeader()
    {
        const string payload = """
            {"features":[{"properties":{"summary":{"duration":760.1,"distance":3669.0}},"geometry":{"type":"LineString","coordinates":[[9.5209,47.1410],[9.5096,47.1662]]}}]}
            """;
        var handler = new CaptureHandler(_ => JsonResponse(payload));
        var provider = new OpenRouteServiceProvider(new HttpClient(handler));

        var result = await provider.CalculateRouteAsync(new RouteRequest(
            47.1410, 9.5209, 47.1662, 9.5096, TravelMode.Bike, "https://api.heigit.org/openrouteservice/", "ors-key-123"));

        Assert.NotNull(result);
        Assert.Equal(13, result!.DurationMinutes);
        Assert.Equal(3669, result.DistanceMeters);
        Assert.Contains("LineString", result.RouteGeoJson);
        Assert.Equal(
            "https://api.heigit.org/openrouteservice/v2/directions/cycling-regular/geojson",
            handler.LastRequest!.RequestUri!.ToString());
        Assert.Equal("ors-key-123", handler.LastRequest.Headers.GetValues("Authorization").Single());

        await provider.CalculateRouteAsync(new RouteRequest(
            47.1410, 9.5209, 47.1662, 9.5096, TravelMode.Walk, "http://ors:8082/ors", null));
        Assert.Equal(
            "http://ors:8082/ors/v2/directions/foot-walking/geojson",
            handler.LastRequest.RequestUri!.ToString());
        Assert.False(handler.LastRequest.Headers.Contains("Authorization"));
    }

    [Fact]
    public void ResolveDepartureTimeUtc_UsesOriginLongitudeOffsetForNonUtcStops()
    {
        var now = new DateTimeOffset(2026, 12, 16, 10, 0, 0, TimeSpan.Zero);

        // Vienna (~16.37°E -> UTC+1): 08:00 local on 2026-12-17 == 07:00Z.
        var vienna = RoutingService.ResolveDepartureTimeUtc(
            TravelMode.Train, new TimeOnly(8, 0), new DateOnly(2026, 12, 17), 16.37, now);
        Assert.Equal(new DateTimeOffset(2026, 12, 17, 7, 0, 0, TimeSpan.Zero), vienna);

        // Tokyo (~139.69°E -> UTC+9): 08:00 local on 2026-12-17 == 2026-12-16 23:00Z.
        var tokyo = RoutingService.ResolveDepartureTimeUtc(
            TravelMode.Transit, new TimeOnly(8, 0), new DateOnly(2026, 12, 17), 139.69, now);
        Assert.Equal(new DateTimeOffset(2026, 12, 16, 23, 0, 0, TimeSpan.Zero), tokyo);

        // Los Angeles (~-118.24°W -> UTC-8): 08:00 local on 2026-12-17 == 2026-12-17 16:00Z.
        var la = RoutingService.ResolveDepartureTimeUtc(
            TravelMode.Transit, new TimeOnly(8, 0), new DateOnly(2026, 12, 17), -118.24, now);
        Assert.Equal(new DateTimeOffset(2026, 12, 17, 16, 0, 0, TimeSpan.Zero), la);

        // Past scheduled day+time returns null so Google Routes does not reject with 400.
        var past = RoutingService.ResolveDepartureTimeUtc(
            TravelMode.Transit, new TimeOnly(8, 0), new DateOnly(2026, 12, 15), 16.37, now);
        Assert.Null(past);

        // Non-transit modes ignore departure time.
        Assert.Null(RoutingService.ResolveDepartureTimeUtc(
            TravelMode.Car, new TimeOnly(14, 30), new DateOnly(2026, 12, 17), 16.37, now));

        // No day date uses local date at origin: at 10:00Z, LA local is 02:00 on Dec 16, so 08:00 local is still today (16:00Z).
        var laSameDay = RoutingService.ResolveDepartureTimeUtc(
            TravelMode.Transit, new TimeOnly(8, 0), null, -118.24, now);
        Assert.Equal(new DateTimeOffset(2026, 12, 16, 16, 0, 0, TimeSpan.Zero), laSameDay);

        // At 10:00Z, Tokyo local is 19:00 on Dec 16, so 08:00 local rolls to Dec 17 08:00 JST == Dec 16 23:00Z.
        var tokyoNextDay = RoutingService.ResolveDepartureTimeUtc(
            TravelMode.Transit, new TimeOnly(8, 0), null, 139.69, now);
        Assert.Equal(new DateTimeOffset(2026, 12, 16, 23, 0, 0, TimeSpan.Zero), tokyoNextDay);
    }

    [Fact]
    public async Task MotisProvider_ParsesPrecision7Legs_FiltersRailForTrain_AndComputesDistanceFallback()
    {
        var walkShape = EncodePolyline([(48.2084900, 16.3731300), (48.2050000, 16.3750000)], precision: 7);
        var railShape = EncodePolyline([(48.2050000, 16.3750000), (48.1915200, 16.3809200)], precision: 7);
        var payload = JsonSerializer.Serialize(new
        {
            itineraries = new[]
            {
                new
                {
                    duration = 1500,
                    legs = new object[]
                    {
                        new { mode = "WALK", distance = 410.0, legGeometry = new { precision = 7, points = walkShape } },
                        new { mode = "HIGHSPEED_RAIL", distance = (double?)null, legGeometry = new { precision = 7, points = railShape } }
                    }
                }
            }
        });

        var handler = new CaptureHandler(_ => JsonResponse(payload));
        var provider = new MotisRoutingProvider(new HttpClient(handler));
        var dep = new DateTimeOffset(2026, 12, 17, 7, 0, 0, TimeSpan.Zero);

        var train = await provider.CalculateRouteAsync(new RouteRequest(
            48.20849, 16.37313, 48.19152, 16.38092, TravelMode.Train, "https://api.transitous.org/", null, dep));

        Assert.NotNull(train);
        Assert.Equal(25, train!.DurationMinutes);
        Assert.True(train.DistanceMeters > 1500);
        Assert.NotNull(train.RouteGeoJson);

        var uri = handler.LastRequest!.RequestUri!.ToString();
        Assert.Contains("/api/v1/plan?", uri);
        Assert.Contains("transitModes=RAIL,SUBWAY,TRAM", uri);
        Assert.Contains("time=2026-12-17T07%3A00%3A00Z", uri);

        using var geo = JsonDocument.Parse(train.RouteGeoJson!);
        var coords = geo.RootElement.GetProperty("coordinates");
        // Shared seam point deduplicated: 2 + 2 - 1 = 3 points.
        Assert.Equal(3, coords.GetArrayLength());
        Assert.Equal(16.37313, coords[0][0].GetDouble(), 5);
        Assert.Equal(48.20849, coords[0][1].GetDouble(), 5);
        Assert.Equal(16.38092, coords[2][0].GetDouble(), 5);
        Assert.Equal(48.19152, coords[2][1].GetDouble(), 5);

        // Transit mode omits the rail-only filter.
        await provider.CalculateRouteAsync(new RouteRequest(
            48.20849, 16.37313, 48.19152, 16.38092, TravelMode.Transit, "https://api.transitous.org", null));
        Assert.DoesNotContain("transitModes=", handler.LastRequest.RequestUri!.ToString());
    }

    [Fact]
    public async Task MotisProvider_RetriesOnceOnHttp429()
    {
        var shape = EncodePolyline([(48.2084900, 16.3731300), (48.1915200, 16.3809200)], precision: 7);
        var okPayload = JsonSerializer.Serialize(new
        {
            itineraries = new[]
            {
                new
                {
                    duration = 900,
                    legs = new[] { new { distance = 2100.0, legGeometry = new { precision = 7, points = shape } } }
                }
            }
        });

        var calls = 0;
        var handler = new CaptureHandler(_ =>
        {
            calls++;
            if (calls == 1)
            {
                var rateLimited = new HttpResponseMessage(HttpStatusCode.TooManyRequests);
                rateLimited.Headers.RetryAfter = new System.Net.Http.Headers.RetryConditionHeaderValue(TimeSpan.Zero);
                return rateLimited;
            }
            return JsonResponse(okPayload);
        });

        var provider = new MotisRoutingProvider(new HttpClient(handler));
        var result = await provider.CalculateRouteAsync(new RouteRequest(
            48.20849, 16.37313, 48.19152, 16.38092, TravelMode.Transit, "https://api.transitous.org", null));

        Assert.Equal(2, calls);
        Assert.NotNull(result);
        Assert.Equal(15, result!.DurationMinutes);
    }

    [Fact]
    public void InferDefaultMode_SelectsWalkCarOrFlightByStraightLineDistance()
    {
        var vienna = new Wegmarkerl.Entities.TripStop { Latitude = 48.2082, Longitude = 16.3738 };
        var nearby = new Wegmarkerl.Entities.TripStop { Latitude = 48.2150, Longitude = 16.3800 };  // ~0.9 km
        var graz = new Wegmarkerl.Entities.TripStop { Latitude = 47.0707, Longitude = 15.4395 };    // ~145 km
        var tokyo = new Wegmarkerl.Entities.TripStop { Latitude = 35.6762, Longitude = 139.6503 };  // ~9100 km
        var noCoords = new Wegmarkerl.Entities.TripStop();

        Assert.Equal(TravelMode.Walk, RoutingService.InferDefaultMode(vienna, nearby));
        Assert.Equal(TravelMode.Car, RoutingService.InferDefaultMode(vienna, graz));
        Assert.Equal(TravelMode.Flight, RoutingService.InferDefaultMode(vienna, tokyo));
        Assert.Equal(TravelMode.Walk, RoutingService.InferDefaultMode(vienna, noCoords));
    }

    [Fact]
    public void BuildRouteCacheKey_DistinguishesDifferentTransitDepartureTimes()
    {
        var morning = new DateTimeOffset(2026, 12, 17, 7, 30, 0, TimeSpan.Zero);
        var evening = new DateTimeOffset(2026, 12, 17, 19, 30, 0, TimeSpan.Zero);

        var k1 = RoutingService.BuildRouteCacheKey(1, "motis", TravelMode.Train, 48.2082, 16.3738, 47.0707, 15.4395, morning);
        var k2 = RoutingService.BuildRouteCacheKey(1, "motis", TravelMode.Train, 48.2082, 16.3738, 47.0707, 15.4395, evening);
        var kNone = RoutingService.BuildRouteCacheKey(1, "motis", TravelMode.Train, 48.2082, 16.3738, 47.0707, 15.4395, null);

        Assert.NotEqual(k1, k2);
        Assert.NotEqual(k1, kNone);
    }

    private static string EncodePolyline6((double Lat, double Lon)[] points) =>
        EncodePolyline(points, precision: 6);

    private static string EncodePolyline((double Lat, double Lon)[] points, int precision)
    {
        var factor = Math.Pow(10, precision);
        var sb = new StringBuilder();
        long prevLat = 0, prevLon = 0;
        foreach (var (lat, lon) in points)
        {
            var curLat = (long)Math.Round(lat * factor);
            var curLon = (long)Math.Round(lon * factor);
            EncodeValue(sb, curLat - prevLat);
            EncodeValue(sb, curLon - prevLon);
            prevLat = curLat;
            prevLon = curLon;
        }
        return sb.ToString();
    }

    private static void EncodeValue(StringBuilder sb, long value)
    {
        var v = value < 0 ? ~(value << 1) : (value << 1);
        while (v >= 0x20)
        {
            sb.Append((char)((0x20 | (v & 0x1F)) + 63));
            v >>= 5;
        }
        sb.Append((char)(v + 63));
    }
}
