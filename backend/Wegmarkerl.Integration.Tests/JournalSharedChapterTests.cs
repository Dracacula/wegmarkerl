using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Mvc.Testing;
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

namespace Wegmarkerl.Integration.Tests;

public sealed class JournalSharedChapterTests
{
    [Fact]
    public async Task SharedJournalCollaboration_OptInConflictOptOutAndViewerForbidden()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        var (app, _) = CreateApp(baseFactory, new DateTimeOffset(2026, 8, 10, 12, 0, 0, TimeSpan.Zero));
        using var _app = app;

        var ownerClient = CreateCookieClient(app);
        var editorClient = CreateCookieClient(app);
        var viewerClient = CreateCookieClient(app);

        await RegisterAsync(ownerClient, "owner@collab.test", "Owner", TestSetup.Token);
        var editor = await RegisterAsync(editorClient, "editor@collab.test", "Editor");
        var viewer = await RegisterAsync(viewerClient, "viewer@collab.test", "Viewer");

        var trip = await CreateTripAsync(ownerClient, "Shared Alps", new DateOnly(2026, 8, 1), new DateOnly(2026, 8, 3));
        await CreateStopAsync(ownerClient, trip.Id, trip.Days[0].Id, "Innsbruck", 47.2692, 11.4041);

        await TestMembers.AddViaInvitationAsync(ownerClient, editorClient, trip.Id, editor.Email, TripRole.Editor);
        await TestMembers.AddViaInvitationAsync(ownerClient, viewerClient, trip.Id, viewer.Email, TripRole.Viewer);

        var ownerJournal1 = (await (await ownerClient.GetAsync("/api/atlas/journal")).Content.ReadFromJsonAsync<JournalResponseDto>(JsonOptions))!;
        var ownerPersonal = ownerJournal1.Trips[0].ActiveChapter!;
        var ownerDoc = JournalDocumentJson.TryDeserialize(ownerPersonal.DocumentJson)!;
        ownerDoc.Pages.SelectMany(p => p.Elements).First(e => e.Type == "note").Text = "Owner initial memory";
        var saveOwnerPersonal = await ownerClient.PutAsJsonAsync(
            $"/api/trips/{trip.Id}/journal/chapter",
            new SaveJournalChapterRequest(ownerPersonal.Id, ownerPersonal.Revision, JournalDocumentJson.Serialize(ownerDoc)));
        Assert.Equal(HttpStatusCode.OK, saveOwnerPersonal.StatusCode);

        var enableResp = await ownerClient.PatchAsJsonAsync(
            $"/api/trips/{trip.Id}/journal/settings",
            new UpdateJournalSettingsRequest(true));
        Assert.Equal(HttpStatusCode.OK, enableResp.StatusCode);
        var enabledState = (await enableResp.Content.ReadFromJsonAsync<JournalChapterStateDto>(JsonOptions))!;
        Assert.True(enabledState.SharedJournalEnabled);
        Assert.True(enabledState.ActiveChapter.IsShared);
        Assert.Contains("Owner initial memory", enabledState.ActiveChapter.DocumentJson);

        var viewerOptIn = await viewerClient.PutAsJsonAsync(
            $"/api/trips/{trip.Id}/journal/membership",
            new UpdateJournalMembershipRequest(true));
        Assert.Equal(HttpStatusCode.Forbidden, viewerOptIn.StatusCode);

        var viewerEditShared = await viewerClient.PutAsJsonAsync(
            $"/api/trips/{trip.Id}/journal/chapter",
            new SaveJournalChapterRequest(enabledState.ActiveChapter.Id, enabledState.ActiveChapter.Revision, enabledState.ActiveChapter.DocumentJson));
        Assert.Equal(HttpStatusCode.Forbidden, viewerEditShared.StatusCode);

        var editorOptInResp = await editorClient.PutAsJsonAsync(
            $"/api/trips/{trip.Id}/journal/membership",
            new UpdateJournalMembershipRequest(true));
        Assert.Equal(HttpStatusCode.OK, editorOptInResp.StatusCode);
        var editorSharedState = (await editorOptInResp.Content.ReadFromJsonAsync<JournalChapterStateDto>(JsonOptions))!;
        Assert.Equal(enabledState.ActiveChapter.Id, editorSharedState.ActiveChapter.Id);
        Assert.True(editorSharedState.ActiveChapter.IsShared);
        Assert.True(editorSharedState.ActiveChapter.CanEdit);

        var sharedDoc = JournalDocumentJson.TryDeserialize(editorSharedState.ActiveChapter.DocumentJson)!;
        sharedDoc.Pages.SelectMany(p => p.Elements).First(e => e.Type == "note").Text = "Co-edited by Editor";
        var editorSaveResp = await editorClient.PutAsJsonAsync(
            $"/api/trips/{trip.Id}/journal/chapter",
            new SaveJournalChapterRequest(editorSharedState.ActiveChapter.Id, editorSharedState.ActiveChapter.Revision, JournalDocumentJson.Serialize(sharedDoc)));
        Assert.Equal(HttpStatusCode.OK, editorSaveResp.StatusCode);
        var afterEditorSave = (await editorSaveResp.Content.ReadFromJsonAsync<JournalChapterDto>(JsonOptions))!;
        Assert.Equal(editorSharedState.ActiveChapter.Revision + 1, afterEditorSave.Revision);

        var staleSaveResp = await ownerClient.PutAsJsonAsync(
            $"/api/trips/{trip.Id}/journal/chapter",
            new SaveJournalChapterRequest(enabledState.ActiveChapter.Id, enabledState.ActiveChapter.Revision, enabledState.ActiveChapter.DocumentJson));
        Assert.Equal(HttpStatusCode.Conflict, staleSaveResp.StatusCode);
        var conflict = (await staleSaveResp.Content.ReadFromJsonAsync<JournalConflictResponseDto>(JsonOptions))!;
        Assert.Equal(afterEditorSave.Revision, conflict.LatestChapter.Revision);
        Assert.Contains("Co-edited by Editor", conflict.LatestChapter.DocumentJson);

        var optOutResp = await editorClient.PutAsJsonAsync(
            $"/api/trips/{trip.Id}/journal/membership",
            new UpdateJournalMembershipRequest(false));
        Assert.Equal(HttpStatusCode.OK, optOutResp.StatusCode);
        var personalState = (await optOutResp.Content.ReadFromJsonAsync<JournalChapterStateDto>(JsonOptions))!;
        Assert.False(personalState.ActiveChapter.IsShared);
        Assert.NotEqual(enabledState.ActiveChapter.Id, personalState.ActiveChapter.Id);

        var personalDoc = JournalDocumentJson.TryDeserialize(personalState.ActiveChapter.DocumentJson)!;
        personalDoc.Pages.SelectMany(p => p.Elements).First(e => e.Type == "note").Text = "Editor private scrapbook";
        var savePersonalResp = await editorClient.PutAsJsonAsync(
            $"/api/trips/{trip.Id}/journal/chapter",
            new SaveJournalChapterRequest(personalState.ActiveChapter.Id, personalState.ActiveChapter.Revision, JournalDocumentJson.Serialize(personalDoc)));
        Assert.Equal(HttpStatusCode.OK, savePersonalResp.StatusCode);

        var ownerReload = (await (await ownerClient.GetAsync("/api/atlas/journal")).Content.ReadFromJsonAsync<JournalResponseDto>(JsonOptions))!;
        Assert.Contains("Co-edited by Editor", ownerReload.Trips[0].ActiveChapter!.DocumentJson);
        Assert.DoesNotContain("Editor private scrapbook", ownerReload.Trips[0].ActiveChapter!.DocumentJson);
    }

    [Fact]
    public async Task SharedJournalSwitch_NeverLosesTheOwnersPersonalEdits()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var owner = factory.CreateCookieClient();
        await RegisterAsync(owner, "switch@finalfix.test", "Owner");
        var trip = await CreatePastTripAsync(owner, "Switch");

        var personal = await WriteNoteAsync(owner, trip.Id, await ActiveChapterAsync(owner, trip.Id), "VERSION_ONE");
        var shared = (await SetSharedAsync(owner, trip.Id, true)).ActiveChapter;
        Assert.True(shared.IsShared);
        Assert.Contains("VERSION_ONE", shared.DocumentJson);
        var sharedWork = await WriteNoteAsync(owner, trip.Id, shared, "SHARED_WORK");

        var backToPersonal = (await SetSharedAsync(owner, trip.Id, false)).ActiveChapter;
        Assert.Equal(personal.Id, backToPersonal.Id);
        Assert.Equal(personal.Revision, backToPersonal.Revision);
        Assert.Contains("VERSION_ONE", backToPersonal.DocumentJson);
        Assert.DoesNotContain("SHARED_WORK", backToPersonal.DocumentJson);

        var personalEdit = await WriteNoteAsync(owner, trip.Id, backToPersonal, "VERSION_TWO_PERSONAL");
        var offAgain = (await SetSharedAsync(owner, trip.Id, false)).ActiveChapter;
        Assert.Equal(personalEdit.Revision, offAgain.Revision);
        Assert.Contains("VERSION_TWO_PERSONAL", offAgain.DocumentJson);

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
    public async Task SharedJournalOff_KeepsEveryOwnersPersonalChapter_AndCopiesOnlyToOwnersWithoutOne()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var alice = factory.CreateCookieClient();
        using var bob = factory.CreateCookieClient();
        using var carol = factory.CreateCookieClient();
        await RegisterAsync(alice, "alice3@finalfix.test", "Alice");
        var bobMe = await RegisterAsync(bob, "bob3@finalfix.test", "Bob");
        var carolMe = await RegisterAsync(carol, "carol3@finalfix.test", "Carol");

        var trip = await CreatePastTripAsync(alice, "Three Owners");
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
}
