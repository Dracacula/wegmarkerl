using System.Text;
using Wegmarkerl.Businesslogic.Rules;
using Xunit;

namespace Wegmarkerl.Businesslogic.Tests;

public sealed class CountryLookupTests
{
    private readonly CountryLookup _lookup = new();

    [Theory]
    [InlineData(48.2082, 16.3738, "AT")]   // Vienna
    [InlineData(52.5200, 13.4050, "DE")]   // Berlin
    [InlineData(48.8566, 2.3522, "FR")]    // Paris
    [InlineData(59.9139, 10.7522, "NO")]   // Oslo
    [InlineData(42.6629, 21.1655, "XK")]   // Pristina
    [InlineData(-29.3167, 27.4833, "LS")]  // Maseru (enclave inside ZA)
    [InlineData(43.9356, 12.4473, "SM")]   // San Marino (enclave inside IT)
    [InlineData(41.9022, 12.4539, "VA")]   // St Peter's Basilica, Vatican City (enclave inside IT)
    [InlineData(43.7384, 7.4246, "MC")]    // Monte Carlo, Monaco
    [InlineData(47.1410, 9.5209, "LI")]    // Vaduz, Liechtenstein
    [InlineData(42.5063, 1.5218, "AD")]    // Andorra la Vella, Andorra
    [InlineData(1.2897, 103.8501, "SG")]   // Singapore
    [InlineData(35.8989, 14.5146, "MT")]   // Valletta, Malta
    [InlineData(36.1408, -5.3536, "GI")]   // Gibraltar
    [InlineData(-29.1183, 26.2249, "ZA")]  // Bloemfontein (outside LS hole)
    [InlineData(41.9028, 12.4964, "IT")]   // Rome (outside VA hole)
    [InlineData(41.9031, 12.4663, "IT")]   // Castel Sant'Angelo, Rome (just outside VA)
    [InlineData(31.762, -106.485, "US")]   // El Paso, TX (border city)
    [InlineData(31.738, -106.487, "MX")]   // Ciudad Juarez (across Rio Grande from El Paso)
    [InlineData(42.315, -83.036, "CA")]    // Windsor, ON (border city)
    [InlineData(42.331, -83.046, "US")]    // Detroit, MI (across river from Windsor)
    [InlineData(27.5036, -99.5076, "US")]  // Laredo, TX (border city)
    [InlineData(47.5596, 7.5886, "CH")]    // Basel (border city)
    [InlineData(48.5734, 7.7521, "FR")]    // Strasbourg (border city)
    [InlineData(48.5712, 7.8122, "DE")]    // Kehl (across Rhine from Strasbourg)
    [InlineData(47.6779, 9.1732, "DE")]    // Konstanz (border city)
    [InlineData(9.56, 44.06, "SO")]        // Hargeisa (Somaliland -> SO)
    [InlineData(35.336, 33.318, "CY")]     // Kyrenia (Northern Cyprus -> CY)
    [InlineData(35.8894, -5.3213, "ES")]   // Ceuta (Spanish exclave)
    [InlineData(35.2923, -2.9381, "ES")]   // Melilla (Spanish exclave)
    [InlineData(21.3069, -157.8583, "US")] // Honolulu (far territory)
    [InlineData(78.2232, 15.6267, "NO")]   // Longyearbyen / Svalbard (far territory)
    [InlineData(4.9224, -52.3135, "FR")]   // Cayenne / French Guiana (far territory)
    [InlineData(61.2181, -149.9003, "US")] // Anchorage (far territory)
    public void Lookup_KnownPlacesAndEnclaves_ResolveToExpectedCountry(
        double latitude,
        double longitude,
        string expectedCode)
    {
        Assert.Equal(expectedCode, _lookup.Lookup(latitude, longitude));
    }

    [Fact]
    public void Lookup_OnBorderVertexAndEdge_CountsAsInside()
    {
        // Dataset vertex on the western Austrian border: must resolve to a bordering country, not null.
        var borderCode = _lookup.Lookup(47.524, 9.524);
        Assert.NotNull(borderCode);
        Assert.Contains(borderCode, new[] { "AT", "CH", "DE", "LI" });

        // Synthetic square polygon to verify exact edge and vertex inclusion.
        const string json = """
            {
              "countries": [
                {
                  "code": "ZZ",
                  "polygons": [
                    {
                      "rings": [
                        [[10.0, 10.0], [12.0, 10.0], [12.0, 12.0], [10.0, 12.0], [10.0, 10.0]]
                      ]
                    }
                  ]
                }
              ]
            }
            """;
        using var stream = new MemoryStream(Encoding.UTF8.GetBytes(json));
        var synthetic = CountryLookup.FromStream(stream);

        Assert.Equal("ZZ", synthetic.Lookup(10.0, 10.0)); // vertex
        Assert.Equal("ZZ", synthetic.Lookup(10.0, 11.0)); // bottom edge
        Assert.Equal("ZZ", synthetic.Lookup(11.0, 12.0)); // right edge
    }

    [Fact]
    public void Lookup_OverlappingPolygons_PrefersSmallestAreaOverAlphabeticalOrder()
    {
        // "AA" is a large polygon alphabetically before "ZZ"; "ZZ" is a tiny microstate inside "AA"
        // without a cutout hole. Smallest-area selection must always pick "ZZ" inside its perimeter.
        const string json = """
            {
              "countries": [
                {
                  "code": "AA",
                  "polygons": [
                    {
                      "rings": [
                        [[0.0, 0.0], [20.0, 0.0], [20.0, 20.0], [0.0, 20.0], [0.0, 0.0]]
                      ]
                    }
                  ]
                },
                {
                  "code": "ZZ",
                  "polygons": [
                    {
                      "rings": [
                        [[5.0, 5.0], [6.0, 5.0], [6.0, 6.0], [5.0, 6.0], [5.0, 5.0]]
                      ]
                    }
                  ]
                }
              ]
            }
            """;
        using var stream = new MemoryStream(Encoding.UTF8.GetBytes(json));
        var synthetic = CountryLookup.FromStream(stream);

        Assert.Equal("ZZ", synthetic.Lookup(5.5, 5.5)); // inside microstate
        Assert.Equal("ZZ", synthetic.Lookup(5.0, 5.5)); // on microstate boundary
        Assert.Equal("AA", synthetic.Lookup(2.0, 2.0)); // outside microstate, inside large country
    }

    [Fact]
    public void Lookup_CoastalQuayWithin25Km_ResolvesToCountry_And35KmOffshoreReturnsNull()
    {
        // Western Portugal coast near Lisbon (Cabo da Roca ~38.78 N, -9.50 W):
        // ~12 km west into the Atlantic is within 25 km -> PT.
        Assert.Equal("PT", _lookup.Lookup(38.78, -9.64));

        // ~35 km west of Cabo da Roca into open Atlantic -> null.
        Assert.Null(_lookup.Lookup(38.78, -9.95));

        // Mid-Atlantic Ocean -> null.
        Assert.Null(_lookup.Lookup(35.0, -40.0));
    }

    [Fact]
    public void Lookup_HighLatitudeCoastalPointWithin25Km_UsesLatitudeAdjustedMargin()
    {
        // Westernmost point of Svalbard in dataset is (lon 10.682, lat 79.758).
        // At 79.758 N, 0.8 deg west is ~15.8 km (well beyond a naive 0.35 deg lon margin,
        // but safely within the 25 km coastal threshold).
        Assert.Equal("NO", _lookup.Lookup(79.758, 9.882));

        // 2.0 deg west at 79.758 N is ~39.5 km offshore -> null.
        Assert.Null(_lookup.Lookup(79.758, 8.682));
    }

    [Fact]
    public void Lookup_AntimeridianPoints_ResolveExactAndCoastalAcross180()
    {
        // Fiji islands on both sides of the 180th meridian.
        Assert.Equal("FJ", _lookup.Lookup(-16.85, 179.95));
        Assert.Equal("FJ", _lookup.Lookup(-16.85, -179.95));

        // Point at +179.95 is ~5.3 km west across the antimeridian from Fiji's polygon on [-180.0, -179.945].
        Assert.Equal("FJ", _lookup.Lookup(-16.15, 179.95));
    }

    [Theory]
    [InlineData(double.NaN, 16.3738)]
    [InlineData(48.2082, double.NaN)]
    [InlineData(double.PositiveInfinity, 16.3738)]
    [InlineData(double.NegativeInfinity, 16.3738)]
    [InlineData(48.2082, double.PositiveInfinity)]
    [InlineData(48.2082, double.NegativeInfinity)]
    [InlineData(90.001, 0.0)]
    [InlineData(-90.001, 0.0)]
    [InlineData(0.0, 180.001)]
    [InlineData(0.0, -180.001)]
    public void Lookup_InvalidOrOutOfRangeCoordinates_ReturnsNull(double latitude, double longitude)
    {
        Assert.Null(_lookup.Lookup(latitude, longitude));
    }

    [Theory]
    [InlineData("AT", true)]
    [InlineData("XK", true)]
    [InlineData("VA", true)]
    [InlineData("FJ", true)]
    [InlineData("at", false)]
    [InlineData("De", false)]
    [InlineData("XX", false)]
    [InlineData("12", false)]
    [InlineData("A", false)]
    [InlineData("AUT", false)]
    [InlineData("", false)]
    [InlineData(null, false)]
    public void IsKnownCode_ValidatesUppercaseDatasetCodes(string? code, bool expected)
    {
        Assert.Equal(expected, _lookup.IsKnownCode(code));
    }
}
