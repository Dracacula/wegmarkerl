using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Wegmarkerl.Businesslogic.Interfaces;
using Wegmarkerl.DataAccess.Interfaces;
using Wegmarkerl.Entities.DTOs;
using Wegmarkerl.Entities.Enums;
using Wegmarkerl.DataAccess.Persistence;

namespace Wegmarkerl.Integration.Tests;

public sealed class FakeRoutingProvider : IRoutingProvider
{
    public string ProviderKey => "osrm";
    public bool ShouldFail { get; set; }
    private int _callCount;
    public int CallCount => Volatile.Read(ref _callCount);
    public Func<RouteRequest, CancellationToken, Task<RouteResult?>>? CustomHandler { get; set; }

    public Task<RouteResult?> CalculateRouteAsync(RouteRequest request, CancellationToken cancellationToken = default)
    {
        Interlocked.Increment(ref _callCount);
        if (CustomHandler is not null)
        {
            return CustomHandler(request, cancellationToken);
        }

        if (ShouldFail)
        {
            throw new HttpRequestException("Simulated upstream routing outage");
        }

        return Task.FromResult<RouteResult?>(new RouteResult(
            DurationMinutes: 14,
            DistanceMeters: 1100,
            RouteGeoJson: """{"type":"LineString","coordinates":[[16.37,48.20],[16.38,48.21]]}"""));
    }
}

public sealed class FakeGeocodingProvider : IGeocodingProvider
{
    public string ProviderKey => "photon";

    public Task<IReadOnlyList<GeocodingResult>> SearchAsync(
        string query,
        string lang,
        string baseUrl,
        string? apiKey,
        CancellationToken cancellationToken = default)
    {
        IReadOnlyList<GeocodingResult> results =
        [
            new GeocodingResult($"{query} - Vienna, Austria", query, 48.2082, 16.3738, "Stephansplatz 1, Vienna")
        ];
        return Task.FromResult(results);
    }
}

public sealed class FakeWeatherProvider(string providerKey, bool requiresApiKey, FakeWeatherState state) : IWeatherProvider
{
    public string ProviderKey => providerKey;
    public bool RequiresApiKey => requiresApiKey;

    public async Task<LocationDayWeather?> GetDayForecastAsync(
        WeatherRequest request,
        CancellationToken cancellationToken = default)
    {
        state.RecordCall(providerKey, request);
        if (state.Delay > TimeSpan.Zero)
        {
            await Task.Delay(state.Delay, cancellationToken);
        }

        if (state.ShouldFail)
        {
            throw new HttpRequestException("Simulated upstream weather outage");
        }

        if (state.ReturnNull)
        {
            return null;
        }

        if (state.CustomFactory is not null)
        {
            return state.CustomFactory(request);
        }

        var hours = Enumerable.Range(0, 24).Select(h => new WeatherHourSlot(
            Hour: h,
            TemperatureC: Math.Round(10.0 + (h <= 15 ? h * 0.7 : (24 - h) * 0.9), 1),
            FeelsLikeC: Math.Round(9.5 + (h <= 15 ? h * 0.65 : (24 - h) * 0.85), 1),
            Condition: h switch
            {
                6 => WeatherCondition.Cloudy,
                9 => WeatherCondition.PartlyCloudy,
                12 => WeatherCondition.Clear,
                14 or 18 => WeatherCondition.Rain,
                21 => WeatherCondition.Drizzle,
                _ => WeatherCondition.PartlyCloudy
            },
            PrecipitationProbability: h is 14 or 18 ? 70 : 15,
            WindSpeedKmh: h is 14 or 18 ? 18.0 : 11.5)).ToList();

        return new LocationDayWeather(
            Condition: WeatherCondition.PartlyCloudy,
            TempMinC: 10.0,
            TempMaxC: 20.5,
            PrecipitationProbability: 70,
            WindSpeedKmh: 18.0,
            Hours: hours);
    }
}

public sealed class FakeWeatherState
{
    private readonly object _lock = new();
    private readonly List<(string Provider, WeatherRequest Request)> _calls = [];

    public bool ShouldFail { get; set; }
    public bool ReturnNull { get; set; }
    public TimeSpan Delay { get; set; } = TimeSpan.Zero;
    public Func<WeatherRequest, LocationDayWeather?>? CustomFactory { get; set; }

    public int CallCount
    {
        get { lock (_lock) { return _calls.Count; } }
    }

    public IReadOnlyList<(string Provider, WeatherRequest Request)> Calls
    {
        get { lock (_lock) { return _calls.ToList(); } }
    }

    public void RecordCall(string provider, WeatherRequest request)
    {
        lock (_lock)
        {
            _calls.Add((provider, request));
        }
    }

    public void Reset()
    {
        lock (_lock)
        {
            _calls.Clear();
            ShouldFail = false;
            ReturnNull = false;
            Delay = TimeSpan.Zero;
            CustomFactory = null;
        }
    }
}

public sealed class FakeGoogleMapTiles : IGoogleMapTiles
{
    public static readonly byte[] TileBytes = [0x89, 0x50, 0x4E, 0x47];
    public int TileCalls { get; private set; }
    public string? LastLang { get; private set; }

    public Task<MapTile?> GetTileAsync(int z, int x, int y, string lang, CancellationToken cancellationToken = default)
    {
        TileCalls++;
        LastLang = lang;
        return Task.FromResult<MapTile?>(new MapTile(TileBytes, "image/png", "private, max-age=3600"));
    }

    public Task<MapViewport?> GetViewportAsync(int zoom, double north, double south, double east, double west, string lang, CancellationToken cancellationToken = default) =>
        Task.FromResult<MapViewport?>(new MapViewport("Map data ©2026 Google", 21, [new MaxZoomRect(21, 90, -90, 180, -180)]));
}

public sealed class FakeGoogleKeyValidator : IGoogleKeyValidator
{
    public GoogleKeyProblem? Problem { get; set; }
    public List<string> CheckedKeys { get; } = [];

    public Task<GoogleKeyProblem?> ValidateAsync(string apiKey, CancellationToken cancellationToken = default)
    {
        CheckedKeys.Add(apiKey);
        return Task.FromResult(Problem);
    }
}

public static class TestSetup
{
    public const string Token = "test-setup-token";
}

public sealed class WegmarkerlWebApplicationFactory : WebApplicationFactory<Program>
{
    private readonly SqliteConnection _connection;
    private readonly string _tempDir;

    public FakeRoutingProvider FakeRouter { get; } = new();
    public FakeGeocodingProvider FakeGeocoder { get; } = new();
    public FakeWeatherState FakeWeather { get; } = new();
    public FakeGoogleMapTiles FakeTiles { get; } = new();
    public FakeGoogleKeyValidator FakeKeyValidator { get; } = new();

    public WegmarkerlWebApplicationFactory()
    {
        _connection = new SqliteConnection("DataSource=:memory:");
        _connection.Open();
        _tempDir = Path.Combine(Path.GetTempPath(), $"wegmarkerl-test-{Guid.NewGuid():N}");
        Directory.CreateDirectory(_tempDir);
    }

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Testing");
        builder.UseSetting("Database:Provider", "Sqlite");
        builder.UseSetting("Wegmarkerl:SetupToken", TestSetup.Token);
        builder.UseSetting("Storage:UploadsPath", Path.Combine(_tempDir, "uploads"));
        builder.UseSetting("Storage:DataProtectionKeysPath", Path.Combine(_tempDir, "keys"));

        builder.ConfigureServices(services =>
        {
            services.RemoveAll<DbContextOptions<WegmarkerlDbContext>>();
            services.AddDbContext<WegmarkerlDbContext>(options =>
                options.UseSqlite(_connection, o => o.UseQuerySplittingBehavior(QuerySplittingBehavior.SplitQuery)));

            services.RemoveAll<IRoutingProvider>();
            services.AddSingleton<IRoutingProvider>(FakeRouter);

            services.RemoveAll<IGeocodingProvider>();
            services.AddSingleton<IGeocodingProvider>(FakeGeocoder);

            services.RemoveAll<IGoogleKeyValidator>();
            services.AddSingleton<IGoogleKeyValidator>(FakeKeyValidator);

            services.RemoveAll<IGoogleMapTiles>();
            services.AddSingleton<IGoogleMapTiles>(FakeTiles);

            services.RemoveAll<IWeatherProvider>();
            services.AddSingleton<IWeatherProvider>(new FakeWeatherProvider("open-meteo", requiresApiKey: false, FakeWeather));
            services.AddSingleton<IWeatherProvider>(new FakeWeatherProvider("openweathermap", requiresApiKey: true, FakeWeather));
            services.AddSingleton<IWeatherProvider>(new FakeWeatherProvider("weatherapi", requiresApiKey: true, FakeWeather));
        });
    }

    public HttpClient CreateCookieClient()
    {
        return CreateClient(new WebApplicationFactoryClientOptions
        {
            AllowAutoRedirect = false,
            HandleCookies = true
        });
    }

    protected override void Dispose(bool disposing)
    {
        base.Dispose(disposing);
        if (disposing)
        {
            _connection.Dispose();
            try
            {
                if (Directory.Exists(_tempDir))
                {
                    Directory.Delete(_tempDir, recursive: true);
                }
            }
            catch
            {
            }
        }
    }
}
