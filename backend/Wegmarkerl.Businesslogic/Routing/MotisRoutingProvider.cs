using System.Collections.Concurrent;
using System.Globalization;
using System.Net;
using System.Text.Json;
using Wegmarkerl.Businesslogic.Interfaces;
using Wegmarkerl.Businesslogic.Services;
using Wegmarkerl.Entities.DTOs;
using Wegmarkerl.Entities.Enums;

namespace Wegmarkerl.Businesslogic.Routing;

/// <summary>
/// MOTIS 2 / Transitous public transit routing provider (<c>/api/v1/plan</c>).
/// Supports <see cref="TravelMode.Transit"/> (all transit modes) and <see cref="TravelMode.Train"/>
/// (rail, subway, and tram). Works keyless against <c>https://api.transitous.org</c> or a
/// self-hosted MOTIS 2 instance.
/// </summary>
public sealed class MotisRoutingProvider(HttpClient httpClient) : IRoutingProvider
{
    private static readonly ConcurrentDictionary<string, SemaphoreSlim> HostGates = new(StringComparer.OrdinalIgnoreCase);
    private static readonly TimeSpan DefaultRateLimitBackoff = TimeSpan.FromMilliseconds(750);
    private static readonly TimeSpan MaxRateLimitBackoff = TimeSpan.FromSeconds(2);

    public string ProviderKey => "motis";

    public bool SupportsMode(TravelMode mode) =>
        mode is TravelMode.Transit or TravelMode.Train;

    public async Task<RouteResult?> CalculateRouteAsync(RouteRequest request, CancellationToken cancellationToken = default)
    {
        if (!SupportsMode(request.Mode) || string.IsNullOrWhiteSpace(request.BaseUrl))
        {
            return null;
        }

        var baseUrl = request.BaseUrl.TrimEnd('/');
        var query = string.Format(
            CultureInfo.InvariantCulture,
            "{0}/api/v1/plan?fromPlace={1},{2}&toPlace={3},{4}&numItineraries=1",
            baseUrl,
            request.FromLatitude, request.FromLongitude,
            request.ToLatitude, request.ToLongitude);

        if (request.DepartureTimeUtc.HasValue)
        {
            var iso = request.DepartureTimeUtc.Value.ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ", CultureInfo.InvariantCulture);
            query += $"&time={Uri.EscapeDataString(iso)}";
        }

        if (request.Mode == TravelMode.Train)
        {
            query += "&transitModes=RAIL,SUBWAY,TRAM";
        }

        // Serialize concurrent requests per MOTIS host so multi-worker queue bursts (e.g.
        // Recalculate All) do not trip public fair-use burst limits on api.transitous.org.
        var hostKey = Uri.TryCreate(baseUrl, UriKind.Absolute, out var parsed) && !string.IsNullOrEmpty(parsed.Host)
            ? parsed.Host
            : baseUrl;
        var gate = HostGates.GetOrAdd(hostKey, static _ => new SemaphoreSlim(1, 1));

        await gate.WaitAsync(cancellationToken);
        HttpResponseMessage? response = null;
        try
        {
            response = await httpClient.GetAsync(query, cancellationToken);
            if (response.StatusCode == HttpStatusCode.TooManyRequests)
            {
                var delay = ResolveRetryDelay(response);
                response.Dispose();
                response = null;
                if (delay > TimeSpan.Zero)
                {
                    await Task.Delay(delay, cancellationToken);
                }
                response = await httpClient.GetAsync(query, cancellationToken);
            }
        }
        finally
        {
            gate.Release();
        }

        using (response)
        {
            if (!response.IsSuccessStatusCode)
            {
                return null;
            }

            using var doc = await JsonDocument.ParseAsync(
                await response.Content.ReadAsStreamAsync(cancellationToken), cancellationToken: cancellationToken);
            if (!doc.RootElement.TryGetProperty("itineraries", out var itineraries) ||
                itineraries.ValueKind != JsonValueKind.Array ||
                itineraries.GetArrayLength() == 0)
            {
                return null;
            }

            var itinerary = itineraries[0];
            if (!itinerary.TryGetProperty("duration", out var durEl) || durEl.ValueKind != JsonValueKind.Number)
            {
                return null;
            }

            var durationSec = durEl.GetDouble();
            var coordinates = new List<double[]>();
            double totalDistanceMeters = 0;

            if (itinerary.TryGetProperty("legs", out var legs) && legs.ValueKind == JsonValueKind.Array)
            {
                foreach (var leg in legs.EnumerateArray())
                {
                    List<double[]>? decodedLeg = null;
                    if (leg.TryGetProperty("legGeometry", out var geomEl) &&
                        geomEl.ValueKind == JsonValueKind.Object &&
                        geomEl.TryGetProperty("points", out var pointsEl) &&
                        pointsEl.ValueKind == JsonValueKind.String)
                    {
                        var encoded = pointsEl.GetString();
                        var precision = geomEl.TryGetProperty("precision", out var precEl) && precEl.ValueKind == JsonValueKind.Number
                            ? precEl.GetInt32()
                            : 7;

                        if (!string.IsNullOrEmpty(encoded))
                        {
                            decodedLeg = ValhallaRoutingProvider.DecodePolyline(encoded, precision);
                        }
                    }

                    if (leg.TryGetProperty("distance", out var distEl) && distEl.ValueKind == JsonValueKind.Number)
                    {
                        totalDistanceMeters += Math.Max(0, distEl.GetDouble());
                    }
                    else if (decodedLeg is { Count: >= 2 })
                    {
                        totalDistanceMeters += ComputePolylineMeters(decodedLeg);
                    }

                    if (decodedLeg is null)
                    {
                        continue;
                    }

                    foreach (var coord in decodedLeg)
                    {
                        if (coordinates.Count > 0 &&
                            coordinates[^1][0] == coord[0] &&
                            coordinates[^1][1] == coord[1])
                        {
                            continue;
                        }
                        coordinates.Add(coord);
                    }
                }
            }

            if (totalDistanceMeters <= 0)
            {
                totalDistanceMeters = RoutingService.ComputeHaversineMeters(
                    request.FromLatitude, request.FromLongitude,
                    request.ToLatitude, request.ToLongitude);
            }

            string? geoJson = coordinates.Count >= 2
                ? JsonSerializer.Serialize(new { type = "LineString", coordinates })
                : null;

            return new RouteResult(
                Math.Max(1, (int)Math.Ceiling(durationSec / 60.0)),
                (int)Math.Round(totalDistanceMeters),
                geoJson);
        }
    }

    private static TimeSpan ResolveRetryDelay(HttpResponseMessage response)
    {
        var delta = response.Headers.RetryAfter?.Delta;
        if (delta.HasValue)
        {
            if (delta.Value <= TimeSpan.Zero)
            {
                return TimeSpan.Zero;
            }
            return delta.Value > MaxRateLimitBackoff ? MaxRateLimitBackoff : delta.Value;
        }

        return DefaultRateLimitBackoff;
    }

    private static double ComputePolylineMeters(List<double[]> coords)
    {
        double total = 0;
        for (var i = 1; i < coords.Count; i++)
        {
            total += RoutingService.ComputeHaversineMeters(
                coords[i - 1][1], coords[i - 1][0],
                coords[i][1], coords[i][0]);
        }
        return total;
    }
}
