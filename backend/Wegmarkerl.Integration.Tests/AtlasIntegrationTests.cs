using System.IO.Compression;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Wegmarkerl.API.Json;
using Wegmarkerl.Businesslogic.Services;
using Wegmarkerl.DataAccess.Persistence;
using Wegmarkerl.Entities;
using Wegmarkerl.Entities.DTOs;
using Wegmarkerl.Entities.Enums;
using Xunit;

namespace Wegmarkerl.Integration.Tests;

public sealed class AtlasIntegrationTests
{
    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        Converters = { new JsonStringEnumConverter(), new TimeOnlyJsonConverter() }
    };

    private sealed class MutableTimeProvider(DateTimeOffset initialUtc) : TimeProvider
    {
        private DateTimeOffset _utcNow = initialUtc;

        public override DateTimeOffset GetUtcNow() => _utcNow;

        public override TimeZoneInfo LocalTimeZone => TimeZoneInfo.Utc;

        public void SetUtcNow(DateTimeOffset value) => _utcNow = value;
    }

    private static (WebApplicationFactory<Program> App, MutableTimeProvider Clock) CreateApp(
        WegmarkerlWebApplicationFactory baseFactory,
        DateTimeOffset? initialUtc = null)
    {
        var clock = new MutableTimeProvider(initialUtc ?? new DateTimeOffset(2026, 6, 15, 12, 0, 0, TimeSpan.Zero));
        var app = baseFactory.WithWebHostBuilder(builder =>
            builder.ConfigureServices(services =>
            {
                services.RemoveAll<TimeProvider>();
                services.AddSingleton<TimeProvider>(clock);
            }));
        return (app, clock);
    }

    private static HttpClient CreateCookieClient(WebApplicationFactory<Program> app) =>
        app.CreateClient(new WebApplicationFactoryClientOptions
        {
            AllowAutoRedirect = false,
            HandleCookies = true
        });

    private static async Task<UserMeDto> RegisterAndAttachCsrfAsync(
        HttpClient client,
        string email,
        string name,
        string password = "Password123!")
    {
        var resp = await client.PostAsJsonAsync("/api/auth/register", new RegisterRequest(email, name, password, SetupToken: TestSetup.Token));
        resp.EnsureSuccessStatusCode();
        var me = await resp.Content.ReadFromJsonAsync<UserMeDto>(JsonOptions);
        Assert.NotNull(me);
        client.DefaultRequestHeaders.Remove("X-CSRF-Token");
        client.DefaultRequestHeaders.Add("X-CSRF-Token", me!.CsrfToken);
        return me;
    }

    private static async Task<TripDetailDto> CreateTripWithDayAsync(
        HttpClient client,
        string title,
        DateOnly? startDate,
        DateOnly? endDate)
    {
        var tripResp = await client.PostAsJsonAsync(
            "/api/trips",
            new CreateTripRequest(title, null, startDate, endDate, false));
        tripResp.EnsureSuccessStatusCode();
        var trip = (await tripResp.Content.ReadFromJsonAsync<TripDetailDto>(JsonOptions))!;

        if (trip.Days.Count == 0)
        {
            var dayResp = await client.PostAsJsonAsync(
                $"/api/trips/{trip.Id}/days",
                new CreateDayRequest(TripDayKind.Day, startDate, "Day 1", null));
            dayResp.EnsureSuccessStatusCode();

            var detailResp = await client.GetAsync($"/api/trips/{trip.Id}");
            detailResp.EnsureSuccessStatusCode();
            trip = (await detailResp.Content.ReadFromJsonAsync<TripDetailDto>(JsonOptions))!;
        }

        return trip;
    }

    private static async Task<StopMutationResponse> CreateStopAsync(
        HttpClient client,
        Guid tripId,
        Guid dayId,
        string title,
        double? lat,
        double? lon)
    {
        var resp = await client.PostAsJsonAsync(
            $"/api/trips/{tripId}/days/{dayId}/stops",
            new CreateStopRequest(title, null, null, null, null, lat, lon, null, null, null, null, null, false));
        resp.EnsureSuccessStatusCode();
        return (await resp.Content.ReadFromJsonAsync<StopMutationResponse>(JsonOptions))!;
    }

    private static Task<HttpResponseMessage> PostRawJsonAsync(HttpClient client, string url, string json)
    {
        var req = new HttpRequestMessage(HttpMethod.Post, url)
        {
            Content = new StringContent(json, Encoding.UTF8, "application/json")
        };
        return client.SendAsync(req);
    }

    private static Task<HttpResponseMessage> PutRawJsonAsync(HttpClient client, string url, string json)
    {
        var req = new HttpRequestMessage(HttpMethod.Put, url)
        {
            Content = new StringContent(json, Encoding.UTF8, "application/json")
        };
        return client.SendAsync(req);
    }

    private static Task<HttpResponseMessage> PatchRawJsonAsync(HttpClient client, string url, string json)
    {
        var req = new HttpRequestMessage(HttpMethod.Patch, url)
        {
            Content = new StringContent(json, Encoding.UTF8, "application/json")
        };
        return client.SendAsync(req);
    }

    [Fact]
    public async Task StopCreateAndPatch_SetsUpdatesAndClearsCountryCode()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        using var app = CreateApp(baseFactory).App;
        var client = CreateCookieClient(app);

        await RegisterAndAttachCsrfAsync(client, "coords@atlas.test", "Coords");
        var trip = await CreateTripWithDayAsync(client, "Europe", new DateOnly(2026, 5, 1), new DateOnly(2026, 5, 5));
        var dayId = trip.Days[0].Id;

        // Client attempts to spoof countryCode on create -> ignored, server computes AT from Vienna coords.
        var createResp = await PostRawJsonAsync(
            client,
            $"/api/trips/{trip.Id}/days/{dayId}/stops",
            """{"title":"Stephansdom","latitude":48.2082,"longitude":16.3738,"countryCode":"JP"}""");
        Assert.Equal(HttpStatusCode.Created, createResp.StatusCode);
        var createBody = await createResp.Content.ReadAsStringAsync();
        Assert.DoesNotContain("countryCode", createBody, StringComparison.OrdinalIgnoreCase);
        var created = JsonSerializer.Deserialize<StopMutationResponse>(createBody, JsonOptions)!;

        using (var scope = app.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<WegmarkerlDbContext>();
            var dbStop = await db.TripStops.AsNoTracking().SingleAsync(s => s.Id == created.Stop.Id);
            Assert.Equal("AT", dbStop.CountryCode);
        }

        // Stop without coordinates starts with null CountryCode.
        var bareStop = await CreateStopAsync(client, trip.Id, dayId, "TBD Stop", null, null);
        using (var scope = app.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<WegmarkerlDbContext>();
            var dbStop = await db.TripStops.AsNoTracking().SingleAsync(s => s.Id == bareStop.Stop.Id);
            Assert.Null(dbStop.CountryCode);
        }

        // Single-coord PATCH: latitude alone keeps CountryCode null (even with spoofed countryCode).
        var latOnlyResp = await PatchRawJsonAsync(
            client,
            $"/api/trips/{trip.Id}/stops/{bareStop.Stop.Id}",
            """{"latitude":52.52,"countryCode":"US"}""");
        latOnlyResp.EnsureSuccessStatusCode();
        using (var scope = app.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<WegmarkerlDbContext>();
            var dbStop = await db.TripStops.AsNoTracking().SingleAsync(s => s.Id == bareStop.Stop.Id);
            Assert.Equal(52.52, dbStop.Latitude);
            Assert.Null(dbStop.Longitude);
            Assert.Null(dbStop.CountryCode);
        }

        // Second single-coord PATCH: longitude alone completes the pair -> server computes DE.
        var lonOnlyResp = await PatchRawJsonAsync(
            client,
            $"/api/trips/{trip.Id}/stops/{bareStop.Stop.Id}",
            """{"longitude":13.405}""");
        lonOnlyResp.EnsureSuccessStatusCode();
        using (var scope = app.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<WegmarkerlDbContext>();
            var dbStop = await db.TripStops.AsNoTracking().SingleAsync(s => s.Id == bareStop.Stop.Id);
            Assert.Equal("DE", dbStop.CountryCode);
        }

        // Clearing latitude clears CountryCode.
        var clearLatResp = await PatchRawJsonAsync(
            client,
            $"/api/trips/{trip.Id}/stops/{bareStop.Stop.Id}",
            """{"latitude":null}""");
        clearLatResp.EnsureSuccessStatusCode();
        using (var scope = app.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<WegmarkerlDbContext>();
            var dbStop = await db.TripStops.AsNoTracking().SingleAsync(s => s.Id == bareStop.Stop.Id);
            Assert.Null(dbStop.Latitude);
            Assert.Null(dbStop.CountryCode);
        }
    }

    [Fact]
    public async Task Backfill_PopulatesExistingStopsWithNullCountryCode_Once()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        using var app = CreateApp(baseFactory).App;
        var client = CreateCookieClient(app);

        await RegisterAndAttachCsrfAsync(client, "backfill@atlas.test", "Backfill");
        var trip = await CreateTripWithDayAsync(client, "Legacy", new DateOnly(2025, 4, 1), new DateOnly(2025, 4, 4));
        var dayId = trip.Days[0].Id;

        var viennaId = Guid.NewGuid();
        var berlinId = Guid.NewGuid();
        var oceanId = Guid.NewGuid();

        using (var scope = app.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<WegmarkerlDbContext>();
            // Remove startup marker to simulate an upgrade from a pre-atlas database.
            var marker = await db.AppSettings
                .FirstOrDefaultAsync(s => s.Key == CountryCodeBackfillService.BackfillSettingKey);
            if (marker is not null)
            {
                db.AppSettings.Remove(marker);
            }

            db.TripStops.AddRange(
                new TripStop { Id = viennaId, TripDayId = dayId, SortOrder = 1, Title = "Vienna", Latitude = 48.2082, Longitude = 16.3738, CountryCode = null, RowVersion = 1 },
                new TripStop { Id = berlinId, TripDayId = dayId, SortOrder = 2, Title = "Berlin", Latitude = 52.52, Longitude = 13.405, CountryCode = null, RowVersion = 1 },
                new TripStop { Id = oceanId, TripDayId = dayId, SortOrder = 3, Title = "Atlantic", Latitude = 35.0, Longitude = -40.0, CountryCode = null, RowVersion = 1 });
            await db.SaveChangesAsync();
        }

        using (var scope = app.Services.CreateScope())
        {
            var backfill = scope.ServiceProvider.GetRequiredService<CountryCodeBackfillService>();
            var updated = await backfill.RunAsync();
            Assert.Equal(2, updated);

            var db = scope.ServiceProvider.GetRequiredService<WegmarkerlDbContext>();
            Assert.Equal("AT", (await db.TripStops.AsNoTracking().SingleAsync(s => s.Id == viennaId)).CountryCode);
            Assert.Equal("DE", (await db.TripStops.AsNoTracking().SingleAsync(s => s.Id == berlinId)).CountryCode);
            Assert.Null((await db.TripStops.AsNoTracking().SingleAsync(s => s.Id == oceanId)).CountryCode);

            var marker = await db.AppSettings.AsNoTracking()
                .SingleOrDefaultAsync(s => s.Key == CountryCodeBackfillService.BackfillSettingKey);
            Assert.NotNull(marker);
            Assert.Equal(CountryCodeBackfillService.CurrentVersion, marker!.Value);
        }

        // Insert another null-code stop directly; second RunAsync must be a no-op due to marker.
        var skippedId = Guid.NewGuid();
        using (var scope = app.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<WegmarkerlDbContext>();
            db.TripStops.Add(new TripStop
            {
                Id = skippedId,
                TripDayId = dayId,
                SortOrder = 4,
                Title = "Skipped",
                Latitude = 48.8566,
                Longitude = 2.3522,
                CountryCode = null,
                RowVersion = 1
            });
            await db.SaveChangesAsync();
        }

        using (var scope = app.Services.CreateScope())
        {
            var backfill = scope.ServiceProvider.GetRequiredService<CountryCodeBackfillService>();
            var updatedSecondRun = await backfill.RunAsync();
            Assert.Equal(0, updatedSecondRun);

            var db = scope.ServiceProvider.GetRequiredService<WegmarkerlDbContext>();
            Assert.Null((await db.TripStops.AsNoTracking().SingleAsync(s => s.Id == skippedId)).CountryCode);
        }
    }

    [Fact]
    public async Task GetAtlas_ClassifiesPastCurrentFutureAndUndatedTrips_AndUpdatesAtlasWaiting()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        var (app, _) = CreateApp(baseFactory, new DateTimeOffset(2026, 6, 15, 12, 0, 0, TimeSpan.Zero));
        using var _app = app;
        var client = CreateCookieClient(app);

        var registered = await RegisterAndAttachCsrfAsync(client, "classify@atlas.test", "Classify");
        Assert.Equal(0, registered.AtlasWaiting);

        var past = await CreateTripWithDayAsync(client, "Past Vienna", new DateOnly(2026, 6, 10), new DateOnly(2026, 6, 14));
        await CreateStopAsync(client, past.Id, past.Days[0].Id, "Vienna", 48.2082, 16.3738);

        var current = await CreateTripWithDayAsync(client, "Current Berlin", new DateOnly(2026, 6, 12), new DateOnly(2026, 6, 15));
        await CreateStopAsync(client, current.Id, current.Days[0].Id, "Berlin", 52.52, 13.405);

        var future = await CreateTripWithDayAsync(client, "Future Paris", new DateOnly(2026, 8, 1), new DateOnly(2026, 8, 5));
        await CreateStopAsync(client, future.Id, future.Days[0].Id, "Paris", 48.8566, 2.3522);

        var undated = await CreateTripWithDayAsync(client, "Undated Oslo", null, null);
        await CreateStopAsync(client, undated.Id, undated.Days[0].Id, "Oslo", 59.9139, 10.7522);

        var atlasResp = await client.GetAsync("/api/atlas");
        Assert.Equal(HttpStatusCode.OK, atlasResp.StatusCode);
        var atlas = (await atlasResp.Content.ReadFromJsonAsync<AtlasResponseDto>(JsonOptions))!;

        Assert.Equal(0, atlas.ScratchedCount);
        Assert.Equal(2, atlas.UnderFoilCount);
        Assert.Equal(1, atlas.PlannedCount);
        Assert.Equal(["AT", "DE", "FR"], atlas.Countries.Select(c => c.Code).ToArray());

        var at = atlas.Countries[0];
        Assert.Equal(AtlasCountryState.UnderFoil, at.State);
        Assert.Equal(past.Id, at.FirstVisit!.TripId);
        Assert.Null(at.AvailableOn);

        var de = atlas.Countries[1];
        Assert.Equal(AtlasCountryState.UnderFoil, de.State);
        Assert.Equal(current.Id, de.FirstVisit!.TripId);
        Assert.Null(de.AvailableOn);

        var fr = atlas.Countries[2];
        Assert.Equal(AtlasCountryState.Planned, fr.State);
        Assert.Equal(new DateOnly(2026, 8, 1), fr.AvailableOn);

        Assert.Equal(2, atlas.Routes.Count);
        Assert.Equal(past.Id, atlas.Routes[0].TripId);
        var onlyStop = Assert.Single(atlas.Routes[0].Stops);
        Assert.Equal(48.2082, onlyStop.Latitude, 4);
        Assert.Equal(16.3738, onlyStop.Longitude, 4);
        Assert.Equal("AT", onlyStop.CountryCode);
        Assert.Equal(current.Id, atlas.Routes[1].TripId);
        Assert.Equal("DE", Assert.Single(atlas.Routes[1].Stops).CountryCode);

        // /api/auth/me reflects atlasWaiting == 2 (AT from past trip + DE from active trip).
        var meBefore = (await (await client.GetAsync("/api/auth/me")).Content.ReadFromJsonAsync<UserMeDto>(JsonOptions))!;
        Assert.Equal(2, meBefore.AtlasWaiting);

        // Reveal AT -> atlasWaiting drops to 1.
        var revealResp = await client.PostAsync("/api/atlas/countries/AT/reveal", null);
        Assert.Equal(HttpStatusCode.NoContent, revealResp.StatusCode);

        var meAfter = (await (await client.GetAsync("/api/auth/me")).Content.ReadFromJsonAsync<UserMeDto>(JsonOptions))!;
        Assert.Equal(1, meAfter.AtlasWaiting);

        var atlasAfter = (await (await client.GetAsync("/api/atlas")).Content.ReadFromJsonAsync<AtlasResponseDto>(JsonOptions))!;
        Assert.Equal(1, atlasAfter.ScratchedCount);
        Assert.Equal(1, atlasAfter.UnderFoilCount);
        Assert.Equal(1, atlasAfter.PlannedCount);
    }

    [Fact]
    public async Task ScratchAndReveal_OnlyAllowedUnderFoil_RevealIsIdempotent_AndDropsStrokes()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        var t1 = new DateTimeOffset(2026, 6, 15, 12, 0, 0, TimeSpan.Zero);
        var t2 = new DateTimeOffset(2026, 6, 16, 15, 30, 0, TimeSpan.Zero);
        var (app, clock) = CreateApp(baseFactory, t1);
        using var _app = app;
        var client = CreateCookieClient(app);

        var user = await RegisterAndAttachCsrfAsync(client, "scratch@atlas.test", "Scratch");

        var past = await CreateTripWithDayAsync(client, "Austria", new DateOnly(2026, 5, 1), new DateOnly(2026, 5, 3));
        await CreateStopAsync(client, past.Id, past.Days[0].Id, "Vienna", 48.2082, 16.3738);

        var future = await CreateTripWithDayAsync(client, "Germany", new DateOnly(2026, 7, 1), new DateOnly(2026, 7, 3));
        await CreateStopAsync(client, future.Id, future.Days[0].Id, "Berlin", 52.52, 13.405);

        // Scratching or revealing planned (DE) or unvisited (FR) returns 404 and writes no row.
        Assert.Equal(HttpStatusCode.NotFound, (await client.PutAsJsonAsync("/api/atlas/countries/DE/scratch", new SaveScratchRequest("[]"))).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await client.PutAsJsonAsync("/api/atlas/countries/FR/scratch", new SaveScratchRequest("[]"))).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await client.PostAsync("/api/atlas/countries/DE/reveal", null)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await client.PostAsync("/api/atlas/countries/FR/reveal", null)).StatusCode);

        using (var scope = app.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<WegmarkerlDbContext>();
            Assert.Empty(await db.CountryScratches.AsNoTracking().Where(c => c.UserId == user.Id).ToListAsync());
        }

        // Scratch AT using lowercase code -> normalized to AT, returns 204 and persists strokes.
        var scratchResp = await client.PutAsJsonAsync("/api/atlas/countries/at/scratch", new SaveScratchRequest("[[0.1,0.2],[0.3,0.4]]"));
        Assert.Equal(HttpStatusCode.NoContent, scratchResp.StatusCode);

        var atlas1 = (await (await client.GetAsync("/api/atlas")).Content.ReadFromJsonAsync<AtlasResponseDto>(JsonOptions))!;
        var at1 = atlas1.Countries.Single(c => c.Code == "AT");
        Assert.Equal(AtlasCountryState.UnderFoil, at1.State);
        Assert.Equal("[[0.1,0.2],[0.3,0.4]]", at1.Strokes);

        // Reveal AT at t1 -> sets ScratchedAt = t1 and clears Strokes.
        Assert.Equal(HttpStatusCode.NoContent, (await client.PostAsync("/api/atlas/countries/AT/reveal", null)).StatusCode);

        using (var scope = app.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<WegmarkerlDbContext>();
            var row = await db.CountryScratches.AsNoTracking().SingleAsync(c => c.UserId == user.Id && c.CountryCode == "AT");
            Assert.Equal(t1, row.ScratchedAt);
            Assert.Null(row.Strokes);
        }

        // Advance clock to t2 and reveal again -> idempotent 204, ScratchedAt NOT overwritten.
        clock.SetUtcNow(t2);
        Assert.Equal(HttpStatusCode.NoContent, (await client.PostAsync("/api/atlas/countries/AT/reveal", null)).StatusCode);

        using (var scope = app.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<WegmarkerlDbContext>();
            var row = await db.CountryScratches.AsNoTracking().SingleAsync(c => c.UserId == user.Id && c.CountryCode == "AT");
            Assert.Equal(t1, row.ScratchedAt);
            Assert.Null(row.Strokes);
        }

        // Scratching an already-scratched country returns 404.
        Assert.Equal(HttpStatusCode.NotFound, (await client.PutAsJsonAsync("/api/atlas/countries/AT/scratch", new SaveScratchRequest("[]"))).StatusCode);
    }

    [Fact]
    public async Task Scratch_RejectsOversizedPayloadOver32KB_AndInvalidCode()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        using var app = CreateApp(baseFactory).App;
        var client = CreateCookieClient(app);

        await RegisterAndAttachCsrfAsync(client, "bounds@atlas.test", "Bounds");
        var past = await CreateTripWithDayAsync(client, "Austria", new DateOnly(2026, 5, 1), new DateOnly(2026, 5, 2));
        await CreateStopAsync(client, past.Id, past.Days[0].Id, "Vienna", 48.2082, 16.3738);

        // Exact 32,768 UTF-8 bytes using 2-byte characters ('é' * 16,384 = 32,768 bytes) -> 204.
        var exactMax = new string('\u00E9', 16_384);
        Assert.Equal(32_768, Encoding.UTF8.GetByteCount(exactMax));
        Assert.Equal(HttpStatusCode.NoContent, (await client.PutAsJsonAsync("/api/atlas/countries/AT/scratch", new SaveScratchRequest(exactMax))).StatusCode);

        // 32,769 UTF-8 bytes -> 400.
        var oneByteOver = exactMax + "a";
        Assert.Equal(32_769, Encoding.UTF8.GetByteCount(oneByteOver));
        Assert.Equal(HttpStatusCode.BadRequest, (await client.PutAsJsonAsync("/api/atlas/countries/AT/scratch", new SaveScratchRequest(oneByteOver))).StatusCode);

        // Missing strokes field -> 400.
        Assert.Equal(HttpStatusCode.BadRequest, (await PutRawJsonAsync(client, "/api/atlas/countries/AT/scratch", "{}")).StatusCode);

        // Invalid country codes -> 400 on both scratch and reveal.
        foreach (var badCode in new[] { "XX", "123", "A", "AUT" })
        {
            Assert.Equal(HttpStatusCode.BadRequest, (await client.PutAsJsonAsync($"/api/atlas/countries/{badCode}/scratch", new SaveScratchRequest("[]"))).StatusCode);
            Assert.Equal(HttpStatusCode.BadRequest, (await client.PostAsync($"/api/atlas/countries/{badCode}/reveal", null)).StatusCode);
        }
    }

    [Fact]
    public async Task TwoMembersOnSameTrip_HaveIndependentScratchState()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        using var app = CreateApp(baseFactory).App;
        var ownerClient = CreateCookieClient(app);
        var editorClient = CreateCookieClient(app);

        await RegisterAndAttachCsrfAsync(ownerClient, "owner@shared.test", "Owner");
        var editor = await RegisterAndAttachCsrfAsync(editorClient, "editor@shared.test", "Editor");

        var trip = await CreateTripWithDayAsync(ownerClient, "Shared Alps", new DateOnly(2026, 4, 1), new DateOnly(2026, 4, 5));
        await CreateStopAsync(ownerClient, trip.Id, trip.Days[0].Id, "Vienna", 48.2082, 16.3738);
        await TestMembers.AddViaInvitationAsync(ownerClient, editorClient, trip.Id, editor.Email, TripRole.Editor);

        // Owner scratches and reveals AT.
        Assert.Equal(HttpStatusCode.NoContent, (await ownerClient.PutAsJsonAsync("/api/atlas/countries/AT/scratch", new SaveScratchRequest("owner-strokes"))).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await ownerClient.PostAsync("/api/atlas/countries/AT/reveal", null)).StatusCode);

        // Editor still sees AT under foil with no strokes and atlasWaiting == 1.
        var editorAtlas = (await (await editorClient.GetAsync("/api/atlas")).Content.ReadFromJsonAsync<AtlasResponseDto>(JsonOptions))!;
        var editorAt = Assert.Single(editorAtlas.Countries);
        Assert.Equal("AT", editorAt.Code);
        Assert.Equal(AtlasCountryState.UnderFoil, editorAt.State);
        Assert.Null(editorAt.Strokes);

        var editorMe = (await (await editorClient.GetAsync("/api/auth/me")).Content.ReadFromJsonAsync<UserMeDto>(JsonOptions))!;
        Assert.Equal(1, editorMe.AtlasWaiting);

        // Editor saves their own strokes; Owner remains Scratched.
        Assert.Equal(HttpStatusCode.NoContent, (await editorClient.PutAsJsonAsync("/api/atlas/countries/AT/scratch", new SaveScratchRequest("editor-strokes"))).StatusCode);

        var ownerAtlas = (await (await ownerClient.GetAsync("/api/atlas")).Content.ReadFromJsonAsync<AtlasResponseDto>(JsonOptions))!;
        Assert.Equal(AtlasCountryState.Scratched, Assert.Single(ownerAtlas.Countries).State);

        var editorAtlas2 = (await (await editorClient.GetAsync("/api/atlas")).Content.ReadFromJsonAsync<AtlasResponseDto>(JsonOptions))!;
        Assert.Equal("editor-strokes", Assert.Single(editorAtlas2.Countries).Strokes);
    }

    [Fact]
    public async Task CountryLostAndRegained_PreservesPriorScratchState()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        using var app = CreateApp(baseFactory).App;
        var ownerClient = CreateCookieClient(app);
        var memberClient = CreateCookieClient(app);

        await RegisterAndAttachCsrfAsync(ownerClient, "owner@regain.test", "Owner");
        var member = await RegisterAndAttachCsrfAsync(memberClient, "member@regain.test", "Member");

        var trip1 = await CreateTripWithDayAsync(ownerClient, "Trip 1", new DateOnly(2026, 2, 1), new DateOnly(2026, 2, 5));
        await CreateStopAsync(ownerClient, trip1.Id, trip1.Days[0].Id, "Vienna", 48.2082, 16.3738);
        await CreateStopAsync(ownerClient, trip1.Id, trip1.Days[0].Id, "Rome", 41.9028, 12.4964);
        await TestMembers.AddViaInvitationAsync(ownerClient, memberClient, trip1.Id, member.Email, TripRole.Editor);

        // Member partially scratches AT and fully reveals IT.
        Assert.Equal(HttpStatusCode.NoContent, (await memberClient.PutAsJsonAsync("/api/atlas/countries/AT/scratch", new SaveScratchRequest("half-done"))).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await memberClient.PostAsync("/api/atlas/countries/IT/reveal", null)).StatusCode);

        // Remove member from trip1 -> countries disappear from member's atlas.
        (await ownerClient.DeleteAsync($"/api/trips/{trip1.Id}/members/{member.Id}")).EnsureSuccessStatusCode();
        var emptyAtlas = (await (await memberClient.GetAsync("/api/atlas")).Content.ReadFromJsonAsync<AtlasResponseDto>(JsonOptions))!;
        Assert.Empty(emptyAtlas.Countries);
        Assert.Equal(0, emptyAtlas.ScratchedCount);
        Assert.Equal(0, emptyAtlas.UnderFoilCount);

        // Member joins a new past trip with AT and IT -> prior scratch rows are restored.
        var trip2 = await CreateTripWithDayAsync(ownerClient, "Trip 2", new DateOnly(2026, 3, 1), new DateOnly(2026, 3, 5));
        await CreateStopAsync(ownerClient, trip2.Id, trip2.Days[0].Id, "Salzburg", 47.8095, 13.0550);
        await CreateStopAsync(ownerClient, trip2.Id, trip2.Days[0].Id, "Milan", 45.4642, 9.1900);
        await TestMembers.AddViaInvitationAsync(ownerClient, memberClient, trip2.Id, member.Email, TripRole.Editor);

        var restored = (await (await memberClient.GetAsync("/api/atlas")).Content.ReadFromJsonAsync<AtlasResponseDto>(JsonOptions))!;
        Assert.Equal(1, restored.UnderFoilCount);
        Assert.Equal(1, restored.ScratchedCount);

        var at = restored.Countries.Single(c => c.Code == "AT");
        Assert.Equal(AtlasCountryState.UnderFoil, at.State);
        Assert.Equal("half-done", at.Strokes);
        Assert.Equal(trip2.Id, at.FirstVisit!.TripId);

        var it = restored.Countries.Single(c => c.Code == "IT");
        Assert.Equal(AtlasCountryState.Scratched, it.State);
        Assert.Null(it.Strokes);
        Assert.Equal(trip2.Id, it.FirstVisit!.TripId);
    }

    [Fact]
    public async Task ZipImport_RecomputesCountryCode_AndShareAndExportLeakNothing()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        using var app = CreateApp(baseFactory).App;
        var ownerClient = CreateCookieClient(app);
        var importerClient = CreateCookieClient(app);
        var anonClient = CreateCookieClient(app);

        await RegisterAndAttachCsrfAsync(ownerClient, "owner@zip.test", "Owner");
        await RegisterAndAttachCsrfAsync(importerClient, "importer@zip.test", "Importer");

        var trip = await CreateTripWithDayAsync(ownerClient, "Vienna Export", new DateOnly(2026, 4, 1), new DateOnly(2026, 4, 3));
        await CreateStopAsync(ownerClient, trip.Id, trip.Days[0].Id, "Vienna", 48.2082, 16.3738);
        Assert.Equal(HttpStatusCode.NoContent, (await ownerClient.PostAsync("/api/atlas/countries/AT/reveal", null)).StatusCode);

        // TripDetailDto leaks nothing.
        var detailJson = await (await ownerClient.GetAsync($"/api/trips/{trip.Id}")).Content.ReadAsStringAsync();
        Assert.DoesNotContain("countryCode", detailJson, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("countryScratch", detailJson, StringComparison.OrdinalIgnoreCase);

        // ShareProjection leaks nothing.
        var shareResp = await ownerClient.PostAsJsonAsync(
            $"/api/trips/{trip.Id}/shares",
            new CreateShareLinkRequest("Public", ShareScopeType.FullTrip, [], [], false, false, null));
        shareResp.EnsureSuccessStatusCode();
        var share = (await shareResp.Content.ReadFromJsonAsync<ShareLinkDto>(JsonOptions))!;
        var sharedJson = await (await anonClient.GetAsync($"/api/shares/{share.Token}")).Content.ReadAsStringAsync();
        Assert.DoesNotContain("countryCode", sharedJson, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("countryScratch", sharedJson, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("atlasWaiting", sharedJson, StringComparison.OrdinalIgnoreCase);

        // Export ZIP leaks nothing.
        var exportResp = await ownerClient.GetAsync($"/api/trips/{trip.Id}/export");
        exportResp.EnsureSuccessStatusCode();
        var zipBytes = await exportResp.Content.ReadAsByteArrayAsync();

        using (var zipStream = new MemoryStream(zipBytes))
        using (var archive = new ZipArchive(zipStream, ZipArchiveMode.Read))
        {
            var tripJsonEntry = archive.GetEntry("trip.json");
            Assert.NotNull(tripJsonEntry);
            using var reader = new StreamReader(tripJsonEntry!.Open(), Encoding.UTF8);
            var exportedJson = await reader.ReadToEndAsync();
            Assert.DoesNotContain("countryCode", exportedJson, StringComparison.OrdinalIgnoreCase);
            Assert.DoesNotContain("countryScratch", exportedJson, StringComparison.OrdinalIgnoreCase);
            Assert.DoesNotContain("atlasWaiting", exportedJson, StringComparison.OrdinalIgnoreCase);
        }

        // Import ZIP as a different user -> recomputes CountryCode = AT on imported stop.
        using var form = new MultipartFormDataContent();
        var fileContent = new ByteArrayContent(zipBytes);
        fileContent.Headers.ContentType = new MediaTypeHeaderValue("application/zip");
        form.Add(fileContent, "file", "trip.zip");

        var importResp = await importerClient.PostAsync("/api/trips/import", form);
        Assert.Equal(HttpStatusCode.Created, importResp.StatusCode);
        var imported = (await importResp.Content.ReadFromJsonAsync<TripDetailDto>(JsonOptions))!;
        var importedStopId = imported.Days.SelectMany(d => d.Stops).Single().Id;

        using (var scope = app.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<WegmarkerlDbContext>();
            var dbStop = await db.TripStops.AsNoTracking().SingleAsync(s => s.Id == importedStopId);
            Assert.Equal("AT", dbStop.CountryCode);
        }

        var importerAtlas = (await (await importerClient.GetAsync("/api/atlas")).Content.ReadFromJsonAsync<AtlasResponseDto>(JsonOptions))!;
        var importedAt = Assert.Single(importerAtlas.Countries);
        Assert.Equal("AT", importedAt.Code);
        Assert.Equal(AtlasCountryState.UnderFoil, importedAt.State);
    }

    [Fact]
    public async Task Viewer_HasOwnAtlasAndCanScratchAndReveal()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        using var app = CreateApp(baseFactory).App;
        var ownerClient = CreateCookieClient(app);
        var viewerClient = CreateCookieClient(app);

        await RegisterAndAttachCsrfAsync(ownerClient, "owner@viewer.test", "Owner");
        var viewer = await RegisterAndAttachCsrfAsync(viewerClient, "viewer@viewer.test", "Viewer");

        var trip = await CreateTripWithDayAsync(ownerClient, "Viewer Trip", new DateOnly(2026, 3, 1), new DateOnly(2026, 3, 4));
        await CreateStopAsync(ownerClient, trip.Id, trip.Days[0].Id, "Vienna", 48.2082, 16.3738);
        await TestMembers.AddViaInvitationAsync(ownerClient, viewerClient, trip.Id, viewer.Email, TripRole.Viewer);

        // Viewer sees AT under foil and atlasWaiting == 1.
        var viewerMeBefore = (await (await viewerClient.GetAsync("/api/auth/me")).Content.ReadFromJsonAsync<UserMeDto>(JsonOptions))!;
        Assert.Equal(1, viewerMeBefore.AtlasWaiting);

        var viewerAtlas = (await (await viewerClient.GetAsync("/api/atlas")).Content.ReadFromJsonAsync<AtlasResponseDto>(JsonOptions))!;
        Assert.Equal(AtlasCountryState.UnderFoil, Assert.Single(viewerAtlas.Countries).State);

        // Viewer can scratch and reveal their own atlas country.
        Assert.Equal(HttpStatusCode.NoContent, (await viewerClient.PutAsJsonAsync("/api/atlas/countries/AT/scratch", new SaveScratchRequest("viewer-strokes"))).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await viewerClient.PostAsync("/api/atlas/countries/AT/reveal", null)).StatusCode);

        var viewerMeAfter = (await (await viewerClient.GetAsync("/api/auth/me")).Content.ReadFromJsonAsync<UserMeDto>(JsonOptions))!;
        Assert.Equal(0, viewerMeAfter.AtlasWaiting);

        // Owner's own atlas is unaffected.
        var ownerAtlas = (await (await ownerClient.GetAsync("/api/atlas")).Content.ReadFromJsonAsync<AtlasResponseDto>(JsonOptions))!;
        Assert.Equal(AtlasCountryState.UnderFoil, Assert.Single(ownerAtlas.Countries).State);
    }

    [Fact]
    public async Task Backfill_WhenMarkerVersionIsOlder_RecomputesStaleCountryCodes()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        using var app = CreateApp(baseFactory).App;
        var client = CreateCookieClient(app);

        await RegisterAndAttachCsrfAsync(client, "upgrade@atlas.test", "Upgrade");
        var trip = await CreateTripWithDayAsync(client, "Dataset Upgrade", new DateOnly(2025, 6, 1), new DateOnly(2025, 6, 5));
        var dayId = trip.Days[0].Id;

        var vaticanId = Guid.NewGuid();
        var elPasoId = Guid.NewGuid();
        var viennaId = Guid.NewGuid();

        using (var scope = app.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<WegmarkerlDbContext>();
            var marker = await db.AppSettings
                .FirstOrDefaultAsync(s => s.Key == CountryCodeBackfillService.BackfillSettingKey);
            if (marker is not null)
            {
                marker.Value = "1";
            }
            else
            {
                db.AppSettings.Add(new AppSetting
                {
                    Key = CountryCodeBackfillService.BackfillSettingKey,
                    Value = "1",
                    IsSecret = false,
                    UpdatedAt = DateTimeOffset.UtcNow
                });
            }

            db.TripStops.AddRange(
                new TripStop { Id = vaticanId, TripDayId = dayId, SortOrder = 1, Title = "St Peter's", Latitude = 41.9022, Longitude = 12.4539, CountryCode = "IT", RowVersion = 1 },
                new TripStop { Id = elPasoId, TripDayId = dayId, SortOrder = 2, Title = "El Paso", Latitude = 31.762, Longitude = -106.485, CountryCode = "MX", RowVersion = 1 },
                new TripStop { Id = viennaId, TripDayId = dayId, SortOrder = 3, Title = "Vienna", Latitude = 48.2082, Longitude = 16.3738, CountryCode = "AT", RowVersion = 1 });
            await db.SaveChangesAsync();
        }

        using (var scope = app.Services.CreateScope())
        {
            var backfill = scope.ServiceProvider.GetRequiredService<CountryCodeBackfillService>();
            var updated = await backfill.RunAsync();
            Assert.Equal(2, updated);

            var db = scope.ServiceProvider.GetRequiredService<WegmarkerlDbContext>();
            Assert.Equal("VA", (await db.TripStops.AsNoTracking().SingleAsync(s => s.Id == vaticanId)).CountryCode);
            Assert.Equal("US", (await db.TripStops.AsNoTracking().SingleAsync(s => s.Id == elPasoId)).CountryCode);
            Assert.Equal("AT", (await db.TripStops.AsNoTracking().SingleAsync(s => s.Id == viennaId)).CountryCode);

            var marker = await db.AppSettings.AsNoTracking()
                .SingleAsync(s => s.Key == CountryCodeBackfillService.BackfillSettingKey);
            Assert.Equal(CountryCodeBackfillService.CurrentVersion, marker.Value);
        }
    }

    [Fact]
    public async Task ConcurrentReveal_IsIdempotent_WithoutServerErrors()
    {
        var tempDbPath = Path.Combine(Path.GetTempPath(), $"wegmarkerl-atlas-reveal-race-{Guid.NewGuid():N}.db");
        var connStr = $"Data Source={tempDbPath};Default Timeout=5";
        try
        {
            using var baseFactory = new WegmarkerlWebApplicationFactory();
            using var app = CreateApp(baseFactory).App.WithWebHostBuilder(builder =>
                builder.ConfigureServices(services =>
                {
                    services.RemoveAll<DbContextOptions<WegmarkerlDbContext>>();
                    services.AddDbContext<WegmarkerlDbContext>(options =>
                        options.UseSqlite(connStr, o => o.UseQuerySplittingBehavior(QuerySplittingBehavior.SplitQuery)));
                }));

            var client = CreateCookieClient(app);

            await RegisterAndAttachCsrfAsync(client, "race@atlas.test", "Race");
            var past = await CreateTripWithDayAsync(client, "Austria", new DateOnly(2026, 5, 1), new DateOnly(2026, 5, 2));
            await CreateStopAsync(client, past.Id, past.Days[0].Id, "Vienna", 48.2082, 16.3738);

            using (var scope = app.Services.CreateScope())
            {
                var db = scope.ServiceProvider.GetRequiredService<WegmarkerlDbContext>();
                await db.Database.ExecuteSqlRawAsync("PRAGMA journal_mode=WAL;");
            }

            var responses = await Task.WhenAll(
                Enumerable.Range(0, 6).Select(_ => client.PostAsync("/api/atlas/countries/AT/reveal", null)));

            Assert.All(responses, r => Assert.Equal(HttpStatusCode.NoContent, r.StatusCode));

            var atlas = (await (await client.GetAsync("/api/atlas")).Content.ReadFromJsonAsync<AtlasResponseDto>(JsonOptions))!;
            var at = Assert.Single(atlas.Countries);
            Assert.Equal(AtlasCountryState.Scratched, at.State);
            Assert.Null(at.Strokes);
        }
        finally
        {
            Microsoft.Data.Sqlite.SqliteConnection.ClearAllPools();
            foreach (var suffix in new[] { "", "-wal", "-shm" })
            {
                var file = tempDbPath + suffix;
                if (File.Exists(file))
                {
                    try { File.Delete(file); } catch { }
                }
            }
        }
    }

    [Fact]
    public async Task GetAtlas_Routes_ReturnsOnlyOverTripsInItineraryOrder_AndExcludesIncompleteOrPrivateStops()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        var (app, _) = CreateApp(baseFactory, new DateTimeOffset(2026, 6, 15, 12, 0, 0, TimeSpan.Zero));
        using var _app = app;

        var aliceClient = CreateCookieClient(app);
        await RegisterAndAttachCsrfAsync(aliceClient, "routes-alice@atlas.test", "Alice");

        var bobClient = CreateCookieClient(app);
        await RegisterAndAttachCsrfAsync(bobClient, "routes-bob@atlas.test", "Bob");

        // Bob's over trip must never appear in Alice's routes.
        var bobTrip = await CreateTripWithDayAsync(bobClient, "Bob Over", new DateOnly(2026, 3, 1), new DateOnly(2026, 3, 3));
        await CreateStopAsync(bobClient, bobTrip.Id, bobTrip.Days[0].Id, "Zurich", 47.3769, 8.5417);

        // Alice's May over trip (created before April trip to test chronological trip ordering).
        var mayTrip = await CreateTripWithDayAsync(aliceClient, "Alpine Loop", new DateOnly(2026, 5, 10), new DateOnly(2026, 5, 12));
        var day2Id = mayTrip.Days[0].Id;

        // Insert Day 1 before Day 2 so Day 1 has lower SortOrder despite being created later.
        var insertDay1Resp = await aliceClient.PostAsJsonAsync(
            $"/api/trips/{mayTrip.Id}/days",
            new CreateDayRequest(TripDayKind.Day, new DateOnly(2026, 5, 10), "Day 1", 0));
        insertDay1Resp.EnsureSuccessStatusCode();
        var mayDetail = (await (await aliceClient.GetAsync($"/api/trips/{mayTrip.Id}")).Content.ReadFromJsonAsync<TripDetailDto>(JsonOptions))!;
        var day1Id = mayDetail.Days.OrderBy(d => d.SortOrder).First().Id;
        Assert.NotEqual(day1Id, day2Id);

        // On Day 1: create Salzburg first, then insert Vienna at index 0, plus coordinate-less and ocean stops.
        await CreateStopAsync(aliceClient, mayTrip.Id, day1Id, "Salzburg", 47.8095, 13.0550);
        var viennaResp = await aliceClient.PostAsJsonAsync(
            $"/api/trips/{mayTrip.Id}/days/{day1Id}/stops",
            new CreateStopRequest("Vienna", null, 0, null, null, 48.2082, 16.3738, null, null, null, null, null, false));
        viennaResp.EnsureSuccessStatusCode();
        await CreateStopAsync(aliceClient, mayTrip.Id, day1Id, "No Coords", null, null);
        await CreateStopAsync(aliceClient, mayTrip.Id, day1Id, "Null Island Ocean", 0.0, 0.0);

        // Also seed a legacy/corrupt stop that has CountryCode without coordinates; it must be excluded from routes.
        using (var scope = app.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<WegmarkerlDbContext>();
            db.TripStops.Add(new TripStop
            {
                Id = Guid.NewGuid(),
                TripDayId = day1Id,
                SortOrder = 99,
                Title = "Code Without LatLon",
                Latitude = null,
                Longitude = null,
                CountryCode = "AT",
                RowVersion = 1
            });
            await db.SaveChangesAsync();
        }

        // On Day 2: Munich (DE) then Innsbruck (AT).
        await CreateStopAsync(aliceClient, mayTrip.Id, day2Id, "Munich", 48.1351, 11.5820);
        await CreateStopAsync(aliceClient, mayTrip.Id, day2Id, "Innsbruck", 47.2692, 11.4041);

        // Alice's earlier April over trip (created second, should appear first in routes).
        var aprilTrip = await CreateTripWithDayAsync(aliceClient, "Rome Spring", new DateOnly(2026, 4, 1), new DateOnly(2026, 4, 3));
        await CreateStopAsync(aliceClient, aprilTrip.Id, aprilTrip.Days[0].Id, "Rome", 41.9028, 12.4964);

        // Over trip with zero stops having coordinates + country code must be omitted from routes.
        var emptyOverTrip = await CreateTripWithDayAsync(aliceClient, "Notes Only", new DateOnly(2026, 2, 1), new DateOnly(2026, 2, 2));
        await CreateStopAsync(aliceClient, emptyOverTrip.Id, emptyOverTrip.Days[0].Id, "Idea", null, null);
        await CreateStopAsync(aliceClient, emptyOverTrip.Id, emptyOverTrip.Days[0].Id, "Open Ocean", 0.0, 0.0);

        // Current (started yesterday, ends today) includes its unlocked stops; future and undated trips never appear in routes.
        var currentTrip = await CreateTripWithDayAsync(aliceClient, "Current", new DateOnly(2026, 6, 14), new DateOnly(2026, 6, 15));
        await CreateStopAsync(aliceClient, currentTrip.Id, currentTrip.Days[0].Id, "Berlin", 52.52, 13.405);

        var futureTrip = await CreateTripWithDayAsync(aliceClient, "Future", new DateOnly(2026, 9, 1), new DateOnly(2026, 9, 5));
        await CreateStopAsync(aliceClient, futureTrip.Id, futureTrip.Days[0].Id, "Paris", 48.8566, 2.3522);

        var undatedTrip = await CreateTripWithDayAsync(aliceClient, "Undated", null, null);
        await CreateStopAsync(aliceClient, undatedTrip.Id, undatedTrip.Days[0].Id, "Oslo", 59.9139, 10.7522);

        var resp = await aliceClient.GetAsync("/api/atlas");
        Assert.Equal(HttpStatusCode.OK, resp.StatusCode);
        var atlas = (await resp.Content.ReadFromJsonAsync<AtlasResponseDto>(JsonOptions))!;

        Assert.Equal(3, atlas.Routes.Count);
        Assert.Equal(aprilTrip.Id, atlas.Routes[0].TripId);
        Assert.Equal(mayTrip.Id, atlas.Routes[1].TripId);
        Assert.Equal(currentTrip.Id, atlas.Routes[2].TripId);
        Assert.Equal("DE", Assert.Single(atlas.Routes[2].Stops).CountryCode);

        var romeStop = Assert.Single(atlas.Routes[0].Stops);
        Assert.Equal(41.9028, romeStop.Latitude, 4);
        Assert.Equal(12.4964, romeStop.Longitude, 4);
        Assert.Equal("IT", romeStop.CountryCode);

        var mayStops = atlas.Routes[1].Stops;
        Assert.Equal(4, mayStops.Count);
        // Day 1: Vienna (inserted at index 0), then Salzburg
        Assert.Equal((48.2082, 16.3738, "AT"), (Math.Round(mayStops[0].Latitude, 4), Math.Round(mayStops[0].Longitude, 4), mayStops[0].CountryCode));
        Assert.Equal((47.8095, 13.0550, "AT"), (Math.Round(mayStops[1].Latitude, 4), Math.Round(mayStops[1].Longitude, 4), mayStops[1].CountryCode));
        // Day 2: Munich, then Innsbruck
        Assert.Equal((48.1351, 11.5820, "DE"), (Math.Round(mayStops[2].Latitude, 4), Math.Round(mayStops[2].Longitude, 4), mayStops[2].CountryCode));
        Assert.Equal((47.2692, 11.4041, "AT"), (Math.Round(mayStops[3].Latitude, 4), Math.Round(mayStops[3].Longitude, 4), mayStops[3].CountryCode));
    }
}
