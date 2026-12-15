using System.IO.Compression;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using Wegmarkerl.API.Json;
using Wegmarkerl.Entities.DTOs;
using Wegmarkerl.Entities.Enums;
using Xunit;

namespace Wegmarkerl.Integration.Tests;

public sealed class SecurityHardeningIntegrationTests
{
    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        Converters = { new JsonStringEnumConverter(), new TimeOnlyJsonConverter() }
    };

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

    [Fact]
    public async Task SecurityHeaders_ArePresentOnApiResponses()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var client = factory.CreateCookieClient();

        var resp = await client.GetAsync("/healthz");
        Assert.Equal(HttpStatusCode.OK, resp.StatusCode);

        Assert.True(resp.Headers.TryGetValues("X-Content-Type-Options", out var nosniff));
        Assert.Contains("nosniff", nosniff);

        Assert.True(resp.Headers.TryGetValues("X-Frame-Options", out var frameOptions));
        Assert.Contains("SAMEORIGIN", frameOptions);

        Assert.True(resp.Headers.TryGetValues("Referrer-Policy", out var referrerPolicy));
        Assert.Contains("strict-origin-when-cross-origin", referrerPolicy);

        Assert.True(resp.Headers.TryGetValues("Content-Security-Policy", out var csp));
        Assert.Contains("default-src 'self'", string.Join(" ", csp));
    }

    [Fact]
    public async Task AttachmentUpload_RejectsFakeMimeHtmlPayloadWith400()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var client = factory.CreateCookieClient();
        await RegisterAndAttachCsrfAsync(client, "uploader@wegmarkerl.test", "Uploader");

        var trip = await (await client.PostAsJsonAsync("/api/trips", new CreateTripRequest("Upload Test", null, null, null)))
            .Content.ReadFromJsonAsync<TripDetailDto>(JsonOptions);

        using var form = new MultipartFormDataContent();
        form.Add(new StringContent("Trip"), "ownerType");
        form.Add(new StringContent(trip!.Id.ToString()), "ownerId");
        form.Add(new StringContent("Image"), "kind");
        form.Add(new StringContent("Spoofed PNG"), "label");

        var htmlPayload = Encoding.UTF8.GetBytes("<html><body><script>alert(1)</script></body></html>");
        var fileContent = new ByteArrayContent(htmlPayload);
        fileContent.Headers.ContentType = new MediaTypeHeaderValue("image/png");
        form.Add(fileContent, "file", "evil.png");

        var uploadResp = await client.PostAsync($"/api/trips/{trip.Id}/attachments", form);
        Assert.Equal(HttpStatusCode.BadRequest, uploadResp.StatusCode);
    }

    [Fact]
    public async Task SharePrivacy_BlocksViewerFromListingTokens_AndSuppressesDayNotesAndCoverOnStopsScope()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var ownerClient = factory.CreateCookieClient();
        using var viewerClient = factory.CreateCookieClient();
        using var anonClient = factory.CreateCookieClient();

        await RegisterAndAttachCsrfAsync(ownerClient, "owner-share@wegmarkerl.test", "Owner");
        var viewer = await RegisterAndAttachCsrfAsync(viewerClient, "viewer-share@wegmarkerl.test", "Viewer");

        var trip = await (await ownerClient.PostAsJsonAsync("/api/trips", new CreateTripRequest(
            "Privacy Trip", null, new DateOnly(2026, 8, 1), new DateOnly(2026, 8, 1), false)))
            .Content.ReadFromJsonAsync<TripDetailDto>(JsonOptions);

        var day = trip!.Days[0];

        var dayPatchResp = await ownerClient.PatchAsJsonAsync(
            $"/api/trips/{trip.Id}/days/{day.Id}",
            new UpdateDayRequest(null, null, null, "Private day-level notes", null));
        dayPatchResp.EnsureSuccessStatusCode();

        using var coverForm = new MultipartFormDataContent();
        coverForm.Add(new StringContent("Trip"), "ownerType");
        coverForm.Add(new StringContent(trip.Id.ToString()), "ownerId");
        coverForm.Add(new StringContent("Image"), "kind");
        coverForm.Add(new StringContent("Cover"), "label");
        var pngBytes = new byte[] { 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0x00, 0x00, 0x00, 0x0D };
        var coverContent = new ByteArrayContent(pngBytes);
        coverContent.Headers.ContentType = new MediaTypeHeaderValue("image/png");
        coverForm.Add(coverContent, "file", "cover.png");
        var coverResp = await ownerClient.PostAsync($"/api/trips/{trip.Id}/attachments", coverForm);
        coverResp.EnsureSuccessStatusCode();
        var cover = await coverResp.Content.ReadFromJsonAsync<AttachmentDto>(JsonOptions);

        var tripPatchResp = await ownerClient.PatchAsJsonAsync(
            $"/api/trips/{trip.Id}",
            new UpdateTripRequest(null, null, null, null, null, false, CoverAttachmentId: cover!.Id));
        tripPatchResp.EnsureSuccessStatusCode();

        var stop = (await (await ownerClient.PostAsJsonAsync($"/api/trips/{trip.Id}/days/{day.Id}/stops", new CreateStopRequest(
            "Shared Stop", null, null, null, null, null, null, null, null, null, null, "Stop note")))
            .Content.ReadFromJsonAsync<StopMutationResponse>(JsonOptions))!.Stop;

        await TestMembers.AddViaInvitationAsync(ownerClient, viewerClient, trip.Id, viewer.Email, TripRole.Viewer);

        var shareResp = await ownerClient.PostAsJsonAsync($"/api/trips/{trip.Id}/shares", new CreateShareLinkRequest(
            "Single Stop Share", ShareScopeType.Stops, null, [stop.Id], IncludePrivateNotes: false, IncludeTickets: false));
        Assert.Equal(HttpStatusCode.Created, shareResp.StatusCode);
        var share = await shareResp.Content.ReadFromJsonAsync<ShareLinkDto>(JsonOptions);

        var viewerListResp = await viewerClient.GetAsync($"/api/trips/{trip.Id}/shares");
        Assert.Equal(HttpStatusCode.Forbidden, viewerListResp.StatusCode);

        var sharedResp = await anonClient.GetAsync($"/api/shares/{share!.Token}");
        Assert.Equal(HttpStatusCode.OK, sharedResp.StatusCode);
        var shared = await sharedResp.Content.ReadFromJsonAsync<SharedTripDto>(JsonOptions);

        Assert.Null(shared!.CoverAttachmentId);
        var sharedDay = Assert.Single(shared.Days);
        Assert.Null(sharedDay.Notes);
    }

    [Fact]
    public async Task DeactivatedUser_ExistingSessionCookieIsRejectedWith401()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var adminClient = factory.CreateCookieClient();
        using var userClient = factory.CreateCookieClient();

        await RegisterAndAttachCsrfAsync(adminClient, "admin-deact@wegmarkerl.test", "Admin");
        var user = await RegisterAndAttachCsrfAsync(userClient, "target-deact@wegmarkerl.test", "Target");

        Assert.Equal(HttpStatusCode.OK, (await userClient.GetAsync("/api/auth/me")).StatusCode);

        var deactivateResp = await adminClient.PatchAsJsonAsync(
            $"/api/admin/users/{user.Id}",
            new UpdateAdminUserRequest(Role: null, IsActive: false));
        Assert.Equal(HttpStatusCode.OK, deactivateResp.StatusCode);

        var afterDeactivateResp = await userClient.GetAsync("/api/trips");
        Assert.Equal(HttpStatusCode.Unauthorized, afterDeactivateResp.StatusCode);
    }

    [Fact]
    public async Task TripImport_StripsJavascriptExternalUrlAndWebsiteUrl()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var client = factory.CreateCookieClient();
        await RegisterAndAttachCsrfAsync(client, "importer@wegmarkerl.test", "Importer");

        var tripId = Guid.NewGuid();
        var dayId = Guid.NewGuid();
        var stopId = Guid.NewGuid();

        var tripJson = JsonSerializer.Serialize(new
        {
            formatVersion = 1,
            exportedAt = DateTimeOffset.UtcNow,
            trip = new
            {
                id = tripId,
                title = "XSS Test Trip",
                description = "Testing URL sanitization",
                startDate = "2026-09-01",
                endDate = "2026-09-01",
                generalNotes = (string?)null,
                customCategories = Array.Empty<object>(),
                days = new[]
                {
                    new
                    {
                        id = dayId,
                        kind = "Day",
                        date = "2026-09-01",
                        title = "Day 1",
                        sortOrder = 0,
                        notes = (string?)null,
                        stops = new[]
                        {
                            new
                            {
                                id = stopId,
                                categoryId = (Guid?)null,
                                sortOrder = 0,
                                title = "Malicious Stop",
                                startTime = (string?)null,
                                endTime = (string?)null,
                                latitude = (double?)null,
                                longitude = (double?)null,
                                address = (string?)null,
                                websiteUrl = "javascript:alert('stop')",
                                bookingRef = (string?)null,
                                metadataJson = (string?)null,
                                notes = (string?)null,
                                isPrivateNotes = false
                            }
                        },
                        legs = Array.Empty<object>()
                    }
                },
                attachments = new[]
                {
                    new
                    {
                        id = Guid.NewGuid(),
                        ownerType = "Stop",
                        ownerId = stopId,
                        kind = "Link",
                        label = "Evil Link",
                        fileName = (string?)null,
                        contentType = (string?)null,
                        sizeBytes = 0L,
                        externalUrl = "javascript:alert('xss')",
                        bookingCode = (string?)null,
                        archiveEntryPath = (string?)null
                    },
                    new
                    {
                        id = Guid.NewGuid(),
                        ownerType = "Stop",
                        ownerId = stopId,
                        kind = "Link",
                        label = "Safe Link",
                        fileName = (string?)null,
                        contentType = (string?)null,
                        sizeBytes = 0L,
                        externalUrl = "https://example.com/tickets",
                        bookingCode = (string?)null,
                        archiveEntryPath = (string?)null
                    }
                }
            }
        });

        byte[] zipBytes;
        using (var ms = new MemoryStream())
        {
            using (var archive = new ZipArchive(ms, ZipArchiveMode.Create, leaveOpen: true))
            {
                var entry = archive.CreateEntry("trip.json");
                await using var entryStream = entry.Open();
                var payload = Encoding.UTF8.GetBytes(tripJson);
                await entryStream.WriteAsync(payload);
            }
            zipBytes = ms.ToArray();
        }

        using var importForm = new MultipartFormDataContent();
        var zipContent = new ByteArrayContent(zipBytes);
        zipContent.Headers.ContentType = new MediaTypeHeaderValue("application/zip");
        importForm.Add(zipContent, "file", "xss.zip");

        var importResp = await client.PostAsync("/api/trips/import", importForm);
        Assert.Equal(HttpStatusCode.Created, importResp.StatusCode);

        var imported = await importResp.Content.ReadFromJsonAsync<TripDetailDto>(JsonOptions);
        var importedStop = Assert.Single(imported!.Days[0].Stops);
        Assert.Null(importedStop.WebsiteUrl);

        // Invalid javascript: link attachment is dropped on import rather than persisted as a broken link
        Assert.DoesNotContain(importedStop.Attachments, a => a.Label == "Evil Link");

        var safeAtt = Assert.Single(importedStop.Attachments);
        Assert.Equal("Safe Link", safeAtt.Label);
        Assert.Equal("https://example.com/tickets", safeAtt.ExternalUrl);
    }
}
