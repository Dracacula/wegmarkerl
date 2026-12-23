using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Wegmarkerl.Businesslogic.Rules;
using Wegmarkerl.Entities;
using Wegmarkerl.Entities.DTOs;
using Wegmarkerl.Entities.Enums;
using Xunit;
using static Wegmarkerl.Integration.Tests.TestApi;
using static Wegmarkerl.Integration.Tests.TestClock;
using static Wegmarkerl.Integration.Tests.TestFiles;

namespace Wegmarkerl.Integration.Tests;

internal static class JournalTestApi
{
    internal static async Task<ShareLinkDto> CreateJournalShareAsync(HttpClient client, Guid tripId, string label = "Journal")
    {
        var resp = await client.PostAsJsonAsync($"/api/trips/{tripId}/journal/shares", new CreateJournalShareRequest(label));
        Assert.Equal(HttpStatusCode.Created, resp.StatusCode);
        return (await resp.Content.ReadFromJsonAsync<ShareLinkDto>(JsonOptions))!;
    }

    internal static async Task<SharedJournalDto> GetSharedJournalAsync(HttpClient anon, string token)
    {
        var resp = await anon.GetAsync($"/api/shares/{token}");
        Assert.Equal(HttpStatusCode.OK, resp.StatusCode);
        return (await resp.Content.ReadFromJsonAsync<SharedTripDto>(JsonOptions))!.Journal!;
    }

    internal static JournalDocument ReadDocument(SharedJournalDto journal) =>
        JournalDocumentJson.TryDeserialize(journal.DocumentJson)!;

    internal static async Task<JournalChapterDto> SaveChapterAsync(HttpClient client, Guid tripId, JournalChapterDto chapter, JournalDocument doc)
    {
        var resp = await client.PutAsJsonAsync(
            $"/api/trips/{tripId}/journal/chapter",
            new SaveJournalChapterRequest(chapter.Id, chapter.Revision, JournalDocumentJson.Serialize(doc)));
        Assert.Equal(HttpStatusCode.OK, resp.StatusCode);
        return (await resp.Content.ReadFromJsonAsync<JournalChapterDto>(JsonOptions))!;
    }

    internal static async Task SaveChapterDocumentAsync(HttpClient client, Guid tripId, Action<JournalDocument> edit)
    {
        var chapter = await ActiveChapterAsync(client, tripId);
        var doc = JournalDocumentJson.TryDeserialize(chapter.DocumentJson)!;
        edit(doc);
        await SaveChapterAsync(client, tripId, chapter, doc);
    }

    internal const string LegacyHead = "LEGACYHEAD";

    internal const string LegacyTail = "LEGACYTAIL";

    internal static string LongLegacyNote()
    {
        var filler = string.Join("\n", Enumerable.Repeat("Morning coffee in the sunlit piazza watching the tram roll past old stone facades.", 23));
        return $"{LegacyHead} {filler} {LegacyTail}";
    }

    internal static async Task SaveLegacyNoteAsync(HttpClient client, Guid tripId, string text) =>
        Assert.Equal(HttpStatusCode.NoContent, (await client.PutAsJsonAsync($"/api/trips/{tripId}/journal-note", new SaveJournalNoteRequest(text))).StatusCode);

    internal static async Task<(Guid ChapterId, int Revision, JournalDocument Doc)> ReadChapterAsync(HttpClient client, Guid tripId)
    {
        var chapter = (await GetJournalAsync(client)).Trips.Single(t => t.TripId == tripId).ActiveChapter!;
        return (chapter.Id, chapter.Revision, JournalDocumentJson.TryDeserialize(chapter.DocumentJson)!);
    }

    internal static async Task<(WebApplicationFactory<Program> App, HttpClient Client, HttpClient Anon, TripDetailDto Trip)> SeedTripWithLegacyNoteAsync(
        WegmarkerlWebApplicationFactory baseFactory, string email, string? legacyNote)
    {
        var (app, _) = CreateApp(baseFactory, new DateTimeOffset(2026, 9, 2, 12, 0, 0, TimeSpan.Zero));
        var client = CreateCookieClient(app);
        var anon = CreateCookieClient(app);
        await RegisterAsync(client, email, "Sharer", TestSetup.Token);
        var trip = await CreateTripAsync(client, "Legacy Trip", new DateOnly(2026, 9, 1), new DateOnly(2026, 9, 3));
        await CreateStopAsync(client, trip.Id, trip.Days[0].Id, "Tallinn", 59.4370, 24.7536);
        if (legacyNote is not null)
        {
            await SaveLegacyNoteAsync(client, trip.Id, legacyNote);
        }

        return (app, client, anon, trip);
    }

    internal static async Task<JournalResponseDto> GetJournalAsync(HttpClient client)
    {
        var resp = await client.GetAsync("/api/atlas/journal");
        Assert.Equal(HttpStatusCode.OK, resp.StatusCode);
        return (await resp.Content.ReadFromJsonAsync<JournalResponseDto>(JsonOptions))!;
    }

    internal static async Task<JournalChapterDto> ActiveChapterAsync(HttpClient client, Guid tripId) =>
        (await GetJournalAsync(client)).Trips.Single(t => t.TripId == tripId).ActiveChapter!;

    internal static Task<JournalChapterDto> WriteNoteAsync(HttpClient client, Guid tripId, JournalChapterDto chapter, string text)
    {
        var doc = JournalDocumentJson.TryDeserialize(chapter.DocumentJson)!;
        doc.Pages.SelectMany(p => p.Elements).First(e => e.Type == "note").Text = text;
        return SaveChapterAsync(client, tripId, chapter, doc);
    }

    internal static async Task<JournalChapterStateDto> SetSharedAsync(HttpClient client, Guid tripId, bool enabled)
    {
        var resp = await client.PatchAsJsonAsync($"/api/trips/{tripId}/journal/settings", new UpdateJournalSettingsRequest(enabled));
        Assert.Equal(HttpStatusCode.OK, resp.StatusCode);
        return (await resp.Content.ReadFromJsonAsync<JournalChapterStateDto>(JsonOptions))!;
    }

    internal static Task<TripDetailDto> CreatePastTripAsync(HttpClient client, string title) =>
        CreateTripAsync(client, title, new DateOnly(2025, 8, 1), new DateOnly(2025, 8, 3));

    internal static Task<AttachmentDto> UploadStopFileAsync(
        HttpClient client, Guid tripId, Guid ownerId, AttachmentKind kind, string label, string contentType, byte[] bytes) =>
        UploadFileAsync(client, tripId, AttachmentOwnerType.Stop, ownerId, kind, label, $"{label}.bin", contentType, bytes);

    internal static async Task<Guid> CreateAlfamaStopAsync(HttpClient client, TripDetailDto trip) =>
        (await CreateStopAsync(client, trip.Id, trip.Days[0].Id, "Alfama", 38.7117, -9.1303)).Stop.Id;

    internal static Task<AttachmentDto> UploadImageAsync(HttpClient client, Guid tripId, Guid ownerId, string label) =>
        UploadStopFileAsync(client, tripId, ownerId, AttachmentKind.Image, label, "image/png", MinimalPngBytes);

    internal static JournalElementDoc Photo(string id, Guid attachmentId) => new()
    {
        Id = id,
        Type = "photo",
        X = 10,
        Y = 60,
        W = 35,
        H = 24,
        Rotation = 0,
        ZIndex = 5,
        AttachmentId = attachmentId.ToString(),
        Frame = "polaroid"
    };

    internal static JournalElementDoc Strip(string id, params Guid[] attachmentIds) => new()
    {
        Id = id,
        Type = "photo-strip",
        X = 10,
        Y = 30,
        W = 60,
        H = 25,
        Rotation = 0,
        ZIndex = 6,
        AttachmentIds = attachmentIds.Select(a => a.ToString()).ToList()
    };

    internal static Task<JournalChapterDto> PlaceAsync(HttpClient client, Guid tripId, JournalChapterDto chapter, params JournalElementDoc[] elements)
    {
        var doc = JournalDocumentJson.TryDeserialize(chapter.DocumentJson)!;
        doc.Pages[0].ArrangedBy = JournalArrangedBy.User;
        doc.Pages[0].Elements.AddRange(elements);
        return SaveChapterAsync(client, tripId, chapter, doc);
    }
}
