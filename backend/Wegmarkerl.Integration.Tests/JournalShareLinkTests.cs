using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Wegmarkerl.Businesslogic.Rules;
using Wegmarkerl.DataAccess.Persistence;
using Wegmarkerl.Entities.DTOs;
using Wegmarkerl.Entities.Enums;
using Xunit;
using static Wegmarkerl.Integration.Tests.JournalTestApi;
using static Wegmarkerl.Integration.Tests.TestApi;
using static Wegmarkerl.Integration.Tests.TestClock;
using static Wegmarkerl.Integration.Tests.TestFiles;

namespace Wegmarkerl.Integration.Tests;

public sealed class JournalShareLinkTests
{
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
    public async Task ReturnFlight_StaysOffTheLink_UntilTheReturnDay()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        var (app, clock) = CreateApp(baseFactory, new DateTimeOffset(2026, 7, 2, 10, 0, 0, TimeSpan.Zero));
        using var _app = app;
        var owner = CreateCookieClient(app);
        var anon = CreateCookieClient(app);
        await RegisterAsync(owner, "return@jshare.test", "Owner", TestSetup.Token);
        var trip = await CreateTripAsync(owner, "Japan", new DateOnly(2026, 7, 1), new DateOnly(2026, 7, 3), createDefaultJourneys: true);
        var lastNumbered = trip.Days.Last(d => d.Kind == TripDayKind.Day);
        Assert.Equal(HttpStatusCode.NoContent, (await owner.DeleteAsync($"/api/trips/{trip.Id}/days/{lastNumbered.Id}")).StatusCode);
        var returnDay = trip.Days.Single(d => d.Kind == TripDayKind.Return);
        var from = (await CreateStopAsync(owner, trip.Id, returnDay.Id, "Narita", 35.77, 140.39)).Stop;
        var to = (await CreateStopAsync(owner, trip.Id, returnDay.Id, "Vienna Airport", 48.11, 16.56)).Stop;
        using (var scope = app.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<WegmarkerlDbContext>();
            var leg = new Wegmarkerl.Entities.TravelLeg { Id = Guid.NewGuid(), TripDayId = returnDay.Id, FromStopId = from.Id, ToStopId = to.Id, Mode = TravelMode.Flight, LineOrFlightNumber = "NH205" };
            db.TravelLegs.Add(leg);
            db.Attachments.Add(new Wegmarkerl.Entities.Attachment { Id = Guid.NewGuid(), TripId = trip.Id, OwnerType = AttachmentOwnerType.Leg, OwnerId = leg.Id, Kind = AttachmentKind.TicketPdf, Label = "Flight home", CreatedAt = DateTimeOffset.UtcNow });
            await db.SaveChangesAsync();
        }

        var created = await owner.PostAsJsonAsync($"/api/trips/{trip.Id}/shares", new CreateShareLinkRequest("Journal", ShareScopeType.Journal));
        var link = (await created.Content.ReadFromJsonAsync<ShareLinkDto>(JsonOptions))!;

        var before = (await SharedRawAsync(anon, link))!;
        Assert.DoesNotContain("NH205", before);
        Assert.DoesNotContain("Vienna Airport", before);

        clock.CurrentUtc = clock.CurrentUtc.AddDays(1);
        Assert.Contains("NH205", (await SharedRawAsync(anon, link))!);
    }

    [Fact]
    public async Task PublicJournalShareLinks_EnforceScopingRevocationMemberRemovalAndDemotion()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        var (app, _) = CreateApp(baseFactory, new DateTimeOffset(2026, 9, 1, 12, 0, 0, TimeSpan.Zero));
        using var _app = app;

        var ownerClient = CreateCookieClient(app);
        var editorClient = CreateCookieClient(app);
        var editor2Client = CreateCookieClient(app);
        var viewerClient = CreateCookieClient(app);
        var anonClient = CreateCookieClient(app);

        await RegisterAsync(ownerClient, "owner@jshare.test", "Alice Owner", TestSetup.Token);
        var editor = await RegisterAsync(editorClient, "editor@jshare.test", "Bob Editor");
        var editor2 = await RegisterAsync(editor2Client, "editor2@jshare.test", "Cara Editor");
        var viewer = await RegisterAsync(viewerClient, "viewer@jshare.test", "Dave Viewer");

        var trip = await CreateTripAsync(ownerClient, "Baltic Rail", new DateOnly(2026, 9, 1), new DateOnly(2026, 9, 3));
        var day1 = trip.Days[0];
        var day3 = trip.Days[2];
        var stop1 = (await CreateStopAsync(
            ownerClient,
            trip.Id,
            day1.Id,
            "Tallinn Old Town",
            59.4370,
            24.7536,
            notes: "SUPER_PRIVATE_DOOR_CODE_777",
            isPrivateNotes: true,
            bookingRef: "SECRET-BOOKING-888")).Stop;
        var stop3 = (await CreateStopAsync(
            ownerClient,
            trip.Id,
            day3.Id,
            "Future Vilnius",
            54.6872,
            25.2797)).Stop;

        var day1Photo = await UploadFileAsync(ownerClient, trip.Id, AttachmentOwnerType.Stop, stop1.Id, AttachmentKind.Image, "Tallinn Photo", "tallinn.png", "image/png", MinimalPngBytes);
        var day1SecondPhoto = await UploadFileAsync(ownerClient, trip.Id, AttachmentOwnerType.Stop, stop1.Id, AttachmentKind.Image, "Tallinn Harbour", "harbour.png", "image/png", MinimalPngBytes);
        var day3Photo = await UploadFileAsync(ownerClient, trip.Id, AttachmentOwnerType.Stop, stop3.Id, AttachmentKind.Image, "Future Photo", "vilnius.png", "image/png", MinimalPngBytes);
        var tripPhotoReferenced = await UploadFileAsync(ownerClient, trip.Id, AttachmentOwnerType.Trip, trip.Id, AttachmentKind.Image, "Referenced Cover", "cover.png", "image/png", MinimalPngBytes);
        var tripPhotoUnreferenced = await UploadFileAsync(ownerClient, trip.Id, AttachmentOwnerType.Trip, trip.Id, AttachmentKind.Image, "Unreferenced Extra", "extra.png", "image/png", MinimalPngBytes);
        var ticketPdf = await UploadFileAsync(ownerClient, trip.Id, AttachmentOwnerType.Stop, stop1.Id, AttachmentKind.TicketPdf, "Rail Ticket", "ticket.pdf", "application/pdf", MinimalPdfBytes);

        await TestMembers.AddViaInvitationAsync(ownerClient, editorClient, trip.Id, editor.Email, TripRole.Editor);
        await TestMembers.AddViaInvitationAsync(ownerClient, editor2Client, trip.Id, editor2.Email, TripRole.Editor);
        await TestMembers.AddViaInvitationAsync(ownerClient, viewerClient, trip.Id, viewer.Email, TripRole.Viewer);

        var ownerJournalShareResp = await ownerClient.PostAsJsonAsync(
            $"/api/trips/{trip.Id}/journal/shares",
            new CreateJournalShareRequest("Family Journal"));
        Assert.Equal(HttpStatusCode.Created, ownerJournalShareResp.StatusCode);
        var ownerJournalShare = (await ownerJournalShareResp.Content.ReadFromJsonAsync<ShareLinkDto>(JsonOptions))!;
        Assert.Equal(ShareScopeType.Journal, ownerJournalShare.ScopeType);
        Assert.True(ownerJournalShare.IncludeJournal);
        Assert.Null(ownerJournalShare.JournalChapterId);
        Assert.Equal("Alice Owner", ownerJournalShare.CreatedByDisplayName);

        var anonOwnerResp = await anonClient.GetAsync($"/api/shares/{ownerJournalShare.Token}");
        Assert.Equal(HttpStatusCode.OK, anonOwnerResp.StatusCode);
        var anonOwnerRaw = await anonOwnerResp.Content.ReadAsStringAsync();
        Assert.DoesNotContain("SUPER_PRIVATE_DOOR_CODE_777", anonOwnerRaw, StringComparison.Ordinal);
        Assert.DoesNotContain("SECRET-BOOKING-888", anonOwnerRaw, StringComparison.Ordinal);
        Assert.DoesNotContain("Future Vilnius", anonOwnerRaw, StringComparison.Ordinal);
        Assert.DoesNotContain("owner@jshare.test", anonOwnerRaw, StringComparison.Ordinal);

        var anonOwnerDto = JsonSerializer.Deserialize<SharedTripDto>(anonOwnerRaw, JsonOptions)!;
        Assert.Empty(anonOwnerDto.Days);
        Assert.Empty(anonOwnerDto.Attachments);
        Assert.NotNull(anonOwnerDto.Journal);
        Assert.True(anonOwnerDto.Journal!.IsActive);
        Assert.Equal(1, anonOwnerDto.Journal.CurrentDayNumber);
        Assert.Single(anonOwnerDto.Journal.Stops);
        Assert.Equal("Tallinn Old Town", anonOwnerDto.Journal.Stops[0].Title);
        Assert.Contains(anonOwnerDto.Journal.Images, i => i.Id == day1Photo.Id);
        Assert.Contains(anonOwnerDto.Journal.Images, i => i.Id == day1SecondPhoto.Id);
        Assert.DoesNotContain(anonOwnerDto.Journal.Images, i => i.Id == day3Photo.Id);

        using (var scope = app.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<WegmarkerlDbContext>();
            Assert.Equal(0, await db.JournalChapters.CountAsync(c => c.TripId == trip.Id));
        }

        Assert.Equal(HttpStatusCode.OK, (await anonClient.GetAsync($"/api/shares/{ownerJournalShare.Token}/attachments/{day1Photo.Id}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await anonClient.GetAsync($"/api/shares/{ownerJournalShare.Token}/attachments/{tripPhotoUnreferenced.Id}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await anonClient.GetAsync($"/api/shares/{ownerJournalShare.Token}/attachments/{day3Photo.Id}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await anonClient.GetAsync($"/api/shares/{ownerJournalShare.Token}/attachments/{ticketPdf.Id}")).StatusCode);

        Assert.Equal(HttpStatusCode.Forbidden, (await viewerClient.GetAsync($"/api/trips/{trip.Id}/journal/shares")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await viewerClient.PostAsJsonAsync($"/api/trips/{trip.Id}/journal/shares", new CreateJournalShareRequest("Viewer Try"))).StatusCode);

        Assert.Equal(HttpStatusCode.OK, (await ownerClient.PatchAsJsonAsync($"/api/trips/{trip.Id}/journal/settings", new UpdateJournalSettingsRequest(true))).StatusCode);
        Assert.Equal(HttpStatusCode.Created, (await editorClient.PostAsJsonAsync($"/api/trips/{trip.Id}/journal/shares", new CreateJournalShareRequest("While Invited"))).StatusCode);

        await AnswerAsync(editorClient, trip.Id, JournalMembershipAnswer.Accept);
        Assert.Equal(HttpStatusCode.Forbidden, (await editorClient.PostAsJsonAsync($"/api/trips/{trip.Id}/journal/shares", new CreateJournalShareRequest("While Opted In"))).StatusCode);

        var editorPersonalState = await AnswerAsync(editorClient, trip.Id, JournalMembershipAnswer.LeaveWithCopy);
        var editorDoc = JournalDocumentJson.TryDeserialize(editorPersonalState.ActiveChapter!.DocumentJson)!;
        foreach (var page in editorDoc.Pages)
        {
            page.Elements.RemoveAll(e => e.Type is "gallery" or "photo");
            page.ArrangedBy = JournalArrangedBy.User;
        }
        editorDoc.Pages[0].Elements.Add(new JournalElementDoc
        {
            Id = "pinned-photo-1",
            Type = "photo",
            X = 10,
            Y = 66,
            W = 35,
            H = 24,
            Rotation = 0,
            ZIndex = 5,
            AttachmentId = tripPhotoReferenced.Id.ToString(),
            Frame = "polaroid",
            Caption = "Bob's favorite"
        });
        Assert.Equal(HttpStatusCode.OK, (await editorClient.PutAsJsonAsync(
            $"/api/trips/{trip.Id}/journal/chapter",
            new SaveJournalChapterRequest(editorPersonalState.ActiveChapter!.Id, editorPersonalState.ActiveChapter!.Revision, JournalDocumentJson.Serialize(editorDoc)))).StatusCode);

        var editorShareResp = await editorClient.PostAsJsonAsync(
            $"/api/trips/{trip.Id}/journal/shares",
            new CreateJournalShareRequest("Bob's Scrapbook"));
        Assert.Equal(HttpStatusCode.Created, editorShareResp.StatusCode);
        var editorShare = (await editorShareResp.Content.ReadFromJsonAsync<ShareLinkDto>(JsonOptions))!;
        Assert.Equal(editorPersonalState.ActiveChapter!.Id, editorShare.JournalChapterId);
        Assert.Equal("Bob Editor", editorShare.CreatedByDisplayName);

        var editorSharedDto = (await (await anonClient.GetAsync($"/api/shares/{editorShare.Token}")).Content.ReadFromJsonAsync<SharedTripDto>(JsonOptions))!;
        Assert.Single(editorSharedDto.Journal!.Images);
        Assert.Equal(tripPhotoReferenced.Id, editorSharedDto.Journal.Images[0].Id);

        Assert.Equal(HttpStatusCode.OK, (await anonClient.GetAsync($"/api/shares/{editorShare.Token}/attachments/{tripPhotoReferenced.Id}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await anonClient.GetAsync($"/api/shares/{editorShare.Token}/attachments/{day1Photo.Id}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await anonClient.GetAsync($"/api/shares/{editorShare.Token}/attachments/{tripPhotoUnreferenced.Id}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await anonClient.GetAsync($"/api/shares/{editorShare.Token}/attachments/{day3Photo.Id}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await anonClient.GetAsync($"/api/shares/{editorShare.Token}/attachments/{ticketPdf.Id}")).StatusCode);

        var allShares = (await (await ownerClient.GetAsync($"/api/trips/{trip.Id}/shares")).Content.ReadFromJsonAsync<List<ShareLinkDto>>(JsonOptions))!;
        Assert.Contains(allShares, s => s.Id == ownerJournalShare.Id && s.CreatedByDisplayName == "Alice Owner");
        Assert.Contains(allShares, s => s.Id == editorShare.Id && s.CreatedByDisplayName == "Bob Editor");

        Assert.Equal(HttpStatusCode.Forbidden, (await editorClient.DeleteAsync($"/api/trips/{trip.Id}/journal/shares/{ownerJournalShare.Id}")).StatusCode);

        Assert.Equal(HttpStatusCode.NoContent, (await ownerClient.DeleteAsync($"/api/trips/{trip.Id}/shares/{editorShare.Id}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await anonClient.GetAsync($"/api/shares/{editorShare.Token}")).StatusCode);

        var editorShare2 = (await (await editorClient.PostAsJsonAsync(
            $"/api/trips/{trip.Id}/journal/shares",
            new CreateJournalShareRequest("Bob's Second Link"))).Content.ReadFromJsonAsync<ShareLinkDto>(JsonOptions))!;
        Assert.Equal(HttpStatusCode.OK, (await anonClient.GetAsync($"/api/shares/{editorShare2.Token}")).StatusCode);

        var demoteResp = await ownerClient.PatchAsJsonAsync(
            $"/api/trips/{trip.Id}/members/{editor.Id}",
            new UpdateMemberRequest(TripRole.Viewer));
        Assert.Equal(HttpStatusCode.OK, demoteResp.StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await anonClient.GetAsync($"/api/shares/{editorShare2.Token}")).StatusCode);

        await AnswerAsync(editor2Client, trip.Id, JournalMembershipAnswer.Decline);
        var editor2Share = (await (await editor2Client.PostAsJsonAsync(
            $"/api/trips/{trip.Id}/journal/shares",
            new CreateJournalShareRequest("Cara's Scrapbook"))).Content.ReadFromJsonAsync<ShareLinkDto>(JsonOptions))!;
        Assert.Equal(HttpStatusCode.OK, (await anonClient.GetAsync($"/api/shares/{editor2Share.Token}")).StatusCode);

        var removeResp = await ownerClient.DeleteAsync($"/api/trips/{trip.Id}/members/{editor2.Id}");
        Assert.Equal(HttpStatusCode.NoContent, removeResp.StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await anonClient.GetAsync($"/api/shares/{editor2Share.Token}")).StatusCode);
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task Editor_StillListsAndRevokesTheirOpenLinks_WhileInvitedAndAfterJoining(bool joins)
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var owner = factory.CreateCookieClient();
        using var editor = factory.CreateCookieClient();
        using var anon = factory.CreateCookieClient();
        await RegisterAsync(owner, "owner@openlinks.test", "Owner");
        var editorMe = await RegisterAsync(editor, "editor@openlinks.test", "Editor");
        var trip = await CreatePastTripAsync(owner, "Open Links Trip");
        await TestMembers.AddViaInvitationAsync(owner, editor, trip.Id, editorMe.Email, TripRole.Editor);
        await WriteNoteAsync(editor, trip.Id, await ActiveChapterAsync(editor, trip.Id), "EDITOR_NOTE");
        var link = await CreateJournalShareAsync(editor, trip.Id, "link");

        await SetSharedAsync(owner, trip.Id, true);
        if (joins)
        {
            await AnswerAsync(editor, trip.Id, JournalMembershipAnswer.Accept);
        }

        Assert.Contains("EDITOR_NOTE", (await SharedRawAsync(anon, link))!);
        var listed = await editor.GetFromJsonAsync<List<ShareLinkDto>>($"/api/trips/{trip.Id}/journal/shares", JsonOptions);
        Assert.Equal(link.Id, Assert.Single(listed!).Id);

        Assert.Equal(HttpStatusCode.NoContent, (await editor.DeleteAsync($"/api/trips/{trip.Id}/journal/shares/{link.Id}")).StatusCode);
        Assert.Null(await SharedRawAsync(anon, link));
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

        var trip = await CreatePastTripAsync(owner, "Deleted Editor Trip");
        await TestMembers.AddViaInvitationAsync(owner, editor, trip.Id, editorMe.Email, TripRole.Editor);

        await WriteNoteAsync(owner, trip.Id, await ActiveChapterAsync(owner, trip.Id), "OWNER_PRIVATE_NOTE");
        await WriteNoteAsync(editor, trip.Id, await ActiveChapterAsync(editor, trip.Id), "EDITOR_NOTE");
        var link = await CreateJournalShareAsync(editor, trip.Id, "link");
        Assert.Contains("EDITOR_NOTE", (await SharedRawAsync(anon, link))!);

        var deleted = await owner.DeleteAsync($"/api/admin/users/{editorMe.Id}");
        Assert.Equal(HttpStatusCode.NoContent, deleted.StatusCode);

        var raw = await SharedRawAsync(anon, link);
        Assert.Null(raw);
        Assert.NotEqual(ownerMe.Id, editorMe.Id);
    }

    [Fact]
    public async Task OwnerLinks_OnTripWithTwoOwners_EachServeTheirOwnChapter_UntilSharingGivesBothTheSame()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var alice = factory.CreateCookieClient();
        using var bob = factory.CreateCookieClient();
        using var anon = factory.CreateCookieClient();
        await RegisterAsync(alice, "alice@finalfix.test", "Alice");
        var bobMe = await RegisterAsync(bob, "bob@finalfix.test", "Bob");

        var trip = await CreatePastTripAsync(alice, "Two Owners");
        await TestMembers.AddViaInvitationAsync(alice, bob, trip.Id, bobMe.Email, TripRole.Editor);
        Assert.Equal(HttpStatusCode.OK, (await alice.PatchAsJsonAsync(
            $"/api/trips/{trip.Id}/members/{bobMe.Id}", new UpdateMemberRequest(TripRole.Owner))).StatusCode);

        await WriteNoteAsync(alice, trip.Id, await ActiveChapterAsync(alice, trip.Id), "ALICE_PERSONAL");
        await WriteNoteAsync(bob, trip.Id, await ActiveChapterAsync(bob, trip.Id), "BOB_PERSONAL");
        var aliceLink = await CreateJournalShareAsync(alice, trip.Id, "link");
        var bobLink = await CreateJournalShareAsync(bob, trip.Id, "link");

        var aliceRaw = (await SharedRawAsync(anon, aliceLink))!;
        var bobRaw = (await SharedRawAsync(anon, bobLink))!;
        Assert.Contains("ALICE_PERSONAL", aliceRaw);
        Assert.DoesNotContain("BOB_PERSONAL", aliceRaw);
        Assert.Contains("BOB_PERSONAL", bobRaw);
        Assert.DoesNotContain("ALICE_PERSONAL", bobRaw);

        await SetSharedAsync(alice, trip.Id, true);
        var aliceShared = (await SharedRawAsync(anon, aliceLink))!;
        var bobShared = (await SharedRawAsync(anon, bobLink))!;
        Assert.Contains("ALICE_PERSONAL", aliceShared);
        Assert.Contains("ALICE_PERSONAL", bobShared);
        Assert.DoesNotContain("BOB_PERSONAL", bobShared);

        await SetSharedAsync(alice, trip.Id, false);
        await WriteNoteAsync(alice, trip.Id, await ActiveChapterAsync(alice, trip.Id), "ALICE_ALONE_AGAIN");
        Assert.Contains("ALICE_ALONE_AGAIN", (await SharedRawAsync(anon, aliceLink))!);
        Assert.Contains("ALICE_PERSONAL", (await SharedRawAsync(anon, bobLink))!);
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

        var trip = await CreatePastTripAsync(alice, "Revoke On Demotion");
        await TestMembers.AddViaInvitationAsync(alice, bob, trip.Id, bobMe.Email, TripRole.Editor);
        var memberUrl = $"/api/trips/{trip.Id}/members/{bobMe.Id}";
        Assert.Equal(HttpStatusCode.OK, (await alice.PatchAsJsonAsync(memberUrl, new UpdateMemberRequest(TripRole.Owner))).StatusCode);
        await WriteNoteAsync(bob, trip.Id, await ActiveChapterAsync(bob, trip.Id), "BOB_PERSONAL");
        var bobLink = await CreateJournalShareAsync(bob, trip.Id, "link");
        var aliceLink = await CreateJournalShareAsync(alice, trip.Id, "link");
        Assert.Contains("BOB_PERSONAL", (await SharedRawAsync(anon, bobLink))!);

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
        var trip = await CreatePastTripAsync(alice, "Full Trip Demotion");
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
}
