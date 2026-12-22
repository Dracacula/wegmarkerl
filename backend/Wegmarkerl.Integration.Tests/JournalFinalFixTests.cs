using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.DependencyInjection;
using Wegmarkerl.DataAccess.Persistence;
using Wegmarkerl.Entities;
using Wegmarkerl.Businesslogic.Rules;
using Wegmarkerl.Entities.DTOs;
using Wegmarkerl.Entities.Enums;
using Xunit;

namespace Wegmarkerl.Integration.Tests;

/// <summary>Final-review fixes for the journal: link resolution, shared-journal switch, attachment cleanup.</summary>
public sealed class JournalFinalFixTests
{
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web)
    {
        Converters = { new JsonStringEnumConverter() }
    };

    private static async Task<UserMeDto> RegisterAsync(HttpClient client, string email, string name)
    {
        var resp = await client.PostAsJsonAsync(
            "/api/auth/register",
            new RegisterRequest(email, name, "VeryStrongPass!1", SetupToken: TestSetup.Token));
        Assert.Equal(HttpStatusCode.Created, resp.StatusCode);
        var me = (await resp.Content.ReadFromJsonAsync<UserMeDto>(JsonOptions))!;
        client.DefaultRequestHeaders.Remove("X-CSRF-Token");
        client.DefaultRequestHeaders.Add("X-CSRF-Token", me.CsrfToken);
        return me;
    }

    private static async Task<TripDetailDto> CreateTripAsync(HttpClient client, string title)
    {
        var resp = await client.PostAsJsonAsync(
            "/api/trips",
            new CreateTripRequest(title, null, new DateOnly(2025, 8, 1), new DateOnly(2025, 8, 3), false));
        Assert.Equal(HttpStatusCode.Created, resp.StatusCode);
        return (await resp.Content.ReadFromJsonAsync<TripDetailDto>(JsonOptions))!;
    }

    private static async Task<JournalChapterDto> ActiveChapterAsync(HttpClient client, Guid tripId)
    {
        var journal = (await (await client.GetAsync("/api/atlas/journal")).Content.ReadFromJsonAsync<JournalResponseDto>(JsonOptions))!;
        return journal.Trips.Single(t => t.TripId == tripId).ActiveChapter!;
    }

    private static async Task<JournalChapterDto> WriteNoteAsync(HttpClient client, Guid tripId, JournalChapterDto chapter, string text)
    {
        var doc = JournalDocumentJson.TryDeserialize(chapter.DocumentJson)!;
        doc.Pages.SelectMany(p => p.Elements).First(e => e.Type == "note").Text = text;
        var resp = await client.PutAsJsonAsync(
            $"/api/trips/{tripId}/journal/chapter",
            new SaveJournalChapterRequest(chapter.Id, chapter.Revision, JournalDocumentJson.Serialize(doc)));
        Assert.Equal(HttpStatusCode.OK, resp.StatusCode);
        return (await resp.Content.ReadFromJsonAsync<JournalChapterDto>(JsonOptions))!;
    }

    private static async Task<JournalChapterStateDto> SetSharedAsync(HttpClient client, Guid tripId, bool enabled)
    {
        var resp = await client.PatchAsJsonAsync($"/api/trips/{tripId}/journal/settings", new UpdateJournalSettingsRequest(enabled));
        Assert.Equal(HttpStatusCode.OK, resp.StatusCode);
        return (await resp.Content.ReadFromJsonAsync<JournalChapterStateDto>(JsonOptions))!;
    }

    private static async Task<ShareLinkDto> CreateJournalLinkAsync(HttpClient client, Guid tripId)
    {
        var resp = await client.PostAsJsonAsync($"/api/trips/{tripId}/journal/shares", new CreateJournalShareRequest("link"));
        Assert.Equal(HttpStatusCode.Created, resp.StatusCode);
        return (await resp.Content.ReadFromJsonAsync<ShareLinkDto>(JsonOptions))!;
    }

    private static async Task<string?> SharedRawAsync(HttpClient anon, ShareLinkDto link)
    {
        var resp = await anon.GetAsync($"/api/shares/{link.Token}");
        if (resp.StatusCode == HttpStatusCode.NotFound)
        {
            return null;
        }

        Assert.Equal(HttpStatusCode.OK, resp.StatusCode);
        return await resp.Content.ReadAsStringAsync();
    }

    [Fact]
    public async Task JournalLink_OfDeletedEditor_NoLongerServesTheOwnersChapter()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var owner = factory.CreateCookieClient();
        using var editor = factory.CreateCookieClient();
        using var anon = factory.CreateCookieClient();
        var ownerMe = await RegisterAsync(owner, "owner@finalfix.test", "Owner");
        var editorMe = await RegisterAsync(editor, "editor@finalfix.test", "Editor");

        var trip = await CreateTripAsync(owner, "Deleted Editor Trip");
        await TestMembers.AddViaInvitationAsync(owner, editor, trip.Id, editorMe.Email, TripRole.Editor);

        await WriteNoteAsync(owner, trip.Id, await ActiveChapterAsync(owner, trip.Id), "OWNER_PRIVATE_NOTE");
        await WriteNoteAsync(editor, trip.Id, await ActiveChapterAsync(editor, trip.Id), "EDITOR_NOTE");
        var link = await CreateJournalLinkAsync(editor, trip.Id);
        Assert.Contains("EDITOR_NOTE", (await SharedRawAsync(anon, link))!);

        var deleted = await owner.DeleteAsync($"/api/admin/users/{editorMe.Id}");
        Assert.Equal(HttpStatusCode.NoContent, deleted.StatusCode);

        var raw = await SharedRawAsync(anon, link);
        Assert.Null(raw);
        Assert.NotEqual(ownerMe.Id, editorMe.Id);
    }

    [Fact]
    public async Task OwnerLinks_OnTripWithTwoOwners_EachServeTheirOwnPersonalChapter()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var alice = factory.CreateCookieClient();
        using var bob = factory.CreateCookieClient();
        using var anon = factory.CreateCookieClient();
        await RegisterAsync(alice, "alice@finalfix.test", "Alice");
        var bobMe = await RegisterAsync(bob, "bob@finalfix.test", "Bob");

        var trip = await CreateTripAsync(alice, "Two Owners");
        await TestMembers.AddViaInvitationAsync(alice, bob, trip.Id, bobMe.Email, TripRole.Editor);
        Assert.Equal(HttpStatusCode.OK, (await alice.PatchAsJsonAsync(
            $"/api/trips/{trip.Id}/members/{bobMe.Id}", new UpdateMemberRequest(TripRole.Owner))).StatusCode);

        await WriteNoteAsync(alice, trip.Id, await ActiveChapterAsync(alice, trip.Id), "ALICE_PERSONAL");
        await WriteNoteAsync(bob, trip.Id, await ActiveChapterAsync(bob, trip.Id), "BOB_PERSONAL");
        var aliceLink = await CreateJournalLinkAsync(alice, trip.Id);
        var bobLink = await CreateJournalLinkAsync(bob, trip.Id);

        var aliceRaw = (await SharedRawAsync(anon, aliceLink))!;
        var bobRaw = (await SharedRawAsync(anon, bobLink))!;
        Assert.Contains("ALICE_PERSONAL", aliceRaw);
        Assert.DoesNotContain("BOB_PERSONAL", aliceRaw);
        Assert.Contains("BOB_PERSONAL", bobRaw);
        Assert.DoesNotContain("ALICE_PERSONAL", bobRaw);

        // Shared mode on: both links serve the shared chapter, which starts from the enabling Owner's personal one.
        await SetSharedAsync(alice, trip.Id, true);
        var aliceShared = (await SharedRawAsync(anon, aliceLink))!;
        var bobShared = (await SharedRawAsync(anon, bobLink))!;
        Assert.Contains("ALICE_PERSONAL", aliceShared);
        Assert.Contains("ALICE_PERSONAL", bobShared);
        Assert.DoesNotContain("BOB_PERSONAL", bobShared);

        // Shared mode off again: back to each creator's own personal chapter.
        await SetSharedAsync(alice, trip.Id, false);
        Assert.Contains("BOB_PERSONAL", (await SharedRawAsync(anon, bobLink))!);
        Assert.DoesNotContain("ALICE_PERSONAL", (await SharedRawAsync(anon, bobLink))!);
    }

    [Fact]
    public async Task OwnerLink_StopsServing_WhenItsCreatorIsDemotedBelowOwner()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var alice = factory.CreateCookieClient();
        using var bob = factory.CreateCookieClient();
        using var anon = factory.CreateCookieClient();
        await RegisterAsync(alice, "alice2@finalfix.test", "Alice");
        var bobMe = await RegisterAsync(bob, "bob2@finalfix.test", "Bob");

        var trip = await CreateTripAsync(alice, "Demotion");
        await TestMembers.AddViaInvitationAsync(alice, bob, trip.Id, bobMe.Email, TripRole.Editor);
        await alice.PatchAsJsonAsync($"/api/trips/{trip.Id}/members/{bobMe.Id}", new UpdateMemberRequest(TripRole.Owner));
        await WriteNoteAsync(bob, trip.Id, await ActiveChapterAsync(bob, trip.Id), "BOB_PERSONAL");
        var bobLink = await CreateJournalLinkAsync(bob, trip.Id);
        Assert.Contains("BOB_PERSONAL", (await SharedRawAsync(anon, bobLink))!);

        Assert.Equal(HttpStatusCode.OK, (await alice.PatchAsJsonAsync(
            $"/api/trips/{trip.Id}/members/{bobMe.Id}", new UpdateMemberRequest(TripRole.Editor))).StatusCode);

        Assert.Null(await SharedRawAsync(anon, bobLink));
    }

    [Theory]
    [InlineData("Editor")]
    [InlineData("Viewer")]
    [InlineData("Remove")]
    public async Task OwnerLink_IsRevoked_WhenItsCreatorLeavesTheOwnerRole(string change)
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var alice = factory.CreateCookieClient();
        using var bob = factory.CreateCookieClient();
        using var anon = factory.CreateCookieClient();
        await RegisterAsync(alice, $"alice-{change}@finalfix.test", "Alice");
        var bobMe = await RegisterAsync(bob, $"bob-{change}@finalfix.test", "Bob");

        var trip = await CreateTripAsync(alice, "Revoke On Demotion");
        await TestMembers.AddViaInvitationAsync(alice, bob, trip.Id, bobMe.Email, TripRole.Editor);
        var memberUrl = $"/api/trips/{trip.Id}/members/{bobMe.Id}";
        Assert.Equal(HttpStatusCode.OK, (await alice.PatchAsJsonAsync(memberUrl, new UpdateMemberRequest(TripRole.Owner))).StatusCode);
        await WriteNoteAsync(bob, trip.Id, await ActiveChapterAsync(bob, trip.Id), "BOB_PERSONAL");
        var bobLink = await CreateJournalLinkAsync(bob, trip.Id);
        var aliceLink = await CreateJournalLinkAsync(alice, trip.Id);

        var resp = change == "Remove"
            ? await alice.DeleteAsync(memberUrl)
            : await alice.PatchAsJsonAsync(memberUrl, new UpdateMemberRequest(Enum.Parse<TripRole>(change)));
        Assert.True(resp.IsSuccessStatusCode);

        var listed = (await alice.GetFromJsonAsync<List<ShareLinkDto>>($"/api/trips/{trip.Id}/journal/shares", JsonOptions))!;
        Assert.DoesNotContain(listed, l => l.Id == bobLink.Id);
        Assert.Contains(listed, l => l.Id == aliceLink.Id);
        Assert.Null(await SharedRawAsync(anon, bobLink));

        if (change != "Remove")
        {
            Assert.Equal(HttpStatusCode.OK, (await alice.PatchAsJsonAsync(memberUrl, new UpdateMemberRequest(TripRole.Owner))).StatusCode);
            Assert.Null(await SharedRawAsync(anon, bobLink));
            var bobListed = (await bob.GetFromJsonAsync<List<ShareLinkDto>>($"/api/trips/{trip.Id}/journal/shares", JsonOptions))!;
            Assert.DoesNotContain(bobListed, l => l.Id == bobLink.Id);
        }
    }

    [Fact]
    public async Task FullTripLink_LosesOnlyItsJournalForGood_WhenItsCreatorLeavesTheOwnerRole()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var alice = factory.CreateCookieClient();
        using var bob = factory.CreateCookieClient();
        using var anon = factory.CreateCookieClient();
        await RegisterAsync(alice, "alice-full@finalfix.test", "Alice");
        var bobMe = await RegisterAsync(bob, "bob-full@finalfix.test", "Bob");
        var trip = await CreateTripAsync(alice, "Full Trip Demotion");
        await TestMembers.AddViaInvitationAsync(alice, bob, trip.Id, bobMe.Email, TripRole.Editor);
        var memberUrl = $"/api/trips/{trip.Id}/members/{bobMe.Id}";
        Assert.Equal(HttpStatusCode.OK, (await alice.PatchAsJsonAsync(memberUrl, new UpdateMemberRequest(TripRole.Owner))).StatusCode);
        await WriteNoteAsync(bob, trip.Id, await ActiveChapterAsync(bob, trip.Id), "BOB_PERSONAL");
        var created = await bob.PostAsJsonAsync($"/api/trips/{trip.Id}/shares",
            new CreateShareLinkRequest("Full", ShareScopeType.FullTrip, IncludeJournal: true));
        var link = (await created.Content.ReadFromJsonAsync<ShareLinkDto>(JsonOptions))!;
        Assert.Contains("BOB_PERSONAL", await SharedRawAsync(anon, link));

        foreach (var role in new[] { TripRole.Editor, TripRole.Owner })
        {
            Assert.Equal(HttpStatusCode.OK, (await alice.PatchAsJsonAsync(memberUrl, new UpdateMemberRequest(role))).StatusCode);
            var raw = await SharedRawAsync(anon, link);
            Assert.NotNull(raw);
            Assert.Contains("Full Trip Demotion", raw);
            Assert.DoesNotContain("BOB_PERSONAL", raw);
        }

        var listed = (await alice.GetFromJsonAsync<List<ShareLinkDto>>($"/api/trips/{trip.Id}/shares", JsonOptions))!;
        Assert.False(Assert.Single(listed, l => l.Id == link.Id).IncludeJournal);
    }

    [Fact]
    public async Task SharedJournalSwitch_NeverLosesTheOwnersPersonalEdits()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var owner = factory.CreateCookieClient();
        await RegisterAsync(owner, "switch@finalfix.test", "Owner");
        var trip = await CreateTripAsync(owner, "Switch");

        var personal = await WriteNoteAsync(owner, trip.Id, await ActiveChapterAsync(owner, trip.Id), "VERSION_ONE");
        var shared = (await SetSharedAsync(owner, trip.Id, true)).ActiveChapter;
        Assert.True(shared.IsShared);
        Assert.Contains("VERSION_ONE", shared.DocumentJson);
        var sharedWork = await WriteNoteAsync(owner, trip.Id, shared, "SHARED_WORK");

        // Off never overwrites: the personal chapter comes back exactly as it was.
        var backToPersonal = (await SetSharedAsync(owner, trip.Id, false)).ActiveChapter;
        Assert.Equal(personal.Id, backToPersonal.Id);
        Assert.Equal(personal.Revision, backToPersonal.Revision);
        Assert.Contains("VERSION_ONE", backToPersonal.DocumentJson);
        Assert.DoesNotContain("SHARED_WORK", backToPersonal.DocumentJson);

        var personalEdit = await WriteNoteAsync(owner, trip.Id, backToPersonal, "VERSION_TWO_PERSONAL");
        var offAgain = (await SetSharedAsync(owner, trip.Id, false)).ActiveChapter;
        Assert.Equal(personalEdit.Revision, offAgain.Revision);
        Assert.Contains("VERSION_TWO_PERSONAL", offAgain.DocumentJson);

        // On again resumes the kept shared chapter; the personal chapter is never copied over it.
        var sharedAgain = (await SetSharedAsync(owner, trip.Id, true)).ActiveChapter;
        Assert.Equal(shared.Id, sharedAgain.Id);
        Assert.Contains("SHARED_WORK", sharedAgain.DocumentJson);
        Assert.DoesNotContain("VERSION_TWO_PERSONAL", sharedAgain.DocumentJson);
        Assert.True(sharedAgain.Revision >= sharedWork.Revision);

        var editedShared = await WriteNoteAsync(owner, trip.Id, sharedAgain, "VERSION_THREE_SHARED");
        var onAgain = (await SetSharedAsync(owner, trip.Id, true)).ActiveChapter;
        Assert.Equal(editedShared.Id, onAgain.Id);
        Assert.Contains("VERSION_THREE_SHARED", onAgain.DocumentJson);

        var finalPersonal = (await SetSharedAsync(owner, trip.Id, false)).ActiveChapter;
        Assert.Equal(personal.Id, finalPersonal.Id);
        Assert.Contains("VERSION_TWO_PERSONAL", finalPersonal.DocumentJson);
        Assert.DoesNotContain("VERSION_THREE_SHARED", finalPersonal.DocumentJson);
    }

    [Fact]
    public async Task SavingAChapterWithNullPages_IsRejectedAsInvalid()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var alice = factory.CreateCookieClient();
        await RegisterAsync(alice, "alice-null@finalfix.test", "Alice");
        var trip = await CreateTripAsync(alice, "Null pages");
        var chapter = await ActiveChapterAsync(alice, trip.Id);

        var response = await alice.PutAsJsonAsync($"/api/trips/{trip.Id}/journal/chapter",
            new { chapterId = chapter.Id, expectedRevision = chapter.Revision, documentJson = """{"version":2,"pages":null}""" });

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task SharedJournalOff_KeepsEveryOwnersPersonalChapter_AndCopiesOnlyToOwnersWithoutOne()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var alice = factory.CreateCookieClient();
        using var bob = factory.CreateCookieClient();
        using var carol = factory.CreateCookieClient();
        await RegisterAsync(alice, "alice3@finalfix.test", "Alice");
        var bobMe = await RegisterAsync(bob, "bob3@finalfix.test", "Bob");
        var carolMe = await RegisterAsync(carol, "carol3@finalfix.test", "Carol");

        var trip = await CreateTripAsync(alice, "Three Owners");
        await TestMembers.AddViaInvitationAsync(alice, bob, trip.Id, bobMe.Email, TripRole.Editor);
        await TestMembers.AddViaInvitationAsync(alice, carol, trip.Id, carolMe.Email, TripRole.Editor);
        foreach (var id in new[] { bobMe.Id, carolMe.Id })
        {
            Assert.Equal(HttpStatusCode.OK, (await alice.PatchAsJsonAsync(
                $"/api/trips/{trip.Id}/members/{id}", new UpdateMemberRequest(TripRole.Owner))).StatusCode);
        }

        var alicePersonal = await WriteNoteAsync(alice, trip.Id, await ActiveChapterAsync(alice, trip.Id), "ALICE_PERSONAL");
        var bobPersonal = await WriteNoteAsync(bob, trip.Id, await ActiveChapterAsync(bob, trip.Id), "BOB_PERSONAL");

        var shared = (await SetSharedAsync(alice, trip.Id, true)).ActiveChapter;
        var carolView = await ActiveChapterAsync(carol, trip.Id);
        Assert.Equal(shared.Id, carolView.Id);
        await WriteNoteAsync(carol, trip.Id, carolView, "SHARED_WORK");

        var bobAfterOff = (await SetSharedAsync(bob, trip.Id, false)).ActiveChapter;
        Assert.Equal(bobPersonal.Id, bobAfterOff.Id);
        Assert.Equal(bobPersonal.Revision, bobAfterOff.Revision);
        Assert.Contains("BOB_PERSONAL", bobAfterOff.DocumentJson);
        Assert.DoesNotContain("SHARED_WORK", bobAfterOff.DocumentJson);

        var aliceAfterOff = await ActiveChapterAsync(alice, trip.Id);
        Assert.Equal(alicePersonal.Id, aliceAfterOff.Id);
        Assert.Equal(alicePersonal.Revision, aliceAfterOff.Revision);
        Assert.Contains("ALICE_PERSONAL", aliceAfterOff.DocumentJson);
        Assert.DoesNotContain("SHARED_WORK", aliceAfterOff.DocumentJson);

        var carolAfterOff = await ActiveChapterAsync(carol, trip.Id);
        Assert.False(carolAfterOff.IsShared);
        Assert.NotEqual(shared.Id, carolAfterOff.Id);
        Assert.Contains("SHARED_WORK", carolAfterOff.DocumentJson);
    }

    private static readonly byte[] MinimalPngBytes = Convert.FromBase64String(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=");

    private static readonly byte[] MinimalPdfBytes = System.Text.Encoding.ASCII.GetBytes("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF");

    private static Task<AttachmentDto> UploadImageAsync(HttpClient client, Guid tripId, Guid ownerId, string label) =>
        UploadAsync(client, tripId, ownerId, AttachmentKind.Image, label, "image/png", MinimalPngBytes);

    private static async Task<AttachmentDto> UploadAsync(
        HttpClient client, Guid tripId, Guid ownerId, AttachmentKind kind, string label, string contentType, byte[] bytes)
    {
        using var form = new MultipartFormDataContent();
        form.Add(new StringContent(nameof(AttachmentOwnerType.Stop)), "ownerType");
        form.Add(new StringContent(ownerId.ToString()), "ownerId");
        form.Add(new StringContent(kind.ToString()), "kind");
        form.Add(new StringContent(label), "label");
        var file = new ByteArrayContent(bytes);
        file.Headers.ContentType = new MediaTypeHeaderValue(contentType);
        form.Add(file, "file", $"{label}.bin");
        var resp = await client.PostAsync($"/api/trips/{tripId}/attachments", form);
        Assert.Equal(HttpStatusCode.Created, resp.StatusCode);
        return (await resp.Content.ReadFromJsonAsync<AttachmentDto>(JsonOptions))!;
    }

    private static async Task<Guid> CreateStopAsync(HttpClient client, TripDetailDto trip)
    {
        var resp = await client.PostAsJsonAsync(
            $"/api/trips/{trip.Id}/days/{trip.Days[0].Id}/stops",
            new CreateStopRequest("Alfama", null, null, null, null, 38.7117, -9.1303, null, null, null, null, null, false));
        Assert.Equal(HttpStatusCode.Created, resp.StatusCode);
        return (await resp.Content.ReadFromJsonAsync<StopMutationResponse>(JsonOptions))!.Stop.Id;
    }

    private static JournalElementDoc Photo(string id, Guid attachmentId) => new()
    {
        Id = id, Type = "photo", X = 10, Y = 60, W = 35, H = 24, Rotation = 0, ZIndex = 5,
        AttachmentId = attachmentId.ToString(), Frame = "polaroid"
    };

    private static JournalElementDoc Strip(string id, params Guid[] attachmentIds) => new()
    {
        Id = id, Type = "photo-strip", X = 10, Y = 30, W = 60, H = 25, Rotation = 0, ZIndex = 6,
        AttachmentIds = attachmentIds.Select(a => a.ToString()).ToList()
    };

    private static async Task<JournalChapterDto> PlaceAsync(HttpClient client, Guid tripId, JournalChapterDto chapter, params JournalElementDoc[] elements)
    {
        var doc = JournalDocumentJson.TryDeserialize(chapter.DocumentJson)!;
        doc.Pages[0].ArrangedBy = JournalArrangedBy.User;
        doc.Pages[0].Elements.AddRange(elements);
        var resp = await client.PutAsJsonAsync(
            $"/api/trips/{tripId}/journal/chapter",
            new SaveJournalChapterRequest(chapter.Id, chapter.Revision, JournalDocumentJson.Serialize(doc)));
        Assert.Equal(HttpStatusCode.OK, resp.StatusCode);
        return (await resp.Content.ReadFromJsonAsync<JournalChapterDto>(JsonOptions))!;
    }

    [Fact]
    public async Task TripZipRoundTrip_RemapsPhotoStripAttachmentIdsAndGalleryFits()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var owner = factory.CreateCookieClient();
        await RegisterAsync(owner, "strip@finalfix.test", "Owner");
        var trip = await CreateTripAsync(owner, "Strip Trip");
        var stopId = await CreateStopAsync(owner, trip);
        var first = await UploadImageAsync(owner, trip.Id, stopId, "first");
        var second = await UploadImageAsync(owner, trip.Id, stopId, "second");
        await PlaceAsync(owner, trip.Id, await ActiveChapterAsync(owner, trip.Id), Strip("strip-1", first.Id, second.Id), new JournalElementDoc
        {
            Id = "gallery-fit", Type = "gallery", X = 10, Y = 60, W = 60, H = 25, ZIndex = 7, Scope = "all",
            Fits = new() { [first.Id.ToString()] = new JournalPhotoFitDoc { X = 0.25, Y = 0.5, Zoom = 2 } }
        });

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
    }

    [Fact]
    public async Task DeletingAPlacedImage_RemovesItsElements_AndTheChapterStillSaves()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var owner = factory.CreateCookieClient();
        await RegisterAsync(owner, "delete@finalfix.test", "Owner");
        var trip = await CreateTripAsync(owner, "Delete Photo");
        var stopId = await CreateStopAsync(owner, trip);
        var doomed = await UploadImageAsync(owner, trip.Id, stopId, "doomed");
        var kept = await UploadImageAsync(owner, trip.Id, stopId, "kept");
        var placed = await PlaceAsync(
            owner, trip.Id, await ActiveChapterAsync(owner, trip.Id),
            Photo("photo-doomed", doomed.Id), Photo("photo-kept", kept.Id),
            Strip("strip-mixed", doomed.Id, kept.Id), Strip("strip-doomed", doomed.Id));

        Assert.Equal(HttpStatusCode.NoContent, (await owner.DeleteAsync($"/api/trips/{trip.Id}/attachments/{doomed.Id}")).StatusCode);

        var after = await ActiveChapterAsync(owner, trip.Id);
        Assert.True(after.Revision > placed.Revision);
        var elements = JournalDocumentJson.TryDeserialize(after.DocumentJson)!.Pages.SelectMany(p => p.Elements).ToList();
        Assert.DoesNotContain(elements, e => e.Id is "photo-doomed" or "strip-doomed");
        Assert.Contains(elements, e => e.Id == "photo-kept");
        Assert.Equal([kept.Id.ToString()], elements.Single(e => e.Id == "strip-mixed").AttachmentIds);

        await WriteNoteAsync(owner, trip.Id, after, "STILL_SAVES");
    }

    [Fact]
    public async Task OverwriteAfterTheAttachmentWasDeleted_DropsTheStaleElement_InsteadOfFailing()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var owner = factory.CreateCookieClient();
        await RegisterAsync(owner, "overwrite@finalfix.test", "Owner");
        var trip = await CreateTripAsync(owner, "Overwrite Photo");
        var stopId = await CreateStopAsync(owner, trip);
        var doomed = await UploadImageAsync(owner, trip.Id, stopId, "doomed");
        var placed = await PlaceAsync(
            owner, trip.Id, await ActiveChapterAsync(owner, trip.Id),
            Photo("photo-doomed", doomed.Id), Strip("strip-doomed", doomed.Id));
        Assert.Equal(HttpStatusCode.NoContent, (await owner.DeleteAsync($"/api/trips/{trip.Id}/attachments/{doomed.Id}")).StatusCode);

        var stale = await owner.PutAsJsonAsync(
            $"/api/trips/{trip.Id}/journal/chapter",
            new SaveJournalChapterRequest(placed.Id, placed.Revision, placed.DocumentJson));
        Assert.Equal(HttpStatusCode.Conflict, stale.StatusCode);

        var latest = await ActiveChapterAsync(owner, trip.Id);
        var overwrite = await owner.PutAsJsonAsync(
            $"/api/trips/{trip.Id}/journal/chapter",
            new SaveJournalChapterRequest(placed.Id, latest.Revision, placed.DocumentJson));

        Assert.Equal(HttpStatusCode.OK, overwrite.StatusCode);
        var saved = (await overwrite.Content.ReadFromJsonAsync<JournalChapterDto>(JsonOptions))!;
        var elements = JournalDocumentJson.TryDeserialize(saved.DocumentJson)!.Pages.SelectMany(p => p.Elements).ToList();
        Assert.DoesNotContain(elements, e => e.Id is "photo-doomed" or "strip-doomed");
    }

    [Fact]
    public async Task SavingAReferenceToAnotherTripsImage_StaysRejected()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var owner = factory.CreateCookieClient();
        await RegisterAsync(owner, "foreign@finalfix.test", "Owner");
        var trip = await CreateTripAsync(owner, "Mine");
        var other = await CreateTripAsync(owner, "Other");
        var foreign = await UploadImageAsync(owner, other.Id, await CreateStopAsync(owner, other), "foreign");
        var chapter = await ActiveChapterAsync(owner, trip.Id);
        var doc = JournalDocumentJson.TryDeserialize(chapter.DocumentJson)!;
        doc.Pages[0].ArrangedBy = JournalArrangedBy.User;
        doc.Pages[0].Elements.Add(Photo("photo-foreign", foreign.Id));

        var resp = await owner.PutAsJsonAsync(
            $"/api/trips/{trip.Id}/journal/chapter",
            new SaveJournalChapterRequest(chapter.Id, chapter.Revision, JournalDocumentJson.Serialize(doc)));

        Assert.Equal(HttpStatusCode.BadRequest, resp.StatusCode);
    }

    [Fact]
    public async Task DeletingAPlacedImage_WritesTheCurrentSchemaVersion_ToTheCleanedChapter()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var owner = factory.CreateCookieClient();
        await RegisterAsync(owner, "schema@finalfix.test", "Owner");
        var trip = await CreateTripAsync(owner, "Schema");
        var stopId = await CreateStopAsync(owner, trip);
        var doomed = await UploadImageAsync(owner, trip.Id, stopId, "doomed");
        var placed = await PlaceAsync(owner, trip.Id, await ActiveChapterAsync(owner, trip.Id), Photo("photo-doomed", doomed.Id));
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<WegmarkerlDbContext>();
            await db.JournalChapters.Where(c => c.Id == placed.Id)
                .ExecuteUpdateAsync(u => u.SetProperty(c => c.SchemaVersion, 1));
        }

        Assert.Equal(HttpStatusCode.NoContent, (await owner.DeleteAsync($"/api/trips/{trip.Id}/attachments/{doomed.Id}")).StatusCode);

        using var check = factory.Services.CreateScope();
        var stored = await check.ServiceProvider.GetRequiredService<WegmarkerlDbContext>().JournalChapters.AsNoTracking().SingleAsync(c => c.Id == placed.Id);
        Assert.Equal(JournalDocumentValidator.CurrentSchemaVersion, stored.SchemaVersion);
    }

    /// <summary>Bumps every chapter about to be written once, as a concurrent chapter save would between the read and the write.</summary>
    private sealed class ChapterRaceInterceptor : SaveChangesInterceptor
    {
        public int Bumps;
        public int Remaining;

        public override async ValueTask<InterceptionResult<int>> SavingChangesAsync(
            DbContextEventData eventData, InterceptionResult<int> result, CancellationToken cancellationToken = default)
        {
            var context = eventData.Context;
            if (context is not null && Remaining > 0)
            {
                var ids = context.ChangeTracker.Entries<JournalChapter>()
                    .Where(e => e.State == EntityState.Modified)
                    .Select(e => e.Entity.Id)
                    .ToList();
                if (ids.Count > 0)
                {
                    Remaining--;
                    Bumps++;
                    await context.Set<JournalChapter>()
                        .Where(c => ids.Contains(c.Id))
                        .ExecuteUpdateAsync(u => u.SetProperty(c => c.Revision, c => c.Revision + 1), cancellationToken);
                }
            }

            return await base.SavingChangesAsync(eventData, result, cancellationToken);
        }
    }

    [Theory]
    [InlineData(1)]
    [InlineData(2)]
    public async Task DeletingAnImage_WhileAChapterSaveRacesIt_RetriesInsteadOfFailing(int racesBeforeItGoesThrough)
    {
        var race = new ChapterRaceInterceptor();
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        using var factory = baseFactory.WithWebHostBuilder(b =>
            b.ConfigureServices(services => services.ConfigureDbContext<WegmarkerlDbContext>(o => o.AddInterceptors(race))));
        using var owner = factory.CreateClient(new WebApplicationFactoryClientOptions { AllowAutoRedirect = false, HandleCookies = true });
        await RegisterAsync(owner, "race@finalfix.test", "Owner");
        var trip = await CreateTripAsync(owner, "Race");
        var stopId = await CreateStopAsync(owner, trip);
        var doomed = await UploadImageAsync(owner, trip.Id, stopId, "doomed");
        await PlaceAsync(owner, trip.Id, await ActiveChapterAsync(owner, trip.Id), Photo("photo-doomed", doomed.Id));

        race.Remaining = racesBeforeItGoesThrough;
        var response = await owner.DeleteAsync($"/api/trips/{trip.Id}/attachments/{doomed.Id}");
        race.Remaining = 0;

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        Assert.Equal(racesBeforeItGoesThrough, race.Bumps);
        var after = JournalDocumentJson.TryDeserialize((await ActiveChapterAsync(owner, trip.Id)).DocumentJson)!;
        Assert.DoesNotContain(after.Pages.SelectMany(p => p.Elements), e => e.Id == "photo-doomed");
    }

    [Fact]
    public async Task JournalDays_FlagWhichDayHoldsATicket_OnTheMemberPath()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var owner = factory.CreateCookieClient();
        await RegisterAsync(owner, "ticket@finalfix.test", "Owner");
        var trip = await CreateTripAsync(owner, "Ticket Trip");
        var stopId = await CreateStopAsync(owner, trip);
        await UploadAsync(owner, trip.Id, stopId, AttachmentKind.TicketPdf, "rail", "application/pdf", MinimalPdfBytes);

        var journal = (await (await owner.GetAsync("/api/atlas/journal")).Content.ReadFromJsonAsync<JournalResponseDto>(JsonOptions))!;
        var days = journal.Trips.Single(t => t.TripId == trip.Id).Days!;

        Assert.Equal([true, false, false], days.Select(d => d.HasTicket));
    }
}
