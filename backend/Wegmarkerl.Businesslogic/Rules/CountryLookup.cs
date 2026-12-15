using System.Reflection;
using System.Text.Json;

namespace Wegmarkerl.Businesslogic.Rules;

/// <summary>
/// Pure offline point-to-country resolver backed by the embedded Natural Earth dataset.
/// Resolves exact point-in-polygon matches (honoring hole rings for enclaves and selecting
/// the smallest-area containing polygon when multiple polygons match) first, then falls
/// back to the nearest coastline segment within <see cref="MaxCoastalDistanceKm"/> kilometers.
/// </summary>
public sealed class CountryLookup
{
    public const string EmbeddedResourceName = "Wegmarkerl.Businesslogic.Data.countries.json";
    public const double MaxCoastalDistanceKm = 25.0;

    private const double EarthRadiusKm = 6371.0088;
    private const double DegToRad = Math.PI / 180.0;
    private const double LatMarginDeg = 0.25; // ~27.8 km, safely covers MaxCoastalDistanceKm
    private const double BoundaryEpsilon = 1e-9;

    private static readonly Lazy<CountryDataset> DefaultDataset =
        new(LoadEmbeddedDataset, LazyThreadSafetyMode.ExecutionAndPublication);

    private readonly CountryDataset _dataset;

    public CountryLookup()
        : this(DefaultDataset.Value)
    {
    }

    private CountryLookup(CountryDataset dataset)
    {
        _dataset = dataset;
    }

    public static CountryLookup FromStream(Stream stream)
    {
        ArgumentNullException.ThrowIfNull(stream);
        return new CountryLookup(LoadDataset(stream));
    }

    public bool IsKnownCode(string? code)
    {
        if (code is null || code.Length != 2)
        {
            return false;
        }

        if (code[0] is < 'A' or > 'Z' || code[1] is < 'A' or > 'Z')
        {
            return false;
        }

        return _dataset.KnownCodes.Contains(code);
    }

    public string? Lookup(double latitude, double longitude)
    {
        if (!double.IsFinite(latitude) || !double.IsFinite(longitude))
        {
            return null;
        }

        if (latitude is < -90.0 or > 90.0 || longitude is < -180.0 or > 180.0)
        {
            return null;
        }

        // 1. Exact point-in-polygon check (outer ring inclusive, hole rings strictly excluded).
        var exact = FindContainingCountry(latitude, longitude);
        if (exact is not null)
        {
            return exact;
        }

        // On the antimeridian, -180 and +180 denote the same meridian.
        if (Math.Abs(longitude) == 180.0)
        {
            exact = FindContainingCountry(latitude, -longitude);
            if (exact is not null)
            {
                return exact;
            }
        }

        // 2. Coastal proximity fallback within 25.0 km using spherical segment distance.
        var cosLat = Math.Cos(Math.Min(89.5, Math.Abs(latitude) + LatMarginDeg) * DegToRad);
        var lonMargin = LatMarginDeg / Math.Max(0.01, cosLat);
        var queryVec = ToUnitVector(latitude, longitude);

        var bestDistKm = double.PositiveInfinity;
        string? bestCode = null;

        foreach (var country in _dataset.Countries)
        {
            if (!BboxContainsWithMargin(country.Bbox, longitude, latitude, lonMargin, LatMarginDeg))
            {
                continue;
            }

            foreach (var polygon in country.Polygons)
            {
                if (!BboxContainsWithMargin(polygon.Bbox, longitude, latitude, lonMargin, LatMarginDeg))
                {
                    continue;
                }

                foreach (var ring in polygon.Rings)
                {
                    var distKm = MinDistanceToRingKm(queryVec, ring);
                    if (distKm < bestDistKm)
                    {
                        bestDistKm = distKm;
                        bestCode = country.Code;
                    }
                }
            }
        }

        return bestDistKm <= MaxCoastalDistanceKm ? bestCode : null;
    }

    private string? FindContainingCountry(double latitude, double longitude)
    {
        string? bestCode = null;
        var bestArea = double.PositiveInfinity;

        foreach (var country in _dataset.Countries)
        {
            if (!BboxContains(country.Bbox, longitude, latitude))
            {
                continue;
            }

            foreach (var polygon in country.Polygons)
            {
                if (!BboxContains(polygon.Bbox, longitude, latitude))
                {
                    continue;
                }

                if (PolygonContainsPoint(polygon.Rings, longitude, latitude) && polygon.Area < bestArea)
                {
                    bestArea = polygon.Area;
                    bestCode = country.Code;
                }
            }
        }

        return bestCode;
    }

    private static bool BboxContains(in BoundingBox bbox, double lon, double lat) =>
        lon >= bbox.MinLon - BoundaryEpsilon &&
        lon <= bbox.MaxLon + BoundaryEpsilon &&
        lat >= bbox.MinLat - BoundaryEpsilon &&
        lat <= bbox.MaxLat + BoundaryEpsilon;

    private static bool BboxContainsWithMargin(
        in BoundingBox bbox,
        double lon,
        double lat,
        double lonMargin,
        double latMargin)
    {
        if (lat < bbox.MinLat - latMargin || lat > bbox.MaxLat + latMargin)
        {
            return false;
        }

        if (lonMargin >= 180.0)
        {
            return true;
        }

        var minLon = bbox.MinLon - lonMargin;
        var maxLon = bbox.MaxLon + lonMargin;

        return (lon >= minLon && lon <= maxLon)
            || (lon + 360.0 >= minLon && lon + 360.0 <= maxLon)
            || (lon - 360.0 >= minLon && lon - 360.0 <= maxLon);
    }

    private static bool PolygonContainsPoint(Ring[] rings, double lon, double lat)
    {
        if (rings.Length == 0 || rings[0].Points.Length < 3)
        {
            return false;
        }

        // Outer ring: boundary points count as inside.
        if (!IsPointInOrOnRing(rings[0].Points, lon, lat))
        {
            return false;
        }

        // Hole rings: points strictly inside a hole belong to the enclave, not the outer country.
        for (var i = 1; i < rings.Length; i++)
        {
            if (IsPointStrictlyInsideRing(rings[i].Points, lon, lat))
            {
                return false;
            }
        }

        return true;
    }

    private static bool IsPointInOrOnRing(Point2D[] points, double lon, double lat) =>
        IsPointOnRingBoundary(points, lon, lat) || RayCastInside(points, lon, lat);

    private static bool IsPointStrictlyInsideRing(Point2D[] points, double lon, double lat) =>
        !IsPointOnRingBoundary(points, lon, lat) && RayCastInside(points, lon, lat);

    private static bool IsPointOnRingBoundary(Point2D[] points, double lon, double lat)
    {
        const double epsSq = BoundaryEpsilon * BoundaryEpsilon;
        var count = points.Length;

        for (var i = 0; i < count; i++)
        {
            var a = points[i];
            var b = points[(i + 1) % count];

            var minX = Math.Min(a.Lon, b.Lon) - BoundaryEpsilon;
            var maxX = Math.Max(a.Lon, b.Lon) + BoundaryEpsilon;
            var minY = Math.Min(a.Lat, b.Lat) - BoundaryEpsilon;
            var maxY = Math.Max(a.Lat, b.Lat) + BoundaryEpsilon;

            if (lon < minX || lon > maxX || lat < minY || lat > maxY)
            {
                continue;
            }

            var dx = b.Lon - a.Lon;
            var dy = b.Lat - a.Lat;
            var lenSq = dx * dx + dy * dy;

            if (lenSq <= epsSq)
            {
                var px = lon - a.Lon;
                var py = lat - a.Lat;
                if (px * px + py * py <= epsSq)
                {
                    return true;
                }

                continue;
            }

            var t = Math.Clamp(((lon - a.Lon) * dx + (lat - a.Lat) * dy) / lenSq, 0.0, 1.0);
            var projX = a.Lon + t * dx;
            var projY = a.Lat + t * dy;
            var distX = lon - projX;
            var distY = lat - projY;

            if (distX * distX + distY * distY <= epsSq)
            {
                return true;
            }
        }

        return false;
    }

    private static bool RayCastInside(Point2D[] points, double lon, double lat)
    {
        var inside = false;
        var count = points.Length;

        for (var i = 0; i < count; i++)
        {
            var a = points[i];
            var b = points[(i + 1) % count];

            if ((a.Lat > lat) != (b.Lat > lat))
            {
                var xIntersect = a.Lon + (lat - a.Lat) * (b.Lon - a.Lon) / (b.Lat - a.Lat);
                if (lon < xIntersect)
                {
                    inside = !inside;
                }
            }
        }

        return inside;
    }

    private static double MinDistanceToRingKm(in Vec3 query, Ring ring)
    {
        var vecs = ring.UnitVectors;
        var count = vecs.Length;
        if (count == 0)
        {
            return double.PositiveInfinity;
        }

        if (count == 1)
        {
            return ChordAngle(query, vecs[0]) * EarthRadiusKm;
        }

        var minRad = double.PositiveInfinity;
        for (var i = 0; i < count; i++)
        {
            var a = vecs[i];
            var b = vecs[(i + 1) % count];
            var rad = PointToGreatCircleArcRadians(query, a, b);
            if (rad < minRad)
            {
                minRad = rad;
            }
        }

        return minRad * EarthRadiusKm;
    }

    /// <summary>
    /// Angular distance on the unit sphere from query point P to the minor great-circle arc AB.
    /// Uses 3D unit vectors so antimeridian (+/-180) and polar coordinates have no singularities.
    /// </summary>
    private static double PointToGreatCircleArcRadians(in Vec3 p, in Vec3 a, in Vec3 b)
    {
        var n = Vec3.Cross(a, b);
        var nLen = n.Length();
        if (nLen < 1e-12)
        {
            return Math.Min(ChordAngle(p, a), ChordAngle(p, b));
        }

        var nHat = n / nLen;
        var signedHeight = Vec3.Dot(p, nHat);
        var proj = p - nHat * signedHeight;
        var projLen = proj.Length();

        if (projLen >= 1e-12)
        {
            var q = proj / projLen;
            // Q lies on the minor arc A -> B iff (A x Q) . nHat >= 0 and (Q x B) . nHat >= 0.
            var startSide = Vec3.Dot(Vec3.Cross(a, q), nHat);
            var endSide = Vec3.Dot(Vec3.Cross(q, b), nHat);

            if (startSide >= 0.0 && endSide >= 0.0)
            {
                return Math.Atan2(Math.Abs(signedHeight), projLen);
            }
        }

        return Math.Min(ChordAngle(p, a), ChordAngle(p, b));
    }

    private static double ChordAngle(in Vec3 a, in Vec3 b)
    {
        var dx = a.X - b.X;
        var dy = a.Y - b.Y;
        var dz = a.Z - b.Z;
        var chord = Math.Sqrt(dx * dx + dy * dy + dz * dz);
        return 2.0 * Math.Asin(Math.Min(1.0, chord * 0.5));
    }

    private static Vec3 ToUnitVector(double latDeg, double lonDeg)
    {
        var lat = latDeg * DegToRad;
        var lon = lonDeg * DegToRad;
        var cosLat = Math.Cos(lat);
        return new Vec3(cosLat * Math.Cos(lon), cosLat * Math.Sin(lon), Math.Sin(lat));
    }

    private static CountryDataset LoadEmbeddedDataset()
    {
        var assembly = typeof(CountryLookup).Assembly;
        using var stream = assembly.GetManifestResourceStream(EmbeddedResourceName)
            ?? throw new InvalidOperationException(
                $"Embedded country dataset '{EmbeddedResourceName}' was not found in '{assembly.GetName().Name}'.");

        return LoadDataset(stream);
    }

    private static CountryDataset LoadDataset(Stream stream)
    {
        using var document = JsonDocument.Parse(stream);
        var countriesElement = document.RootElement.GetProperty("countries");

        var countries = new List<CountryEntry>();
        var knownCodes = new HashSet<string>(StringComparer.Ordinal);

        foreach (var countryEl in countriesElement.EnumerateArray())
        {
            var rawCode = countryEl.GetProperty("code").GetString();
            if (string.IsNullOrWhiteSpace(rawCode))
            {
                continue;
            }

            var code = rawCode.Trim().ToUpperInvariant();
            knownCodes.Add(code);

            var polygons = new List<PolygonEntry>();
            var cMinLon = double.PositiveInfinity;
            var cMinLat = double.PositiveInfinity;
            var cMaxLon = double.NegativeInfinity;
            var cMaxLat = double.NegativeInfinity;

            foreach (var polyEl in countryEl.GetProperty("polygons").EnumerateArray())
            {
                var ringsEl = polyEl.GetProperty("rings");
                var rings = new List<Ring>();
                var pMinLon = double.PositiveInfinity;
                var pMinLat = double.PositiveInfinity;
                var pMaxLon = double.NegativeInfinity;
                var pMaxLat = double.NegativeInfinity;

                foreach (var ringEl in ringsEl.EnumerateArray())
                {
                    var pts = new List<Point2D>();
                    var vecs = new List<Vec3>();

                    foreach (var ptEl in ringEl.EnumerateArray())
                    {
                        var lon = ptEl[0].GetDouble();
                        var lat = ptEl[1].GetDouble();

                        pts.Add(new Point2D(lon, lat));
                        vecs.Add(ToUnitVector(lat, lon));

                        if (lon < pMinLon) pMinLon = lon;
                        if (lon > pMaxLon) pMaxLon = lon;
                        if (lat < pMinLat) pMinLat = lat;
                        if (lat > pMaxLat) pMaxLat = lat;
                    }

                    if (pts.Count > 0)
                    {
                        rings.Add(new Ring(pts.ToArray(), vecs.ToArray()));
                    }
                }

                if (rings.Count > 0)
                {
                    var polyBbox = new BoundingBox(pMinLon, pMinLat, pMaxLon, pMaxLat);
                    var ringArray = rings.ToArray();
                    var area = ComputePolygonArea(ringArray, polyBbox);
                    polygons.Add(new PolygonEntry(polyBbox, ringArray, area));

                    if (pMinLon < cMinLon) cMinLon = pMinLon;
                    if (pMaxLon > cMaxLon) cMaxLon = pMaxLon;
                    if (pMinLat < cMinLat) cMinLat = pMinLat;
                    if (pMaxLat > cMaxLat) cMaxLat = pMaxLat;
                }
            }

            if (polygons.Count > 0)
            {
                var countryBbox = new BoundingBox(cMinLon, cMinLat, cMaxLon, cMaxLat);
                countries.Add(new CountryEntry(code, countryBbox, polygons.ToArray()));
            }
        }

        countries.Sort((a, b) => string.CompareOrdinal(a.Code, b.Code));
        return new CountryDataset(countries.ToArray(), knownCodes);
    }

    private static double ComputePolygonArea(Ring[] rings, in BoundingBox bbox)
    {
        if (rings.Length == 0)
        {
            return 0.0;
        }

        var midLat = 0.5 * (bbox.MinLat + bbox.MaxLat);
        var cosLat = Math.Max(0.05, Math.Cos(midLat * DegToRad));
        var area = ComputeRingArea(rings[0].Points) * cosLat;
        for (var i = 1; i < rings.Length; i++)
        {
            area -= ComputeRingArea(rings[i].Points) * cosLat;
        }

        return Math.Max(0.0, area);
    }

    private static double ComputeRingArea(Point2D[] points)
    {
        var count = points.Length;
        if (count < 3)
        {
            return 0.0;
        }

        var sum = 0.0;
        for (var i = 0; i < count; i++)
        {
            var a = points[i];
            var b = points[(i + 1) % count];
            sum += a.Lon * b.Lat - b.Lon * a.Lat;
        }

        return Math.Abs(sum) * 0.5;
    }

    private sealed record CountryDataset(CountryEntry[] Countries, HashSet<string> KnownCodes);

    private sealed record CountryEntry(string Code, BoundingBox Bbox, PolygonEntry[] Polygons);

    private sealed record PolygonEntry(BoundingBox Bbox, Ring[] Rings, double Area);

    private sealed record Ring(Point2D[] Points, Vec3[] UnitVectors);

    private readonly record struct BoundingBox(double MinLon, double MinLat, double MaxLon, double MaxLat);

    private readonly record struct Point2D(double Lon, double Lat);

    private readonly record struct Vec3(double X, double Y, double Z)
    {
        public double Length() => Math.Sqrt(X * X + Y * Y + Z * Z);

        public static double Dot(in Vec3 a, in Vec3 b) => a.X * b.X + a.Y * b.Y + a.Z * b.Z;

        public static Vec3 Cross(in Vec3 a, in Vec3 b) => new(
            a.Y * b.Z - a.Z * b.Y,
            a.Z * b.X - a.X * b.Z,
            a.X * b.Y - a.Y * b.X);

        public static Vec3 operator -(in Vec3 a, in Vec3 b) => new(a.X - b.X, a.Y - b.Y, a.Z - b.Z);

        public static Vec3 operator *(in Vec3 v, double scalar) => new(v.X * scalar, v.Y * scalar, v.Z * scalar);

        public static Vec3 operator /(in Vec3 v, double scalar) => new(v.X / scalar, v.Y / scalar, v.Z / scalar);
    }
}
