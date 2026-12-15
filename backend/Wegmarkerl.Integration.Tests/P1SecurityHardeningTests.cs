using System.IO.Compression;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Wegmarkerl.API.Json;
using Wegmarkerl.Businesslogic.Helpers;
using Wegmarkerl.Businesslogic.Interfaces;
using Wegmarkerl.Businesslogic.Services;
using Wegmarkerl.DataAccess.Interfaces;
using Wegmarkerl.Entities;
using Wegmarkerl.Entities.DTOs;
using Wegmarkerl.Entities.Enums;
using Wegmarkerl.Entities.Helpers;
using Wegmarkerl.DataAccess.Persistence;
using Xunit;

namespace Wegmarkerl.Integration.Tests;

public sealed class P1SecurityHardeningTests
{
    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        Converters = { new JsonStringEnumConverter(), new TimeOnlyJsonConverter() }
    };

    private static readonly byte[] MinimalPng =
    [
        0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A,
        0x00, 0x00, 0x00, 0x0D, 0x49, 0x48, 0x44, 0x52,
        0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
        0x08, 0x02, 0x00, 0x00, 0x00, 0x90, 0x77, 0x53,
        0xDE, 0x00, 0x00, 0x00, 0x0C, 0x49, 0x44, 0x41,
        0x54, 0x08, 0xD7, 0x63, 0xF8, 0xCF, 0xC0, 0x00,
        0x00, 0x03, 0x01, 0x01, 0x00, 0x18, 0xDD, 0x8D,
        0xB0, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4E,
        0x44, 0xAE, 0x42, 0x60, 0x82
    ];

    private static async Task<UserMeDto> RegisterAndAttachCsrfAsync(
        HttpClient client,
        string email,
        string displayName,
        string password = "Password123!")
    {
        var resp = await client.PostAsJsonAsync("/api/auth/register", new RegisterRequest(email, displayName, password, SetupToken: TestSetup.Token));
        Assert.Equal(HttpStatusCode.Created, resp.StatusCode);
        var me = await resp.Content.ReadFromJsonAsync<UserMeDto>(JsonOptions);
        Assert.NotNull(me);
        client.DefaultRequestHeaders.Remove("X-CSRF-Token");
        client.DefaultRequestHeaders.Add("X-CSRF-Token", me!.CsrfToken);
        return me;
    }

    private static async Task<TripDetailDto> CreateTripAsync(HttpClient client, string title = "P1 Trip")
    {
        var resp = await client.PostAsJsonAsync(
            "/api/trips",
            new CreateTripRequest(title, "Desc", new DateOnly(2026, 7, 1), new DateOnly(2026, 7, 2), false));
        Assert.Equal(HttpStatusCode.Created, resp.StatusCode);
        var trip = await resp.Content.ReadFromJsonAsync<TripDetailDto>(JsonOptions);
        Assert.NotNull(trip);
        return trip!;
    }

    private static async Task<AttachmentDto> UploadPngAttachmentAsync(
        HttpClient client,
        Guid tripId,
        AttachmentOwnerType ownerType,
        Guid ownerId,
        string fileName = "photo.png")
    {
        using var form = new MultipartFormDataContent();
        form.Add(new StringContent(ownerType.ToString()), "ownerType");
        form.Add(new StringContent(ownerId.ToString()), "ownerId");
        form.Add(new StringContent(AttachmentKind.Image.ToString()), "kind");
        form.Add(new StringContent("Photo"), "label");

        var content = new ByteArrayContent(MinimalPng);
        content.Headers.ContentType = new MediaTypeHeaderValue("image/png");
        form.Add(content, "file", fileName);

        var resp = await client.PostAsync($"/api/trips/{tripId}/attachments", form);
        Assert.Equal(HttpStatusCode.Created, resp.StatusCode);
        var att = await resp.Content.ReadFromJsonAsync<AttachmentDto>(JsonOptions);
        Assert.NotNull(att);
        return att!;
    }

    [Fact]
    public async Task StreamingExportAndBackup_SanitizesZipSlip_IncludesCompleteManifestAndMissingFiles_AndImportRejectsCrossDayLegs()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var admin = factory.CreateCookieClient();
        var adminUser = await RegisterAndAttachCsrfAsync(admin, "backup-p1@wegmarkerl.test", "Backup Admin");

        var trip = await CreateTripAsync(admin, "Backup Trip");
        var att = await UploadPngAttachmentAsync(admin, trip.Id, AttachmentOwnerType.Trip, trip.Id, "cover.png");
        var missingAtt = await UploadPngAttachmentAsync(admin, trip.Id, AttachmentOwnerType.Trip, trip.Id, "missing.png");

        string missingStorageKey;
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<WegmarkerlDbContext>();
            var storage = scope.ServiceProvider.GetRequiredService<IFileStorage>();

            var dbTrip = await db.Trips.SingleAsync(t => t.Id == trip.Id);
            dbTrip.CoverAttachmentId = att.Id;

            var dbAtt = await db.Attachments.SingleAsync(a => a.Id == att.Id);
            dbAtt.FileName = "..\\..\\evil.txt";

            var dbMissing = await db.Attachments.SingleAsync(a => a.Id == missingAtt.Id);
            missingStorageKey = dbMissing.StorageKey!;

            db.ExternalLogins.Add(new ExternalLogin
            {
                Id = Guid.NewGuid(),
                UserId = adminUser.Id,
                Provider = "oidc",
                Issuer = "https://idp.example.test/realms/main",
                Subject = "sub-backup-1",
                Email = adminUser.Email,
                CreatedAt = DateTimeOffset.UtcNow
            });

            await db.SaveChangesAsync();
            await storage.DeleteAsync(missingStorageKey);
        }

        var exportResp = await admin.GetAsync($"/api/trips/{trip.Id}/export");
        Assert.Equal(HttpStatusCode.OK, exportResp.StatusCode);
        await using (var zipStream = await exportResp.Content.ReadAsStreamAsync())
        using (var archive = new ZipArchive(zipStream, ZipArchiveMode.Read))
        {
            var entryNames = archive.Entries.Select(e => e.FullName).ToList();
            Assert.All(entryNames, name =>
            {
                Assert.DoesNotContain("..", name);
                Assert.DoesNotContain("\\", name);
            });
            Assert.Contains(entryNames, name => name.EndsWith("_evil.txt", StringComparison.Ordinal));
        }

        var backupResp = await admin.GetAsync("/api/admin/backup");
        Assert.Equal(HttpStatusCode.OK, backupResp.StatusCode);
        await using (var backupStream = await backupResp.Content.ReadAsStreamAsync())
        using (var backupArchive = new ZipArchive(backupStream, ZipArchiveMode.Read))
        {
            var manifestEntry = backupArchive.GetEntry("backup.json");
            Assert.NotNull(manifestEntry);

            await using var entryStream = manifestEntry!.Open();
            using var doc = await JsonDocument.ParseAsync(entryStream);
            var root = doc.RootElement;

            var tripMembers = root.GetProperty("tripMembers");
            Assert.True(tripMembers.GetArrayLength() >= 1);
            Assert.Contains(tripMembers.EnumerateArray(), m => m.GetProperty("tripId").GetGuid() == trip.Id);

            var externalLogins = root.GetProperty("externalLogins");
            var login = Assert.Single(externalLogins.EnumerateArray());
            Assert.Equal("https://idp.example.test/realms/main", login.GetProperty("issuer").GetString());

            var exportedTrip = Assert.Single(root.GetProperty("trips").EnumerateArray());
            Assert.Equal(att.Id, exportedTrip.GetProperty("coverAttachmentId").GetGuid());

            var missingFiles = root.GetProperty("missingFiles");
            var missing = Assert.Single(missingFiles.EnumerateArray());
            Assert.Equal(missingAtt.Id, missing.GetProperty("attachmentId").GetGuid());
            Assert.Equal(missingStorageKey, missing.GetProperty("storageKey").GetString());
        }

        var day1Id = Guid.NewGuid();
        var day2Id = Guid.NewGuid();
        var stopDay1Id = Guid.NewGuid();
        var stopDay2Id = Guid.NewGuid();

        var crossDayTripJson = JsonSerializer.Serialize(new
        {
            formatVersion = 1,
            exportedAt = DateTimeOffset.UtcNow,
            trip = new
            {
                id = Guid.NewGuid(),
                title = "Cross-Day Leg Trip",
                days = new object[]
                {
                    new
                    {
                        id = day1Id,
                        kind = "Day",
                        title = "Day 1",
                        sortOrder = 0,
                        stops = new[]
                        {
                            new { id = stopDay1Id, sortOrder = 0, title = "Stop 1" }
                        },
                        legs = new[]
                        {
                            new
                            {
                                id = Guid.NewGuid(),
                                fromStopId = stopDay1Id,
                                toStopId = stopDay2Id, // belongs to Day 2!
                                mode = "Walk",
                                isManualOverride = true,
                                durationMinutes = 10
                            }
                        }
                    },
                    new
                    {
                        id = day2Id,
                        kind = "Day",
                        title = "Day 2",
                        sortOrder = 1,
                        stops = new[]
                        {
                            new { id = stopDay2Id, sortOrder = 0, title = "Stop 2" }
                        },
                        legs = Array.Empty<object>()
                    }
                },
                categories = Array.Empty<object>(),
                attachments = Array.Empty<object>()
            }
        });

        byte[] crossDayZip;
        using (var ms = new MemoryStream())
        {
            using (var zip = new ZipArchive(ms, ZipArchiveMode.Create, leaveOpen: true))
            {
                var entry = zip.CreateEntry("trip.json");
                await using var es = entry.Open();
                await es.WriteAsync(Encoding.UTF8.GetBytes(crossDayTripJson));
            }
            crossDayZip = ms.ToArray();
        }

        using var importForm = new MultipartFormDataContent();
        var zipContent = new ByteArrayContent(crossDayZip);
        zipContent.Headers.ContentType = new MediaTypeHeaderValue("application/zip");
        importForm.Add(zipContent, "file", "cross-day.zip");

        var importResp = await admin.PostAsync("/api/trips/import", importForm);
        Assert.Equal(HttpStatusCode.BadRequest, importResp.StatusCode);
    }

    [Fact]
    public async Task AttachmentLifecycle_DeletesDbAndDiskOnStopDayTripDelete_TruncatesOverlongLinkLabel_AndBlocksEditorShares()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var owner = factory.CreateCookieClient();
        using var editor = factory.CreateCookieClient();

        await RegisterAndAttachCsrfAsync(owner, "att-owner@wegmarkerl.test", "Att Owner");
        await RegisterAndAttachCsrfAsync(editor, "att-editor@wegmarkerl.test", "Att Editor");

        var trip = await CreateTripAsync(owner, "Lifecycle Trip");
        var day1 = trip.Days[0];
        var day2 = trip.Days[1];

        await TestMembers.AddViaInvitationAsync(owner, editor, trip.Id, "att-editor@wegmarkerl.test", TripRole.Editor);

        var ownerShareResp = await owner.PostAsJsonAsync(
            $"/api/trips/{trip.Id}/shares",
            new CreateShareLinkRequest("Owner Share", ShareScopeType.FullTrip, null, null));
        Assert.Equal(HttpStatusCode.Created, ownerShareResp.StatusCode);
        var ownerShare = await ownerShareResp.Content.ReadFromJsonAsync<ShareLinkDto>(JsonOptions);
        Assert.NotNull(ownerShare);

        Assert.Equal(HttpStatusCode.Forbidden, (await editor.PostAsJsonAsync(
            $"/api/trips/{trip.Id}/shares",
            new CreateShareLinkRequest("Editor Share", ShareScopeType.FullTrip, null, null))).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await editor.GetAsync($"/api/trips/{trip.Id}/shares")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await editor.DeleteAsync($"/api/trips/{trip.Id}/shares/{ownerShare!.Id}")).StatusCode);

        // Overlong link URL (>200 chars) auto-truncates the default label instead of 500ing
        var longUrl = "https://example.com/tickets/" + new string('a', 240);
        using (var linkForm = new MultipartFormDataContent())
        {
            linkForm.Add(new StringContent(AttachmentOwnerType.Trip.ToString()), "ownerType");
            linkForm.Add(new StringContent(trip.Id.ToString()), "ownerId");
            linkForm.Add(new StringContent(AttachmentKind.Link.ToString()), "kind");
            linkForm.Add(new StringContent(string.Empty), "label");
            linkForm.Add(new StringContent(longUrl), "externalUrl");

            var linkResp = await owner.PostAsync($"/api/trips/{trip.Id}/attachments", linkForm);
            Assert.Equal(HttpStatusCode.Created, linkResp.StatusCode);
            var linkAtt = await linkResp.Content.ReadFromJsonAsync<AttachmentDto>(JsonOptions);
            Assert.NotNull(linkAtt);
            Assert.True(linkAtt!.Label.Length <= 200);
            Assert.Equal(longUrl, linkAtt.ExternalUrl);
        }

        var stop1Resp = await owner.PostAsJsonAsync(
            $"/api/trips/{trip.Id}/days/{day1.Id}/stops",
            new CreateStopRequest("Stop 1", null, null, null, null, 48.20, 16.37, null, null, null, null, null));
        Assert.Equal(HttpStatusCode.Created, stop1Resp.StatusCode);
        var stop1 = (await stop1Resp.Content.ReadFromJsonAsync<JsonElement>(JsonOptions)).GetProperty("stop").GetProperty("id").GetGuid();

        var stop2Resp = await owner.PostAsJsonAsync(
            $"/api/trips/{trip.Id}/days/{day2.Id}/stops",
            new CreateStopRequest("Stop 2", null, null, null, null, 48.21, 16.38, null, null, null, null, null));
        Assert.Equal(HttpStatusCode.Created, stop2Resp.StatusCode);
        var stop2 = (await stop2Resp.Content.ReadFromJsonAsync<JsonElement>(JsonOptions)).GetProperty("stop").GetProperty("id").GetGuid();

        var stop1Att = await UploadPngAttachmentAsync(owner, trip.Id, AttachmentOwnerType.Stop, stop1, "s1.png");
        var day2Att = await UploadPngAttachmentAsync(owner, trip.Id, AttachmentOwnerType.Day, day2.Id, "d2.png");
        var stop2Att = await UploadPngAttachmentAsync(owner, trip.Id, AttachmentOwnerType.Stop, stop2, "s2.png");
        var tripAtt = await UploadPngAttachmentAsync(owner, trip.Id, AttachmentOwnerType.Trip, trip.Id, "t1.png");

        string stop1Key, day2Key, stop2Key, tripKey;
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<WegmarkerlDbContext>();
            stop1Key = (await db.Attachments.SingleAsync(a => a.Id == stop1Att.Id)).StorageKey!;
            day2Key = (await db.Attachments.SingleAsync(a => a.Id == day2Att.Id)).StorageKey!;
            stop2Key = (await db.Attachments.SingleAsync(a => a.Id == stop2Att.Id)).StorageKey!;
            tripKey = (await db.Attachments.SingleAsync(a => a.Id == tripAtt.Id)).StorageKey!;
        }

        Assert.Equal(HttpStatusCode.OK, (await owner.DeleteAsync($"/api/trips/{trip.Id}/stops/{stop1}")).StatusCode);
        await AssertAttachmentRemovedAsync(factory, stop1Att.Id, stop1Key);

        Assert.Equal(HttpStatusCode.NoContent, (await owner.DeleteAsync($"/api/trips/{trip.Id}/days/{day2.Id}")).StatusCode);
        await AssertAttachmentRemovedAsync(factory, day2Att.Id, day2Key);
        await AssertAttachmentRemovedAsync(factory, stop2Att.Id, stop2Key);

        Assert.Equal(HttpStatusCode.NoContent, (await owner.DeleteAsync($"/api/trips/{trip.Id}")).StatusCode);
        await AssertAttachmentRemovedAsync(factory, tripAtt.Id, tripKey);
    }

    [Fact]
    public async Task LeaveTrip_AndAdminDeleteUser_HandlesOwnershipPromotionAndSoleMemberCleanup()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var admin = factory.CreateCookieClient();
        using var soleOwner = factory.CreateCookieClient();
        using var editor = factory.CreateCookieClient();
        using var viewer = factory.CreateCookieClient();

        await RegisterAndAttachCsrfAsync(admin, "sec28-admin@wegmarkerl.test", "Admin");
        var ownerUser = await RegisterAndAttachCsrfAsync(soleOwner, "sec28-owner@wegmarkerl.test", "Sole Owner");
        var editorUser = await RegisterAndAttachCsrfAsync(editor, "sec28-editor@wegmarkerl.test", "Editor");
        await RegisterAndAttachCsrfAsync(viewer, "sec28-viewer@wegmarkerl.test", "Viewer");

        var sharedTrip = await CreateTripAsync(soleOwner, "Shared Trip");
        await TestMembers.AddViaInvitationAsync(soleOwner, editor, sharedTrip.Id, "sec28-editor@wegmarkerl.test", TripRole.Editor);
        await TestMembers.AddViaInvitationAsync(soleOwner, viewer, sharedTrip.Id, "sec28-viewer@wegmarkerl.test", TripRole.Viewer);

        Assert.Equal(HttpStatusCode.BadRequest, (await soleOwner.PostAsync($"/api/trips/{sharedTrip.Id}/leave", null)).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await viewer.PostAsync($"/api/trips/{sharedTrip.Id}/leave", null)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await viewer.GetAsync($"/api/trips/{sharedTrip.Id}")).StatusCode);

        await TestMembers.AddViaInvitationAsync(soleOwner, viewer, sharedTrip.Id, "sec28-viewer@wegmarkerl.test", TripRole.Viewer);

        var soloTrip = await CreateTripAsync(soleOwner, "Solo Trip");
        var soloAtt = await UploadPngAttachmentAsync(soleOwner, soloTrip.Id, AttachmentOwnerType.Trip, soloTrip.Id, "solo.png");
        string soloStorageKey;
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<WegmarkerlDbContext>();
            soloStorageKey = (await db.Attachments.SingleAsync(a => a.Id == soloAtt.Id)).StorageKey!;
        }

        var deleteResp = await admin.DeleteAsync($"/api/admin/users/{ownerUser.Id}");
        Assert.Equal(HttpStatusCode.NoContent, deleteResp.StatusCode);

        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<WegmarkerlDbContext>();
            var storage = scope.ServiceProvider.GetRequiredService<IFileStorage>();

            // Editor (highest remaining role over Viewer) was promoted to Owner on sharedTrip
            var promotedMember = await db.TripMembers.SingleAsync(m => m.TripId == sharedTrip.Id && m.UserId == editorUser.Id);
            Assert.Equal(TripRole.Owner, promotedMember.Role);

            Assert.False(await db.Trips.AnyAsync(t => t.Id == soloTrip.Id));
            Assert.False(await db.Attachments.AnyAsync(a => a.Id == soloAtt.Id));
            await Assert.ThrowsAsync<FileNotFoundException>(() => storage.OpenReadAsync(soloStorageKey));
        }

        using var extraEditor = factory.CreateCookieClient();
        await RegisterAndAttachCsrfAsync(extraEditor, "sec28-editor2@wegmarkerl.test", "Editor 2");
        await TestMembers.AddViaInvitationAsync(editor, extraEditor, sharedTrip.Id, "sec28-editor2@wegmarkerl.test", TripRole.Editor);
        Assert.Equal(HttpStatusCode.NoContent, (await extraEditor.PostAsync($"/api/trips/{sharedTrip.Id}/leave", null)).StatusCode);
    }

    [Fact]
    public async Task CreateStop_OutOfBoundsLatitudeOrLongitude_Returns400()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var client = factory.CreateCookieClient();
        await RegisterAndAttachCsrfAsync(client, "coords@wegmarkerl.test", "Coords User");

        var trip = await CreateTripAsync(client, "Coords Trip");
        var dayId = trip.Days[0].Id;

        var badLatResp = await client.PostAsJsonAsync(
            $"/api/trips/{trip.Id}/days/{dayId}/stops",
            new CreateStopRequest("Bad Lat", null, null, null, null, Latitude: 95.0, Longitude: 16.37, null, null, null, null, null));
        Assert.Equal(HttpStatusCode.BadRequest, badLatResp.StatusCode);

        var badLngResp = await client.PostAsJsonAsync(
            $"/api/trips/{trip.Id}/days/{dayId}/stops",
            new CreateStopRequest("Bad Lng", null, null, null, null, Latitude: 48.20, Longitude: 200.0, null, null, null, null, null));
        Assert.Equal(HttpStatusCode.BadRequest, badLngResp.StatusCode);
    }

    [Fact]
    public async Task RateLimiters_MapTileCacheHeaders_AndGeocodingQueryLengthCap_WorkAsHardened()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        using var factory = baseFactory.WithWebHostBuilder(builder =>
        {
            builder.UseSetting("RateLimiting:RoutingPermitLimit", "2");
            builder.UseSetting("RateLimiting:WeatherPermitLimit", "2");
        });

        using var client = factory.CreateClient(new Microsoft.AspNetCore.Mvc.Testing.WebApplicationFactoryClientOptions
        {
            AllowAutoRedirect = false,
            HandleCookies = true
        });
        await RegisterAndAttachCsrfAsync(client, "limits@wegmarkerl.test", "Limits User");

        var trip = await CreateTripAsync(client, "Rate Limit Trip");
        var dayId = trip.Days[0].Id;

        var s1 = await client.PostAsJsonAsync(
            $"/api/trips/{trip.Id}/days/{dayId}/stops",
            new CreateStopRequest("A", null, null, null, null, 48.20, 16.37, null, null, null, null, null));
        Assert.Equal(HttpStatusCode.Created, s1.StatusCode);
        var s2 = await client.PostAsJsonAsync(
            $"/api/trips/{trip.Id}/days/{dayId}/stops",
            new CreateStopRequest("B", null, null, null, null, 48.21, 16.38, null, null, null, null, null));
        Assert.Equal(HttpStatusCode.Created, s2.StatusCode);

        var detail = await client.GetFromJsonAsync<TripDetailDto>($"/api/trips/{trip.Id}", JsonOptions);
        var legId = detail!.Days[0].Legs[0].Id;

        // Routing limiter (limit = 2 across PUT /legs and POST /recalculate-legs)
        var legUpdate = new UpdateLegRequest(TravelMode.Walk, true, 12, 900, null, null, null, null, null, null);
        Assert.Equal(HttpStatusCode.OK, (await client.PutAsJsonAsync($"/api/trips/{trip.Id}/legs/{legId}", legUpdate)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await client.PostAsync($"/api/trips/{trip.Id}/days/{dayId}/recalculate-legs", null)).StatusCode);
        Assert.Equal(HttpStatusCode.TooManyRequests, (await client.PutAsJsonAsync($"/api/trips/{trip.Id}/legs/{legId}", legUpdate)).StatusCode);
        Assert.Equal(HttpStatusCode.TooManyRequests, (await client.PostAsync($"/api/trips/{trip.Id}/days/{dayId}/recalculate-legs", null)).StatusCode);

        // Weather limiter (limit = 2)
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync($"/api/trips/{trip.Id}/days/{dayId}/weather")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync($"/api/trips/{trip.Id}/days/{dayId}/weather")).StatusCode);
        Assert.Equal(HttpStatusCode.TooManyRequests, (await client.GetAsync($"/api/trips/{trip.Id}/days/{dayId}/weather")).StatusCode);

        // /api/map/tiles returns Cache-Control: private + Vary: Cookie
        var adminSettings = await GoogleMapsSettingsTests.GetSettingsAsync(client);
        var enableGoogleResp = await client.PutAsJsonAsync(
            "/api/admin/settings",
            GoogleMapsSettingsTests.ToUpdate(adminSettings, mapProvider: "google", googleApiKey: "AIza-key"));
        Assert.Equal(HttpStatusCode.OK, enableGoogleResp.StatusCode);
        var tileResp = await client.GetAsync("/api/map/tiles/3/4/5");
        Assert.Equal(HttpStatusCode.OK, tileResp.StatusCode);
        Assert.True(tileResp.Headers.CacheControl?.Private == true);
        Assert.Contains("Cookie", tileResp.Headers.Vary, StringComparer.OrdinalIgnoreCase);

        // GeocodingService caps queries longer than 200 chars
        var overlongQuery = new string('w', 250);
        var geoResp = await client.GetAsync($"/api/geocoding/search?q={overlongQuery}&lang=en");
        Assert.Equal(HttpStatusCode.OK, geoResp.StatusCode);
        var results = await geoResp.Content.ReadFromJsonAsync<List<GeocodingResult>>(JsonOptions);
        Assert.NotNull(results);
        var first = Assert.Single(results!);
        Assert.Equal(GeocodingService.MaxQueryLength, first.Name.Length);
    }

    [Fact]
    public async Task OidcHardening_RejectsUnverifiedAutoLink_ScopesByIssuer_AndDemotesRemovedAdminWithLastAdminGuard()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var adminClient = factory.CreateCookieClient();
        var bootstrapAdmin = await RegisterAndAttachCsrfAsync(adminClient, "bootstrap@wegmarkerl.test", "Bootstrap Admin");

        var settings = await adminClient.GetFromJsonAsync<AdminSettingsDto>("/api/admin/settings", JsonOptions);
        Assert.NotNull(settings);

        var putResp = await adminClient.PutAsJsonAsync("/api/admin/settings", new UpdateAdminSettingsRequest(
            AllowLocalRegistration: settings!.AllowLocalRegistration,
            AllowOidcAutoProvision: true,
            OidcEnabled: true,
            OidcDisplayName: "IdP",
            OidcIssuerUrl: "https://idp-a.example.test",
            OidcClientId: "wegmarkerl",
            OidcClientSecret: null,
            OidcScopes: settings.OidcScopes,
            OidcAdminGroupClaim: "groups",
            OidcAdminGroupValue: "wegmarkerl-admins",
            OsmTileUrl: settings.OsmTileUrl,
            OsmTileAttribution: settings.OsmTileAttribution,
            RoutingProvider: settings.RoutingProvider,
            RoutingBaseUrl: settings.RoutingBaseUrl,
            RoutingApiKey: null,
            GeocodingProvider: settings.GeocodingProvider,
            GeocodingBaseUrl: settings.GeocodingBaseUrl,
            MaxUploadMb: settings.MaxUploadMb,
            DefaultUnits: settings.DefaultUnits,
            WeatherProvider: settings.WeatherProvider,
            WeatherBaseUrl: settings.WeatherBaseUrl,
            WeatherApiKey: null,
            DefaultTemperatureUnit: settings.DefaultTemperatureUnit,
            OidcRequireVerifiedEmail: true));
        putResp.EnsureSuccessStatusCode();

        using var scope = factory.Services.CreateScope();
        var authService = scope.ServiceProvider.GetRequiredService<AuthService>();
        var db = scope.ServiceProvider.GetRequiredService<WegmarkerlDbContext>();

        // Unverified email auto-link to existing user is rejected with ConflictException (409)
        await Assert.ThrowsAsync<ConflictException>(() =>
            authService.ResolveOrProvisionOidcUserAsync(
                new OidcUserInfo("sub-bootstrap", "bootstrap@wegmarkerl.test", EmailVerified: false, "Bootstrap", false, "https://idp-a.example.test")));

        var userA = await authService.ResolveOrProvisionOidcUserAsync(
            new OidcUserInfo("shared-sub", "alice@idp-a.test", EmailVerified: true, "Alice A", IsAdminFromGroup: true, Issuer: "https://idp-a.example.test"));
        Assert.Equal(UserRole.Admin, userA.Role);

        // Different Issuer B with the exact same Subject "shared-sub" must NOT hijack userA
        var userB = await authService.ResolveOrProvisionOidcUserAsync(
            new OidcUserInfo("shared-sub", "bob@idp-b.test", EmailVerified: true, "Bob B", IsAdminFromGroup: false, Issuer: "https://idp-b.example.test"));
        Assert.NotEqual(userA.Id, userB.Id);
        Assert.Equal("bob@idp-b.test", userB.Email);

        // Removing userA from OidcAdminGroup demotes userA to User and rotates SecurityStamp (bootstrapAdmin is also an active Admin)
        var stampBeforeDemotion = userA.SecurityStamp;
        var demotedA = await authService.ResolveOrProvisionOidcUserAsync(
            new OidcUserInfo("shared-sub", "alice@idp-a.test", EmailVerified: true, "Alice A", IsAdminFromGroup: false, Issuer: "https://idp-a.example.test"));
        Assert.Equal(UserRole.User, demotedA.Role);
        Assert.NotEqual(stampBeforeDemotion, demotedA.SecurityStamp);

        // Last-admin guard: bootstrapAdmin (now the sole active Admin) logs in without the admin group and stays Admin
        var linkedBootstrap = await authService.ResolveOrProvisionOidcUserAsync(
            new OidcUserInfo("sub-bootstrap", "bootstrap@wegmarkerl.test", EmailVerified: true, "Bootstrap Admin", IsAdminFromGroup: false, Issuer: "https://idp-a.example.test"));
        Assert.Equal(bootstrapAdmin.Id, linkedBootstrap.Id);
        Assert.Equal(UserRole.Admin, linkedBootstrap.Role);

        // Subsequent OIDC login without admin group still respects last-admin guard
        var stillAdmin = await authService.ResolveOrProvisionOidcUserAsync(
            new OidcUserInfo("sub-bootstrap", "bootstrap@wegmarkerl.test", EmailVerified: true, "Bootstrap Admin", IsAdminFromGroup: false, Issuer: "https://idp-a.example.test"));
        Assert.Equal(UserRole.Admin, stillAdmin.Role);
        Assert.Equal(1, await db.Users.CountAsync(u => u.Role == UserRole.Admin && u.IsActive));
    }

    [Fact]
    public async Task SecurityHeadersMiddleware_OmitsGoogleFontsFromCsp_AndSetsNoStoreOnAuthAndAdminEndpoints()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var admin = factory.CreateCookieClient();
        await RegisterAndAttachCsrfAsync(admin, "headers@wegmarkerl.test", "Headers Admin");

        var meResp = await admin.GetAsync("/api/auth/me");
        Assert.Equal(HttpStatusCode.OK, meResp.StatusCode);
        Assert.True(meResp.Headers.TryGetValues("Content-Security-Policy", out var cspValues));
        var csp = string.Join(" ", cspValues);
        Assert.DoesNotContain("fonts.googleapis.com", csp, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("fonts.gstatic.com", csp, StringComparison.OrdinalIgnoreCase);
        Assert.True(meResp.Headers.CacheControl?.NoStore == true);

        var settingsResp = await admin.GetAsync("/api/admin/settings");
        Assert.Equal(HttpStatusCode.OK, settingsResp.StatusCode);
        Assert.True(settingsResp.Headers.CacheControl?.NoStore == true);
    }

    private static async Task AssertAttachmentRemovedAsync(WegmarkerlWebApplicationFactory factory, Guid attachmentId, string storageKey)
    {
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<WegmarkerlDbContext>();
        var storage = scope.ServiceProvider.GetRequiredService<IFileStorage>();

        Assert.False(await db.Attachments.AnyAsync(a => a.Id == attachmentId));
        await Assert.ThrowsAsync<FileNotFoundException>(() => storage.OpenReadAsync(storageKey));
    }
}
