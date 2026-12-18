using System.IO.Compression;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Wegmarkerl.Businesslogic.Rules;
using Wegmarkerl.Businesslogic.Services;
using Wegmarkerl.DataAccess.Persistence;
using Wegmarkerl.Entities;
using Wegmarkerl.Entities.DTOs;
using Wegmarkerl.Entities.Enums;
using Xunit;

namespace Wegmarkerl.Integration.Tests;

public sealed class DayWeatherTests
{
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web)
    {
        Converters = { new JsonStringEnumConverter() }
    };

    private static readonly byte[] MinimalPngBytes = Convert.FromBase64String(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=");

    private static readonly DateTimeOffset July1 = new(2026, 7, 1, 10, 0, 0, TimeSpan.Zero);

    private sealed class MutableTimeProvider(DateTimeOffset initialUtc) : TimeProvider
    {
        public DateTimeOffset CurrentUtc { get; set; } = initialUtc;
        public override DateTimeOffset GetUtcNow() => CurrentUtc;
        public override TimeZoneInfo LocalTimeZone => TimeZoneInfo.Utc;
    }

    /// <summary>Runs a hook once, just before the next SaveChanges, to land a competing write between a request's read and its write.</summary>
    private sealed class RaceInterceptor : SaveChangesInterceptor
    {
        private Func<Task>? _beforeNextSave;

        public void BeforeNextSave(Func<Task> hook) => _beforeNextSave = hook;

        public override async ValueTask<InterceptionResult<int>> SavingChangesAsync(
            DbContextEventData eventData,
            InterceptionResult<int> result,
            CancellationToken cancellationToken = default)
        {
            var hook = _beforeNextSave;
            _beforeNextSave = null;
            if (hook is not null)
            {
                await hook();
            }

            return result;
        }
    }

    private static (WebApplicationFactory<Program> App, MutableTimeProvider Clock) CreateApp(
        WegmarkerlWebApplicationFactory baseFactory,
        DateTimeOffset initialUtc,
        RaceInterceptor? race = null)
    {
        var clock = new MutableTimeProvider(initialUtc);
        var app = baseFactory.WithWebHostBuilder(builder =>
            builder.ConfigureServices(services =>
            {
                services.RemoveAll<TimeProvider>();
                services.AddSingleton<TimeProvider>(clock);
                if (race is not null)
                {
                    services.ConfigureDbContext<WegmarkerlDbContext>(options => options.AddInterceptors(race));
                }
            }));
        return (app, clock);
    }

    private static HttpClient CreateCookieClient(WebApplicationFactory<Program> app) =>
        app.CreateClient(new WebApplicationFactoryClientOptions { AllowAutoRedirect = false, HandleCookies = true });

    private static async Task<UserMeDto> RegisterAsync(HttpClient client, string email)
    {
        var resp = await client.PostAsJsonAsync(
            "/api/auth/register",
            new RegisterRequest(email, "Weather Writer", "VeryStrongPass!1", SetupToken: TestSetup.Token));
        Assert.Equal(HttpStatusCode.Created, resp.StatusCode);
        var me = (await resp.Content.ReadFromJsonAsync<UserMeDto>(JsonOptions))!;
        client.DefaultRequestHeaders.Remove("X-CSRF-Token");
        client.DefaultRequestHeaders.Add("X-CSRF-Token", me.CsrfToken);
        return me;
    }

    private static async Task<TripDetailDto> CreateTripAsync(HttpClient client, DateOnly start, DateOnly end)
    {
        var resp = await client.PostAsJsonAsync("/api/trips", new CreateTripRequest("Danube Week", null, start, end, false));
        Assert.Equal(HttpStatusCode.Created, resp.StatusCode);
        return (await resp.Content.ReadFromJsonAsync<TripDetailDto>(JsonOptions))!;
    }

    private static async Task CreateStopAsync(HttpClient client, Guid tripId, Guid dayId, string title, double lat, double lon)
    {
        var resp = await client.PostAsJsonAsync(
            $"/api/trips/{tripId}/days/{dayId}/stops",
            new CreateStopRequest(title, null, null, null, null, lat, lon, null, null, null, null, null, false));
        Assert.Equal(HttpStatusCode.Created, resp.StatusCode);
    }

    private static async Task<DayWeatherDto> FetchWeatherAsync(HttpClient client, Guid tripId, Guid dayId)
    {
        var resp = await client.GetAsync($"/api/trips/{tripId}/days/{dayId}/weather");
        Assert.Equal(HttpStatusCode.OK, resp.StatusCode);
        return (await resp.Content.ReadFromJsonAsync<DayWeatherDto>(JsonOptions))!;
    }

    private static async Task<TripDayWeather?> StoredAsync(WebApplicationFactory<Program> app, Guid dayId)
    {
        using var scope = app.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<WegmarkerlDbContext>();
        return await db.TripDayWeather.AsNoTracking().FirstOrDefaultAsync(w => w.TripDayId == dayId);
    }

    private static async Task ExecuteSqlAsync(WebApplicationFactory<Program> app, string sql)
    {
        using var scope = app.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<WegmarkerlDbContext>();
        await db.Database.ExecuteSqlRawAsync(sql);
    }

    private static string ReadZipEntryText(byte[] zipBytes, string entryName)
    {
        using var archive = new ZipArchive(new MemoryStream(zipBytes), ZipArchiveMode.Read);
        var entry = archive.GetEntry(entryName);
        Assert.NotNull(entry);
        using var reader = new StreamReader(entry!.Open(), Encoding.UTF8);
        return reader.ReadToEnd();
    }

    private static async Task<(HttpClient Client, UserMeDto Me, TripDetailDto Trip, MutableTimeProvider Clock, WebApplicationFactory<Program> App)>
        SeedTripAsync(WegmarkerlWebApplicationFactory baseFactory, DateTimeOffset now, string email, RaceInterceptor? race = null)
    {
        var (app, clock) = CreateApp(baseFactory, now, race);
        var client = CreateCookieClient(app);
        var me = await RegisterAsync(client, email);
        var trip = await CreateTripAsync(client, new DateOnly(2026, 7, 1), new DateOnly(2026, 7, 3));
        await CreateStopAsync(client, trip.Id, trip.Days[0].Id, "Vienna", 48.2082, 16.3738);
        await CreateStopAsync(client, trip.Id, trip.Days[1].Id, "Bratislava", 48.1486, 17.1077);
        return (client, me, trip, clock, app);
    }

    [Fact]
    public async Task MemberFetch_StoresTodaysWeather()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        var (client, _, trip, _, app) = await SeedTripAsync(baseFactory, July1, "today@weather.test");
        using var _app = app;

        var dto = await FetchWeatherAsync(client, trip.Id, trip.Days[0].Id);

        Assert.True(dto.Available);
        var stored = await StoredAsync(app, trip.Days[0].Id);
        Assert.NotNull(stored);
        Assert.Equal(new DateOnly(2026, 7, 1), stored!.Date);
        Assert.Equal(WeatherCondition.PartlyCloudy, stored.Condition);
        Assert.Equal(10.0, stored.TempMinC);
        Assert.Equal(20.5, stored.TempMaxC);
        Assert.Equal(70, stored.PrecipitationProbability);
        Assert.Equal(18.0, stored.WindSpeedKmh);
        Assert.Equal("Vienna", stored.LocationLabel);
        Assert.Equal(July1, stored.CapturedAt);
    }

    [Fact]
    public async Task MemberFetch_PastDayWithoutSnapshot_IsStored_FutureDayNever()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        var (client, _, trip, _, app) = await SeedTripAsync(baseFactory, July1.AddDays(1), "past@weather.test");
        using var _app = app;

        await FetchWeatherAsync(client, trip.Id, trip.Days[0].Id);
        await CreateStopAsync(client, trip.Id, trip.Days[2].Id, "Budapest", 47.4979, 19.0402);
        var future = await FetchWeatherAsync(client, trip.Id, trip.Days[2].Id);

        Assert.True(future.Available);
        Assert.NotNull(await StoredAsync(app, trip.Days[0].Id));
        Assert.Null(await StoredAsync(app, trip.Days[2].Id));
    }

    [Fact]
    public async Task MemberFetch_ProviderOutage_StoresNothingAndStillAnswers()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        var (client, _, trip, _, app) = await SeedTripAsync(baseFactory, July1, "outage@weather.test");
        using var _app = app;
        baseFactory.FakeWeather.ShouldFail = true;

        var dto = await FetchWeatherAsync(client, trip.Id, trip.Days[0].Id);

        Assert.False(dto.Available);
        Assert.Null(await StoredAsync(app, trip.Days[0].Id));
    }

    [Fact]
    public async Task SharedFetch_NeverStores()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        var (client, _, trip, _, app) = await SeedTripAsync(baseFactory, July1, "share@weather.test");
        using var _app = app;
        var shareResp = await client.PostAsJsonAsync(
            $"/api/trips/{trip.Id}/shares",
            new CreateShareLinkRequest("Public", ShareScopeType.FullTrip, [], [], true, true, null));
        shareResp.EnsureSuccessStatusCode();
        var share = (await shareResp.Content.ReadFromJsonAsync<ShareLinkDto>(JsonOptions))!;
        using var anon = CreateCookieClient(app);

        var resp = await anon.GetAsync($"/api/shares/{share.Token}/days/{trip.Days[0].Id}/weather");

        Assert.Equal(HttpStatusCode.OK, resp.StatusCode);
        Assert.True((await resp.Content.ReadFromJsonAsync<DayWeatherDto>(JsonOptions))!.Available);
        Assert.Null(await StoredAsync(app, trip.Days[0].Id));
    }

    [Fact]
    public async Task DayDeleted_RemovesItsWeather()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        var (client, _, trip, _, app) = await SeedTripAsync(baseFactory, July1, "delete@weather.test");
        using var _app = app;
        await FetchWeatherAsync(client, trip.Id, trip.Days[0].Id);
        Assert.NotNull(await StoredAsync(app, trip.Days[0].Id));

        var resp = await client.DeleteAsync($"/api/trips/{trip.Id}/days/{trip.Days[0].Id}");
        Assert.True(resp.IsSuccessStatusCode, resp.StatusCode.ToString());

        Assert.Null(await StoredAsync(app, trip.Days[0].Id));
    }

    [Fact]
    public async Task MemberFetch_LosingTheInsertRace_KeepsTheStoredRowAndStillAnswers()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        var race = new RaceInterceptor();
        var (client, _, trip, _, app) = await SeedTripAsync(baseFactory, July1, "race-insert@weather.test", race);
        using var _app = app;
        var dayId = trip.Days[0].Id;
        race.BeforeNextSave(async () =>
        {
            using var scope = app.Services.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<WegmarkerlDbContext>();
            db.TripDayWeather.Add(new TripDayWeather
            {
                TripDayId = dayId, Date = new DateOnly(2026, 7, 1), Condition = WeatherCondition.Snow,
                TempMinC = -5, TempMaxC = -1, CapturedAt = July1
            });
            await db.SaveChangesAsync();
        });

        var dto = await FetchWeatherAsync(client, trip.Id, dayId);

        Assert.True(dto.Available);
        Assert.Equal(WeatherCondition.Snow, (await StoredAsync(app, dayId))!.Condition);
    }

    [Fact]
    public async Task MemberFetch_RowGoneBeforeTheUpdate_StillAnswers()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        var race = new RaceInterceptor();
        var (client, _, trip, clock, app) = await SeedTripAsync(baseFactory, July1, "race-update@weather.test", race);
        using var _app = app;
        var dayId = trip.Days[0].Id;
        await FetchWeatherAsync(client, trip.Id, dayId);
        clock.CurrentUtc = July1.AddMinutes(30);
        race.BeforeNextSave(async () =>
        {
            using var scope = app.Services.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<WegmarkerlDbContext>();
            await db.TripDayWeather.Where(w => w.TripDayId == dayId).ExecuteDeleteAsync();
        });

        var dto = await FetchWeatherAsync(client, trip.Id, dayId);

        Assert.True(dto.Available);
        Assert.Null(await StoredAsync(app, dayId));
    }

    [Fact]
    public async Task MemberFetch_SecondFetchOfTodayUpdatesTheSnapshot()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        var (client, _, trip, clock, app) = await SeedTripAsync(baseFactory, July1, "latest@weather.test");
        using var _app = app;
        await FetchWeatherAsync(client, trip.Id, trip.Days[0].Id);

        clock.CurrentUtc = July1.AddHours(2);
        await FetchWeatherAsync(client, trip.Id, trip.Days[0].Id);

        Assert.Equal(July1.AddHours(2), (await StoredAsync(app, trip.Days[0].Id))!.CapturedAt);
    }

    private static async Task<Guid> SeedBulkDaysAsync(WebApplicationFactory<Program> app, Guid userId, DateOnly today, int todayDays)
    {
        using var scope = app.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<WegmarkerlDbContext>();
        var trip = new Trip
        {
            Id = Guid.NewGuid(),
            Title = "Bulk",
            StartDate = today.AddDays(-1),
            EndDate = today.AddDays(1),
            CreatedByUserId = userId,
            CreatedAt = DateTimeOffset.UtcNow,
            UpdatedAt = DateTimeOffset.UtcNow
        };
        trip.Members.Add(new TripMember { TripId = trip.Id, UserId = userId, Role = TripRole.Owner, AddedAt = DateTimeOffset.UtcNow });

        TripDay NewDay(int order, DateOnly? date, TripDayKind kind, bool geocoded)
        {
            var day = new TripDay { Id = Guid.NewGuid(), TripId = trip.Id, Kind = kind, Date = date, Title = $"d{order}", SortOrder = order };
            day.Stops.Add(new TripStop
            {
                Id = Guid.NewGuid(), TripDayId = day.Id, Title = $"s{order}",
                Latitude = geocoded ? 48.0 + order * 0.1 : null, Longitude = geocoded ? 16.0 : null
            });
            trip.Days.Add(day);
            return day;
        }

        for (var i = 0; i < todayDays; i++)
        {
            NewDay(i, today, TripDayKind.Day, geocoded: true);
        }

        NewDay(900, today.AddDays(-1), TripDayKind.Day, geocoded: true);
        NewDay(901, today.AddDays(1), TripDayKind.Day, geocoded: true);
        NewDay(902, null, TripDayKind.Day, geocoded: true);
        NewDay(903, today, TripDayKind.Transit, geocoded: true);
        NewDay(904, today, TripDayKind.Day, geocoded: false);

        db.Trips.Add(trip);
        await db.SaveChangesAsync();
        return trip.Id;
    }

    [Fact]
    public async Task CaptureService_StoresTodayForActiveTrips_RespectsPerRunCap()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        var (app, clock) = CreateApp(baseFactory, July1);
        using var _app = app;
        var me = await RegisterAsync(CreateCookieClient(app), "capture@weather.test");
        var today = new DateOnly(2026, 7, 1);
        var cap = DayWeatherCaptureService.MaxDayWeatherCapturesPerRun;
        var tripId = await SeedBulkDaysAsync(app, me.Id, today, cap + 5);
        var service = app.Services.GetRequiredService<DayWeatherCaptureService>();

        var first = await service.RunOnceAsync();

        Assert.Equal(cap, first);
        List<TripDayWeather> Rows()
        {
            using var scope = app.Services.CreateScope();
            return scope.ServiceProvider.GetRequiredService<WegmarkerlDbContext>().TripDayWeather.AsNoTracking().ToList();
        }

        Assert.Equal(cap, Rows().Count);
        Assert.All(Rows(), r => Assert.Equal(today, r.Date));
        Assert.All(Rows(), r => Assert.Equal(July1, r.CapturedAt));

        // The rest follow on the next pass; days that are still fresh are not asked for again.
        Assert.Equal(5, await service.RunOnceAsync());
        var all = Rows();
        Assert.Equal(cap + 5, all.Count);

        // Only Day-kind days dated today with a located stop are ever captured.
        using (var scope = app.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<WegmarkerlDbContext>();
            var captured = all.Select(r => r.TripDayId).ToHashSet();
            var untouched = await db.TripDays.AsNoTracking()
                .Where(d => d.TripId == tripId && d.SortOrder >= 900).Select(d => d.Id).ToListAsync();
            Assert.DoesNotContain(untouched, captured.Contains);
        }

        Assert.Equal(0, await service.RunOnceAsync());

        clock.CurrentUtc = July1.Add(DayWeatherCaptureService.DayWeatherCaptureInterval).AddMinutes(1);
        Assert.Equal(cap, await service.RunOnceAsync());
    }

    [Fact]
    public async Task CaptureService_CapturesAgainOnTheVeryNextTick()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        var (app, clock) = CreateApp(baseFactory, July1);
        using var _app = app;
        var me = await RegisterAsync(CreateCookieClient(app), "tick@weather.test");
        await SeedBulkDaysAsync(app, me.Id, new DateOnly(2026, 7, 1), 3);
        var service = app.Services.GetRequiredService<DayWeatherCaptureService>();
        var fallback = new FakeWeatherProvider("open-meteo", false, new FakeWeatherState());
        // The provider answers 30 s into the run, so the snapshots are stamped after the tick that started it.
        baseFactory.FakeWeather.CustomFactory = request =>
        {
            clock.CurrentUtc = July1.AddSeconds(30);
            return fallback.GetDayForecastAsync(request).GetAwaiter().GetResult();
        };

        Assert.Equal(3, await service.RunOnceAsync());

        // The next tick comes exactly one period after the first one, i.e. just under one period after the stamps.
        clock.CurrentUtc = July1.Add(DayWeatherCaptureService.DayWeatherCaptureInterval);
        Assert.Equal(3, await service.RunOnceAsync());
    }

    [Fact]
    public async Task CaptureService_NoProvider_DoesNothing()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        var (app, _) = CreateApp(baseFactory, July1);
        using var _app = app;
        var admin = CreateCookieClient(app);
        var me = await RegisterAsync(admin, "noprovider@weather.test");
        await SeedBulkDaysAsync(app, me.Id, new DateOnly(2026, 7, 1), 3);
        var current = (await admin.GetFromJsonAsync<AdminSettingsDto>("/api/admin/settings", JsonOptions))!;
        var save = await admin.PutAsJsonAsync("/api/admin/settings", new UpdateAdminSettingsRequest(
            current.AllowLocalRegistration, current.AllowOidcAutoProvision, current.OidcEnabled, current.OidcDisplayName,
            current.OidcIssuerUrl, current.OidcClientId, null, current.OidcScopes, current.OidcAdminGroupClaim,
            current.OidcAdminGroupValue, current.OsmTileUrl, current.OsmTileAttribution, current.RoutingProvider,
            current.RoutingBaseUrl, null, current.GeocodingProvider, current.GeocodingBaseUrl, current.MaxUploadMb,
            current.DefaultUnits, "disabled", current.WeatherBaseUrl, null, current.DefaultTemperatureUnit));
        Assert.Equal(HttpStatusCode.OK, save.StatusCode);
        baseFactory.FakeWeather.Reset();

        var captured = await app.Services.GetRequiredService<DayWeatherCaptureService>().RunOnceAsync();

        Assert.Equal(0, captured);
        Assert.Equal(0, baseFactory.FakeWeather.CallCount);
    }

    [Fact]
    public async Task CaptureService_ProviderOutage_StoresNothingAndDoesNotThrow()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        var (app, _) = CreateApp(baseFactory, July1);
        using var _app = app;
        var me = await RegisterAsync(CreateCookieClient(app), "down@weather.test");
        await SeedBulkDaysAsync(app, me.Id, new DateOnly(2026, 7, 1), 3);
        baseFactory.FakeWeather.ShouldFail = true;

        var captured = await app.Services.GetRequiredService<DayWeatherCaptureService>().RunOnceAsync();

        Assert.Equal(0, captured);
        using var scope = app.Services.CreateScope();
        Assert.Empty(scope.ServiceProvider.GetRequiredService<WegmarkerlDbContext>().TripDayWeather);
    }

    [Fact]
    public async Task Journal_PlacesTheStoredWeatherOnAnAutoPage_AndShareLinksSeeItOnlyAsThatElement()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        var (client, _, trip, _, app) = await SeedTripAsync(baseFactory, July1.AddDays(1), "journal@weather.test");
        using var _app = app;
        using var form = new MultipartFormDataContent();
        form.Add(new StringContent(nameof(AttachmentOwnerType.Day)), "ownerType");
        form.Add(new StringContent(trip.Days[0].Id.ToString()), "ownerId");
        form.Add(new StringContent(nameof(AttachmentKind.Image)), "kind");
        form.Add(new StringContent("shot"), "label");
        var file = new ByteArrayContent(MinimalPngBytes);
        file.Headers.ContentType = new MediaTypeHeaderValue("image/png");
        form.Add(file, "file", "shot.png");
        Assert.Equal(HttpStatusCode.Created, (await client.PostAsync($"/api/trips/{trip.Id}/attachments", form)).StatusCode);

        JournalPageDoc DayPage(JournalResponseDto journal) =>
            JournalDocumentJson.TryDeserialize(journal.Trips.Single().ActiveChapter!.DocumentJson)!
                .Pages.Single(p => p.DayId == trip.Days[0].Id.ToString());

        async Task<JournalResponseDto> GetJournalAsync() =>
            (await (await client.GetAsync("/api/atlas/journal")).Content.ReadFromJsonAsync<JournalResponseDto>(JsonOptions))!;

        var before = DayPage(await GetJournalAsync());
        Assert.Equal("day-mix.v1", before.LayoutId);
        Assert.DoesNotContain(before.Elements, e => e.Type == "weather");

        await FetchWeatherAsync(client, trip.Id, trip.Days[0].Id);

        var after = DayPage(await GetJournalAsync());
        var weather = Assert.Single(after.Elements, e => e.Type == "weather");
        Assert.Equal("w1", weather.SlotId);
        Assert.Equal(20.5, weather.TempHighC);
        Assert.Equal(10.0, weather.TempLowC);
        Assert.Equal("partly-cloudy", weather.Condition);
        Assert.Equal("Vienna", weather.LocationLabel);

        var shareResp = await client.PostAsJsonAsync(
            $"/api/trips/{trip.Id}/shares",
            new CreateShareLinkRequest("Journal", ShareScopeType.Journal, [], [], false, false, null));
        shareResp.EnsureSuccessStatusCode();
        var share = (await shareResp.Content.ReadFromJsonAsync<ShareLinkDto>(JsonOptions))!;
        using var anon = CreateCookieClient(app);
        var sharedJson = await (await anon.GetAsync($"/api/shares/{share.Token}")).Content.ReadAsStringAsync();
        Assert.Contains("partly-cloudy", sharedJson);
        Assert.DoesNotContain("TripDayId", sharedJson, StringComparison.OrdinalIgnoreCase);
    }

    private static async Task<JournalTripDto> GetJournalTripAsync(HttpClient client)
    {
        var journal = (await (await client.GetAsync("/api/atlas/journal")).Content.ReadFromJsonAsync<JournalResponseDto>(JsonOptions))!;
        return journal.Trips.Single();
    }

    [Fact]
    public async Task Tray_WeatherOnPastDay_UsesStoredSnapshot()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        var (client, _, trip, _, app) = await SeedTripAsync(baseFactory, July1.AddDays(1), "tray@weather.test");
        using var _app = app;
        await FetchWeatherAsync(client, trip.Id, trip.Days[0].Id);

        var day = (await GetJournalTripAsync(client)).Days!.Single(d => d.DayId == trip.Days[0].Id);

        Assert.False(day.IsUpcoming);
        var weather = Assert.IsType<JournalDayWeatherDto>(day.Weather);
        Assert.Equal("partly-cloudy", weather.Condition);
        Assert.Equal(10.0, weather.TempMinC);
        Assert.Equal(20.5, weather.TempMaxC);
        Assert.Equal("Vienna", weather.LocationLabel);
        Assert.Equal(new DateOnly(2026, 7, 1), weather.Date);
    }

    [Fact]
    public async Task Tray_WeatherOnDayWithoutSnapshot_AndOnUpcomingDay_IsNull()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        var (client, _, trip, _, app) = await SeedTripAsync(baseFactory, July1.AddDays(1), "tray-none@weather.test");
        using var _app = app;
        // Day 3 is upcoming; a stored snapshot for it must still not leave the server.
        using (var scope = app.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<WegmarkerlDbContext>();
            db.TripDayWeather.Add(new TripDayWeather
            {
                TripDayId = trip.Days[2].Id,
                Date = new DateOnly(2026, 7, 3),
                Condition = WeatherCondition.Clear,
                TempMinC = 12,
                TempMaxC = 25,
                LocationLabel = "Vienna",
                CapturedAt = July1
            });
            await db.SaveChangesAsync();
        }

        var days = (await GetJournalTripAsync(client)).Days!;

        var past = days.Single(d => d.DayId == trip.Days[0].Id);
        Assert.False(past.IsUpcoming);
        Assert.Null(past.Weather);
        var upcoming = days.Single(d => d.DayId == trip.Days[2].Id);
        Assert.True(upcoming.IsUpcoming);
        Assert.Null(upcoming.Weather);
    }

    [Fact]
    public async Task Tray_DayWeather_NeverAppearsInAShareLink()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        var (client, _, trip, _, app) = await SeedTripAsync(baseFactory, July1.AddDays(1), "tray-share@weather.test");
        using var _app = app;
        await FetchWeatherAsync(client, trip.Id, trip.Days[0].Id);
        Assert.NotNull((await GetJournalTripAsync(client)).Days!.Single(d => d.DayId == trip.Days[0].Id).Weather);

        var shareResp = await client.PostAsJsonAsync(
            $"/api/trips/{trip.Id}/shares",
            new CreateShareLinkRequest("Journal", ShareScopeType.Journal, [], [], false, false, null));
        shareResp.EnsureSuccessStatusCode();
        var share = (await shareResp.Content.ReadFromJsonAsync<ShareLinkDto>(JsonOptions))!;
        using var anon = CreateCookieClient(app);
        var shared = (await anon.GetAsync($"/api/shares/{share.Token}")).Content;
        using var json = JsonDocument.Parse(await shared.ReadAsStringAsync());

        var days = json.RootElement.GetProperty("journal").GetProperty("days").EnumerateArray().ToList();
        Assert.NotEmpty(days);
        Assert.All(days, d => Assert.True(
            !d.TryGetProperty("weather", out var w) || w.ValueKind == JsonValueKind.Null,
            "share days must carry no weather"));
    }

    [Fact]
    public async Task TripZipExportImport_KeepsDayWeather_OnTheRemappedDay()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        var (client, _, trip, _, app) = await SeedTripAsync(baseFactory, July1, "zip@weather.test");
        using var _app = app;
        await FetchWeatherAsync(client, trip.Id, trip.Days[0].Id);
        var original = (await StoredAsync(app, trip.Days[0].Id))!;

        var zip = await (await client.GetAsync($"/api/trips/{trip.Id}/export")).Content.ReadAsByteArrayAsync();
        using var bundle = JsonDocument.Parse(ReadZipEntryText(zip, "trip.json"));
        var exportedDay = bundle.RootElement.GetProperty("trip").GetProperty("days")[0];
        Assert.Equal("PartlyCloudy", exportedDay.GetProperty("weather").GetProperty("condition").GetString());

        using var form = new MultipartFormDataContent();
        var content = new ByteArrayContent(zip);
        content.Headers.ContentType = new MediaTypeHeaderValue("application/zip");
        form.Add(content, "file", "trip.zip");
        var importResp = await client.PostAsync("/api/trips/import", form);
        Assert.Equal(HttpStatusCode.Created, importResp.StatusCode);
        var imported = (await importResp.Content.ReadFromJsonAsync<TripDetailDto>(JsonOptions))!;

        var newDayId = imported.Days[0].Id;
        Assert.NotEqual(trip.Days[0].Id, newDayId);
        var copy = await StoredAsync(app, newDayId);
        Assert.NotNull(copy);
        Assert.Equal(original.Date, copy!.Date);
        Assert.Equal(original.Condition, copy.Condition);
        Assert.Equal(original.TempMaxC, copy.TempMaxC);
        Assert.Equal(original.LocationLabel, copy.LocationLabel);
        Assert.Equal(original.CapturedAt, copy.CapturedAt);
        Assert.Null(await StoredAsync(app, imported.Days[1].Id));
    }

    [Fact]
    public async Task AdminBackupExport_IncludesDayWeather()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        var (client, _, trip, _, app) = await SeedTripAsync(baseFactory, July1, "backup@weather.test");
        using var _app = app;
        await FetchWeatherAsync(client, trip.Id, trip.Days[0].Id);

        var zip = await (await client.GetAsync("/api/admin/backup")).Content.ReadAsByteArrayAsync();
        using var manifest = JsonDocument.Parse(ReadZipEntryText(zip, "backup.json"));

        var day = manifest.RootElement.GetProperty("trips")[0].GetProperty("days")[0];
        var weather = day.GetProperty("weather");
        Assert.Equal(20.5, weather.GetProperty("tempMaxC").GetDouble());
        Assert.Equal("Vienna", weather.GetProperty("locationLabel").GetString());
    }

    [Fact]
    public async Task TripZipImport_RejectsAnOutOfRangeDayWeather()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        var (client, _, trip, _, app) = await SeedTripAsync(baseFactory, July1, "badzip@weather.test");
        using var _app = app;
        await FetchWeatherAsync(client, trip.Id, trip.Days[0].Id);
        var zip = await (await client.GetAsync($"/api/trips/{trip.Id}/export")).Content.ReadAsByteArrayAsync();

        using var tampered = new MemoryStream();
        using (var source = new ZipArchive(new MemoryStream(zip), ZipArchiveMode.Read))
        using (var target = new ZipArchive(tampered, ZipArchiveMode.Create, leaveOpen: true))
        {
            foreach (var entry in source.Entries)
            {
                var copy = target.CreateEntry(entry.FullName);
                using var input = entry.Open();
                using var output = copy.Open();
                if (entry.FullName == "trip.json")
                {
                    using var reader = new StreamReader(input, Encoding.UTF8);
                    var json = System.Text.RegularExpressions.Regex.Replace(
                        reader.ReadToEnd(), "\"tempMaxC\":\\s*20\\.5", "\"tempMaxC\": 5000");
                    Assert.Contains("\"tempMaxC\": 5000", json);
                    output.Write(Encoding.UTF8.GetBytes(json));
                }
                else
                {
                    input.CopyTo(output);
                }
            }
        }

        using var form = new MultipartFormDataContent();
        var content = new ByteArrayContent(tampered.ToArray());
        content.Headers.ContentType = new MediaTypeHeaderValue("application/zip");
        form.Add(content, "file", "trip.zip");

        var resp = await client.PostAsync("/api/trips/import", form);

        Assert.Equal(HttpStatusCode.BadRequest, resp.StatusCode);
    }
}
