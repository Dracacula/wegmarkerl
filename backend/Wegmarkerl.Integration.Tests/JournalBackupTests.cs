using System.IO.Compression;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Wegmarkerl.Businesslogic.Rules;
using Wegmarkerl.Entities;
using Wegmarkerl.Entities.DTOs;
using Wegmarkerl.Entities.Enums;
using Xunit;
using static Wegmarkerl.Integration.Tests.JournalTestApi;
using static Wegmarkerl.Integration.Tests.TestApi;
using static Wegmarkerl.Integration.Tests.TestClock;
using static Wegmarkerl.Integration.Tests.TestFiles;

namespace Wegmarkerl.Integration.Tests;

public sealed class JournalBackupTests
{
    private static async Task<TripDetailDto> ImportTripZipAsync(HttpClient client, byte[] zipBytes)
    {
        using var form = new MultipartFormDataContent();
        var fileContent = new ByteArrayContent(zipBytes);
        fileContent.Headers.ContentType = new MediaTypeHeaderValue("application/zip");
        form.Add(fileContent, "file", "trip-export.zip");

        var resp = await client.PostAsync("/api/trips/import", form);
        Assert.Equal(HttpStatusCode.Created, resp.StatusCode);
        return (await resp.Content.ReadFromJsonAsync<TripDetailDto>(JsonOptions))!;
    }

    private static byte[] StripJournalChapterFromZip(byte[] sourceZip)
    {
        using var inStream = new MemoryStream(sourceZip);
        using var outStream = new MemoryStream();
        using (var inArchive = new ZipArchive(inStream, ZipArchiveMode.Read))
        using (var outArchive = new ZipArchive(outStream, ZipArchiveMode.Create, leaveOpen: true))
        {
            foreach (var entry in inArchive.Entries)
            {
                var outEntry = outArchive.CreateEntry(entry.FullName, CompressionLevel.Optimal);
                if (entry.FullName == "trip.json")
                {
                    using var reader = new StreamReader(entry.Open(), Encoding.UTF8);
                    var json = reader.ReadToEnd();
                    using var doc = JsonDocument.Parse(json);
                    var node = System.Text.Json.Nodes.JsonNode.Parse(json)!.AsObject();
                    var tripObj = node["trip"]!.AsObject();
                    tripObj.Remove("journalChapter");
                    tripObj.Remove("sharedJournalEnabled");
                    using var writer = new StreamWriter(outEntry.Open(), Encoding.UTF8);
                    writer.Write(node.ToJsonString());
                }
                else
                {
                    using var src = entry.Open();
                    using var dst = outEntry.Open();
                    src.CopyTo(dst);
                }
            }
        }
        return outStream.ToArray();
    }

    [Fact]
    public async Task BackupZipExportImport_RemapsJournalReferences_IsolatesNonOwners_AndSupportsDisasterBackup()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        var (app, _) = CreateApp(baseFactory, new DateTimeOffset(2026, 9, 10, 12, 0, 0, TimeSpan.Zero));
        using var _app = app;

        var ownerClient = CreateCookieClient(app);
        var editorClient = CreateCookieClient(app);
        var viewerClient = CreateCookieClient(app);

        await RegisterAsync(ownerClient, "owner@backup.test", "Owner Admin", TestSetup.Token);
        var editor = await RegisterAsync(editorClient, "editor@backup.test", "Opted Out Editor");
        var viewer = await RegisterAsync(viewerClient, "viewer@backup.test", "Viewer");

        var trip = await CreateTripAsync(ownerClient, "Lisbon Sun", new DateOnly(2026, 8, 1), new DateOnly(2026, 8, 2));
        var day1 = trip.Days[0];
        var day2 = trip.Days[1];
        var stop1 = (await CreateStopAsync(ownerClient, trip.Id, day1.Id, "Alfama", 38.7117, -9.1303)).Stop;
        var photo = await UploadFileAsync(ownerClient, trip.Id, AttachmentOwnerType.Stop, stop1.Id, AttachmentKind.Image, "Tram 28", "tram.png", "image/png", MinimalPngBytes);

        await TestMembers.AddViaInvitationAsync(ownerClient, editorClient, trip.Id, editor.Email, TripRole.Editor);
        await TestMembers.AddViaInvitationAsync(ownerClient, viewerClient, trip.Id, viewer.Email, TripRole.Viewer);

        var ownerSharedState = (await (await ownerClient.PatchAsJsonAsync(
            $"/api/trips/{trip.Id}/journal/settings",
            new UpdateJournalSettingsRequest(true))).Content.ReadFromJsonAsync<JournalChapterStateDto>(JsonOptions))!;
        var ownerDoc = JournalDocumentJson.TryDeserialize(ownerSharedState.ActiveChapter.DocumentJson)!;
        ownerDoc.Pages.SelectMany(p => p.Elements).First(e => e.Type == "note").Text = "OWNER_SHARED_SCRAPBOOK_SECRET";
        ownerDoc.Pages.Single(p => p.DayId == day1.Id.ToString()).Elements.Add(new JournalElementDoc
        {
            Id = "tram-photo",
            Type = "photo",
            X = 12,
            Y = 68,
            W = 30,
            H = 22,
            Rotation = -3,
            ZIndex = 4,
            AttachmentId = photo.Id.ToString(),
            Frame = "taped",
            Caption = "Yellow tram"
        });
        Assert.Equal(HttpStatusCode.OK, (await ownerClient.PutAsJsonAsync(
            $"/api/trips/{trip.Id}/journal/chapter",
            new SaveJournalChapterRequest(ownerSharedState.ActiveChapter.Id, ownerSharedState.ActiveChapter.Revision, JournalDocumentJson.Serialize(ownerDoc)))).StatusCode);

        var editorPersonal = (await (await editorClient.PutAsJsonAsync(
            $"/api/trips/{trip.Id}/journal/membership",
            new UpdateJournalMembershipRequest(false))).Content.ReadFromJsonAsync<JournalChapterStateDto>(JsonOptions))!.ActiveChapter;
        var editorDoc = JournalDocumentJson.TryDeserialize(editorPersonal.DocumentJson)!;
        editorDoc.Pages.SelectMany(p => p.Elements).First(e => e.Type == "note").Text = "EDITOR_PERSONAL_ONLY_TEXT";
        Assert.Equal(HttpStatusCode.OK, (await editorClient.PutAsJsonAsync(
            $"/api/trips/{trip.Id}/journal/chapter",
            new SaveJournalChapterRequest(editorPersonal.Id, editorPersonal.Revision, JournalDocumentJson.Serialize(editorDoc)))).StatusCode);

        var viewerChapter = (await (await viewerClient.GetAsync("/api/atlas/journal")).Content.ReadFromJsonAsync<JournalResponseDto>(JsonOptions))!.Trips[0].ActiveChapter!;
        var viewerDoc = JournalDocumentJson.TryDeserialize(viewerChapter.DocumentJson)!;
        viewerDoc.Pages.SelectMany(p => p.Elements).First(e => e.Type == "note").Text = "VIEWER_PERSONAL_ONLY_TEXT";
        Assert.Equal(HttpStatusCode.OK, (await viewerClient.PutAsJsonAsync(
            $"/api/trips/{trip.Id}/journal/chapter",
            new SaveJournalChapterRequest(viewerChapter.Id, viewerChapter.Revision, JournalDocumentJson.Serialize(viewerDoc)))).StatusCode);

        var viewerZip = await (await viewerClient.GetAsync($"/api/trips/{trip.Id}/export")).Content.ReadAsByteArrayAsync();
        var viewerTripJson = ReadZipEntryText(viewerZip, "trip.json");
        Assert.Contains("VIEWER_PERSONAL_ONLY_TEXT", viewerTripJson);
        Assert.DoesNotContain("OWNER_SHARED_SCRAPBOOK_SECRET", viewerTripJson);
        Assert.DoesNotContain("EDITOR_PERSONAL_ONLY_TEXT", viewerTripJson);

        var editorZip = await (await editorClient.GetAsync($"/api/trips/{trip.Id}/export")).Content.ReadAsByteArrayAsync();
        var editorTripJson = ReadZipEntryText(editorZip, "trip.json");
        Assert.Contains("EDITOR_PERSONAL_ONLY_TEXT", editorTripJson);
        Assert.DoesNotContain("OWNER_SHARED_SCRAPBOOK_SECRET", editorTripJson);
        Assert.DoesNotContain("VIEWER_PERSONAL_ONLY_TEXT", editorTripJson);

        var ownerZip = await (await ownerClient.GetAsync($"/api/trips/{trip.Id}/export")).Content.ReadAsByteArrayAsync();
        var importedTrip = await ImportTripZipAsync(ownerClient, ownerZip);
        Assert.NotEqual(trip.Id, importedTrip.Id);
        Assert.Equal(2, importedTrip.Days.Count);
        var newDay1Id = importedTrip.Days[0].Id;
        var newDay2Id = importedTrip.Days[1].Id;
        var newPhotoId = Assert.Single(importedTrip.Days[0].Stops[0].Attachments).Id;
        Assert.NotEqual(day1.Id, newDay1Id);
        Assert.NotEqual(day2.Id, newDay2Id);
        Assert.NotEqual(photo.Id, newPhotoId);

        var ownerJournalAfterImport = (await (await ownerClient.GetAsync("/api/atlas/journal")).Content.ReadFromJsonAsync<JournalResponseDto>(JsonOptions))!;
        var importedJournalTrip = ownerJournalAfterImport.Trips.Single(t => t.TripId == importedTrip.Id);
        Assert.False(importedJournalTrip.SharedJournalEnabled);
        Assert.False(importedJournalTrip.ActiveChapter!.IsShared);

        var importedDoc = JournalDocumentJson.TryDeserialize(importedJournalTrip.ActiveChapter.DocumentJson)!;
        Assert.Contains("OWNER_SHARED_SCRAPBOOK_SECRET", importedJournalTrip.ActiveChapter.DocumentJson);
        Assert.Contains(newDay1Id.ToString(), importedDoc.GeneratedDayKeys);
        Assert.Contains(newDay2Id.ToString(), importedDoc.GeneratedDayKeys);
        Assert.DoesNotContain(day1.Id.ToString(), importedDoc.GeneratedDayKeys);
        Assert.Single(importedDoc.Pages, p => p.DayId == newDay1Id.ToString());

        var remappedPhotoElem = importedDoc.Pages.Single(p => p.DayId == newDay1Id.ToString()).Elements.Single(e => e.Id == "tram-photo");
        Assert.Equal(newPhotoId.ToString(), remappedPhotoElem.AttachmentId);
        Assert.Equal("Yellow tram", remappedPhotoElem.Caption);

        var disasterZip = await (await ownerClient.GetAsync("/api/admin/backup")).Content.ReadAsByteArrayAsync();
        var backupJson = ReadZipEntryText(disasterZip, "backup.json");
        Assert.Contains("OWNER_SHARED_SCRAPBOOK_SECRET", backupJson);
        Assert.Contains("EDITOR_PERSONAL_ONLY_TEXT", backupJson);
        Assert.Contains("VIEWER_PERSONAL_ONLY_TEXT", backupJson);
        Assert.Contains("\"sharedJournalEnabled\": true", backupJson);
        Assert.Contains("\"useSharedJournal\": false", backupJson);
        Assert.Contains("\"journalChapters\"", backupJson);

        var legacyZipBytes = StripJournalChapterFromZip(ownerZip);
        var legacyImported = await ImportTripZipAsync(ownerClient, legacyZipBytes);
        Assert.NotEqual(trip.Id, legacyImported.Id);
        Assert.Equal("Lisbon Sun", legacyImported.Title);
    }

    [Fact]
    public async Task TripZipRoundTrip_RemapsPhotoStripAttachmentIds_GalleryFits_AndDayMaps()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var owner = factory.CreateCookieClient();
        await RegisterAsync(owner, "strip@finalfix.test", "Owner");
        var trip = await CreatePastTripAsync(owner, "Strip Trip");
        var stopId = await CreateAlfamaStopAsync(owner, trip);
        var first = await UploadImageAsync(owner, trip.Id, stopId, "first");
        var second = await UploadImageAsync(owner, trip.Id, stopId, "second");
        await PlaceAsync(owner, trip.Id, await ActiveChapterAsync(owner, trip.Id), Strip("strip-1", first.Id, second.Id), new JournalElementDoc
        {
            Id = "gallery-fit",
            Type = "gallery",
            X = 10,
            Y = 60,
            W = 60,
            H = 25,
            ZIndex = 7,
            Scope = "all",
            Fits = new() { [first.Id.ToString()] = new JournalPhotoFitDoc { X = 0.25, Y = 0.5, Zoom = 2 } }
        }, new JournalElementDoc { Id = "day-map", Type = "map", X = 10, Y = 20, W = 40, H = 30, ZIndex = 8, DayId = trip.Days[0].Id.ToString() });

        var zip = await (await owner.GetAsync($"/api/trips/{trip.Id}/export")).Content.ReadAsByteArrayAsync();
        using var form = new MultipartFormDataContent();
        var zipContent = new ByteArrayContent(zip);
        zipContent.Headers.ContentType = new MediaTypeHeaderValue("application/zip");
        form.Add(zipContent, "file", "trip-export.zip");
        var importResp = await owner.PostAsync("/api/trips/import", form);
        Assert.Equal(HttpStatusCode.Created, importResp.StatusCode);
        var imported = (await importResp.Content.ReadFromJsonAsync<TripDetailDto>(JsonOptions))!;

        var newIds = imported.Days[0].Stops[0].Attachments.Select(a => a.Id.ToString()).ToHashSet();
        var doc = JournalDocumentJson.TryDeserialize((await ActiveChapterAsync(owner, imported.Id)).DocumentJson)!;
        var strip = doc.Pages.SelectMany(p => p.Elements).Single(e => e.Type == "photo-strip");
        Assert.Equal(2, strip.AttachmentIds!.Count);
        Assert.All(strip.AttachmentIds, id => Assert.Contains(id, newIds));
        var fit = Assert.Single(doc.Pages.SelectMany(p => p.Elements).Single(e => e.Id == "gallery-fit").Fits!);
        Assert.Contains(fit.Key, newIds);
        Assert.Equal((0.25, 2), (fit.Value.X, fit.Value.Zoom));

        Assert.Equal(imported.Days[0].Id.ToString(), doc.Pages.SelectMany(p => p.Elements).Single(e => e.Id == "day-map").DayId);
    }
}
