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
    public async Task SharedChapter_JoinEditConflictLeaveAndViewerForbidden()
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
        Assert.True(enabledState.Sharing.Enabled);
        Assert.True(enabledState.ActiveChapter!.IsShared);
        Assert.Contains("Owner initial memory", enabledState.ActiveChapter!.DocumentJson);

        var viewerOptIn = await SendAnswerAsync(viewerClient, trip.Id, JournalMembershipAnswer.Accept);
        Assert.Equal(HttpStatusCode.Forbidden, viewerOptIn.StatusCode);

        var viewerEditShared = await viewerClient.PutAsJsonAsync(
            $"/api/trips/{trip.Id}/journal/chapter",
            new SaveJournalChapterRequest(enabledState.ActiveChapter!.Id, enabledState.ActiveChapter!.Revision, enabledState.ActiveChapter!.DocumentJson));
        Assert.Equal(HttpStatusCode.Forbidden, viewerEditShared.StatusCode);

        var editorSharedState = await AnswerAsync(editorClient, trip.Id, JournalMembershipAnswer.Accept);
        Assert.Equal(enabledState.ActiveChapter!.Id, editorSharedState.ActiveChapter!.Id);
        Assert.True(editorSharedState.ActiveChapter!.IsShared);
        Assert.True(editorSharedState.ActiveChapter!.CanEdit);

        var sharedDoc = JournalDocumentJson.TryDeserialize(editorSharedState.ActiveChapter!.DocumentJson)!;
        sharedDoc.Pages.SelectMany(p => p.Elements).First(e => e.Type == "note").Text = "Co-edited by Editor";
        var editorSaveResp = await editorClient.PutAsJsonAsync(
            $"/api/trips/{trip.Id}/journal/chapter",
            new SaveJournalChapterRequest(editorSharedState.ActiveChapter!.Id, editorSharedState.ActiveChapter!.Revision, JournalDocumentJson.Serialize(sharedDoc)));
        Assert.Equal(HttpStatusCode.OK, editorSaveResp.StatusCode);
        var afterEditorSave = (await editorSaveResp.Content.ReadFromJsonAsync<JournalChapterDto>(JsonOptions))!;
        Assert.Equal(editorSharedState.ActiveChapter!.Revision + 1, afterEditorSave.Revision);

        var staleSaveResp = await ownerClient.PutAsJsonAsync(
            $"/api/trips/{trip.Id}/journal/chapter",
            new SaveJournalChapterRequest(enabledState.ActiveChapter!.Id, enabledState.ActiveChapter!.Revision, enabledState.ActiveChapter!.DocumentJson));
        Assert.Equal(HttpStatusCode.Conflict, staleSaveResp.StatusCode);
        var conflict = (await staleSaveResp.Content.ReadFromJsonAsync<JournalConflictResponseDto>(JsonOptions))!;
        Assert.Equal(afterEditorSave.Revision, conflict.LatestChapter.Revision);
        Assert.Contains("Co-edited by Editor", conflict.LatestChapter.DocumentJson);

        var personalState = await AnswerAsync(editorClient, trip.Id, JournalMembershipAnswer.LeaveWithCopy);
        Assert.Contains("Co-edited by Editor", personalState.ActiveChapter!.DocumentJson);
        Assert.False(personalState.ActiveChapter!.IsShared);
        Assert.NotEqual(enabledState.ActiveChapter!.Id, personalState.ActiveChapter!.Id);

        var personalDoc = JournalDocumentJson.TryDeserialize(personalState.ActiveChapter!.DocumentJson)!;
        personalDoc.Pages.SelectMany(p => p.Elements).First(e => e.Type == "note").Text = "Editor private scrapbook";
        var savePersonalResp = await editorClient.PutAsJsonAsync(
            $"/api/trips/{trip.Id}/journal/chapter",
            new SaveJournalChapterRequest(personalState.ActiveChapter!.Id, personalState.ActiveChapter!.Revision, JournalDocumentJson.Serialize(personalDoc)));
        Assert.Equal(HttpStatusCode.OK, savePersonalResp.StatusCode);

        var ownerReload = (await (await ownerClient.GetAsync("/api/atlas/journal")).Content.ReadFromJsonAsync<JournalResponseDto>(JsonOptions))!;
        Assert.Contains("Co-edited by Editor", ownerReload.Trips[0].ActiveChapter!.DocumentJson);
        Assert.DoesNotContain("Editor private scrapbook", ownerReload.Trips[0].ActiveChapter!.DocumentJson);
    }

    [Fact]
    public async Task SwitchingSharingOnAndOff_KeepsTheOwnerInTheSameChapter()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var owner = factory.CreateCookieClient();
        await RegisterAsync(owner, "switch@finalfix.test", "Owner");
        var trip = await CreatePastTripAsync(owner, "Switch");
        var own = await WriteNoteAsync(owner, trip.Id, await ActiveChapterAsync(owner, trip.Id), "ALONE");

        var shared = (await SetSharedAsync(owner, trip.Id, true)).ActiveChapter!;
        Assert.Equal((own.Id, true), (shared.Id, shared.IsShared));
        await WriteNoteAsync(owner, trip.Id, shared, "TOGETHER");
        Assert.Equal(shared.Id, (await SetSharedAsync(owner, trip.Id, true)).ActiveChapter!.Id);

        foreach (var _ in new[] { "off", "off again" })
        {
            var after = await SetSharedAsync(owner, trip.Id, false);
            Assert.Equal((own.Id, false), (after.ActiveChapter!.Id, after.ActiveChapter.IsShared));
            Assert.Contains("TOGETHER", after.ActiveChapter.DocumentJson);
            Assert.Equal(0, after.Sharing.ArchivedChapterCount);
        }
    }
}
