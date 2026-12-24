using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Wegmarkerl.Businesslogic.Auth;
using Wegmarkerl.Businesslogic.Geocoding;
using Wegmarkerl.Businesslogic.Google;
using Wegmarkerl.Businesslogic.Interfaces;
using Wegmarkerl.Businesslogic.Routing;
using Wegmarkerl.Businesslogic.Rules;
using Wegmarkerl.Businesslogic.Security;
using Wegmarkerl.Businesslogic.Services;
using Wegmarkerl.Businesslogic.Storage;
using Wegmarkerl.Businesslogic.Weather;

namespace Wegmarkerl.Businesslogic;

public static class DependencyInjection
{
    public static IServiceCollection AddWegmarkerlBusinesslogic(
        this IServiceCollection services,
        IConfiguration configuration)
    {
        var uploadsRoot = configuration["Storage:UploadsPath"] ?? Path.Combine(AppContext.BaseDirectory, "data", "uploads");
        services.AddSingleton(new LocalFileStorageOptions { RootPath = uploadsRoot });
        services.AddSingleton<IFileStorage, LocalFileStorage>();
        services.AddSingleton<PhotoRenditions>();

        var tilesRoot = configuration["Storage:TilesPath"] ?? Path.Combine(AppContext.BaseDirectory, "data", "tiles");
        services.AddSingleton(new SelfHostedTilesOptions { RootPath = tilesRoot });

        services.TryAddSingleton(TimeProvider.System);
        services.AddSingleton<CountryLookup>();
        services.AddSingleton<IPasswordHasher, Pbkdf2PasswordHasher>();
        services.AddSingleton<ITokenGenerator, CryptoTokenGenerator>();
        services.AddMemoryCache(options => options.SizeLimit = 10_000);
        services.AddSingleton<WeatherRequestCoalescer>();

        var configuredUserAgent = configuration["Wegmarkerl:UserAgent"]?.Trim();
        var userAgent = string.IsNullOrWhiteSpace(configuredUserAgent)
            ? DefaultUserAgent
            : configuredUserAgent;

        void ConfigureOutboundClient(HttpClient client) => ConfigureClient(client, TimeSpan.FromSeconds(12), userAgent);

        // OSM-family services (Nominatim, OSRM) require an identifying User-Agent.
        services.AddHttpClient<OsrmRoutingProvider>(ConfigureOutboundClient);
        services.AddHttpClient<OpenRouteServiceProvider>(ConfigureOutboundClient);
        services.AddHttpClient<ValhallaRoutingProvider>(ConfigureOutboundClient);
        services.AddHttpClient<MotisRoutingProvider>(ConfigureOutboundClient);
        services.AddTransient<IRoutingProvider>(sp => sp.GetRequiredService<OsrmRoutingProvider>());
        services.AddTransient<IRoutingProvider>(sp => sp.GetRequiredService<OpenRouteServiceProvider>());
        services.AddTransient<IRoutingProvider>(sp => sp.GetRequiredService<ValhallaRoutingProvider>());
        services.AddTransient<IRoutingProvider>(sp => sp.GetRequiredService<MotisRoutingProvider>());
        services.AddHttpClient(GoogleMapTilesService.HttpClientName, ConfigureOutboundClient);
        services.AddSingleton<IGoogleMapTiles, GoogleMapTilesService>();
        services.AddTransient<IGoogleKeyValidator, GoogleKeyValidator>();
        services.AddHttpClient<GoogleRoutesProvider>(ConfigureOutboundClient);
        services.AddTransient<IRoutingProvider>(sp => sp.GetRequiredService<GoogleRoutesProvider>());
        services.AddTransient<IRoutingProviderResolver, RoutingProviderResolver>();
        services.TryAddSingleton(new RoutingCallBudgetOptions());
        services.AddSingleton<RoutingCallBudget>();

        services.AddHttpClient<PhotonGeocodingProvider>(ConfigureOutboundClient);
        services.AddHttpClient<NominatimGeocodingProvider>(ConfigureOutboundClient);
        services.AddTransient<IGeocodingProvider>(sp => sp.GetRequiredService<PhotonGeocodingProvider>());
        services.AddTransient<IGeocodingProvider>(sp => sp.GetRequiredService<NominatimGeocodingProvider>());
        services.AddHttpClient<GooglePlacesGeocodingProvider>(ConfigureOutboundClient);
        services.AddTransient<IGeocodingProvider>(sp => sp.GetRequiredService<GooglePlacesGeocodingProvider>());
        services.AddTransient<IGeocodingProviderResolver, GeocodingProviderResolver>();

        services.AddHttpClient<OpenMeteoWeatherProvider>(ConfigureOutboundClient);
        services.AddHttpClient<OpenWeatherMapProvider>(ConfigureOutboundClient);
        services.AddHttpClient<WeatherApiProvider>(ConfigureOutboundClient);
        services.AddTransient<IWeatherProvider>(sp => sp.GetRequiredService<OpenMeteoWeatherProvider>());
        services.AddTransient<IWeatherProvider>(sp => sp.GetRequiredService<OpenWeatherMapProvider>());
        services.AddTransient<IWeatherProvider>(sp => sp.GetRequiredService<WeatherApiProvider>());
        services.AddTransient<IWeatherProviderResolver, WeatherProviderResolver>();

        services.AddHttpClient<IOidcClient, RuntimeOidcClient>(client =>
            ConfigureClient(client, TimeSpan.FromSeconds(15), userAgent));

        services.AddScoped<ITripAuthorizationService, TripAuthorizationService>();
        services.AddSingleton(new SetupTokenProvider(configuration["Wegmarkerl:SetupToken"]));
        services.TryAddSingleton(new LoginThrottleOptions());
        services.AddSingleton<LoginThrottle>();
        services.AddScoped<AuthService>();
        services.AddScoped<SettingsService>();
        services.AddScoped<RoutingService>();
        services.AddSingleton<RouteCalculationQueue>();
        services.AddSingleton<IRouteCalculationQueue>(sp => sp.GetRequiredService<RouteCalculationQueue>());
        services.AddHostedService(sp => sp.GetRequiredService<RouteCalculationQueue>());
        services.AddScoped<TripService>();
        services.AddScoped<StopReorderService>();
        services.AddScoped<AttachmentService>();
        services.AddScoped<ShareProjectionService>();
        services.AddScoped<JournalShareLinkService>();
        services.AddSingleton<ShareTokenCache>();
        services.AddScoped<GeocodingService>();
        services.AddScoped<DayWeatherRecorder>();
        services.AddScoped<WeatherService>();
        services.AddSingleton<DayWeatherCaptureService>();
        services.AddHostedService(sp => sp.GetRequiredService<DayWeatherCaptureService>());
        services.AddScoped<BackupService>();
        services.AddScoped<PackingListService>();
        services.AddScoped<PackingFillService>();
        services.AddScoped<GroupPackingService>();
        services.AddScoped<CountryCodeBackfillService>();
        services.AddScoped<JournalService>();
        services.AddScoped<JournalMembershipService>();
        services.AddScoped<JournalArchiveService>();
        services.AddScoped<JournalReadService>();
        services.AddScoped<JournalBookService>();
        services.AddScoped<AtlasService>();

        return services;
    }

    private const string DefaultUserAgent = "WegmarkerlTravelPlanner/1.0 (self-hosted)";

    private static void ConfigureClient(HttpClient client, TimeSpan timeout, string userAgent)
    {
        client.Timeout = timeout;
        if (!client.DefaultRequestHeaders.UserAgent.TryParseAdd(userAgent))
        {
            client.DefaultRequestHeaders.UserAgent.ParseAdd(DefaultUserAgent);
        }
    }
}
