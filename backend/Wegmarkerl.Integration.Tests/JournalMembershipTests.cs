using System.Net;
using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.DependencyInjection;
using Wegmarkerl.Businesslogic.Rules;
using Wegmarkerl.DataAccess.Persistence;
using Wegmarkerl.Entities;
using Wegmarkerl.Entities.DTOs;
using Wegmarkerl.Entities.Enums;
using Xunit;
using static Wegmarkerl.Integration.Tests.JournalTestApi;
using static Wegmarkerl.Integration.Tests.TestApi;

namespace Wegmarkerl.Integration.Tests;

public sealed class JournalMembershipTests
{
    private sealed class BeforeChapterSave : SaveChangesInterceptor
    {
        public Func<Task>? Run { get; set; }

        public override async ValueTask<InterceptionResult<int>> SavingChangesAsync(
            DbContextEventData eventData, InterceptionResult<int> result, CancellationToken cancellationToken = default)
        {
            if (Run is { } run && eventData.Context!.ChangeTracker.Entries<JournalChapter>().Any(e => e.State == EntityState.Modified))
            {
                Run = null;
                await run();
            }

            return result;
        }
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task SaveThatCrossesARemovalOrSharingOff_IsRefusedWithoutTheSharedDocument(bool removal)
    {
        var race = new BeforeChapterSave();
        using var stage = await JournalStage.CreateAsync(samiJoined: true, interceptor: race);
        var shared = await ActiveChapterAsync(stage.Sami, stage.TripId);
        race.Run = () => removal
            ? ActOnPersonAsync(stage.Lena, stage.TripId, stage.SamiId, JournalPersonAction.Remove)
            : SetSharedAsync(stage.Lena, stage.TripId, false);

        var resp = await stage.Sami.PutAsJsonAsync(
            $"/api/trips/{stage.TripId}/journal/chapter",
            new SaveJournalChapterRequest(shared.Id, shared.Revision, shared.DocumentJson.Replace("LENA_NOTE", "TOO_LATE")));

        Assert.Null(race.Run);
        Assert.Equal(HttpStatusCode.Forbidden, resp.StatusCode);
        Assert.DoesNotContain("LENA_NOTE", await resp.Content.ReadAsStringAsync());
        Assert.DoesNotContain("TOO_LATE", (await ActiveChapterAsync(stage.Lena, stage.TripId)).DocumentJson);
    }

    [Fact]
    public async Task Accepting_ArchivesTheOwnChapterAndJoinsTheSharedOne()
    {
        using var stage = await JournalStage.CreateAsync(sharing: true);
        var before = await stage.TripAsync(stage.Sami);
        Assert.Equal((JournalMemberState.Invited, false), (before.Sharing!.State, before.ActiveChapter!.IsShared));
        Assert.Equal(["Lena"], before.Sharing.SharedWith);

        var joined = await AnswerAsync(stage.Sami, stage.TripId, JournalMembershipAnswer.Accept);

        Assert.True(joined.ActiveChapter!.IsShared);
        Assert.Contains("LENA_NOTE", joined.ActiveChapter.DocumentJson);
        Assert.Equal((JournalMemberState.Joined, true, 1), (joined.Sharing.State, joined.Sharing.InSharedChapter, joined.Sharing.ArchivedChapterCount));
        Assert.Equal(before.ActiveChapter.Id, Assert.Single(await ArchiveAsync(stage.Sami, stage.TripId)).ChapterId);
        Assert.Equal(["Sami"], (await stage.TripAsync(stage.Lena)).Sharing!.SharedWith);
    }

    [Fact]
    public async Task Declining_KeepsTheOwnChapter_UntilInvitedAgain()
    {
        using var stage = await JournalStage.CreateAsync(sharing: true);

        var declined = await AnswerAsync(stage.Sami, stage.TripId, JournalMembershipAnswer.Decline);
        Assert.Equal(JournalMemberState.Declined, declined.Sharing.State);
        Assert.Contains("SAMI_OWN", declined.ActiveChapter!.DocumentJson);

        await ActOnPersonAsync(stage.Lena, stage.TripId, stage.SamiId, JournalPersonAction.Invite);
        var invited = (await stage.TripAsync(stage.Sami)).Sharing!;
        Assert.Equal(JournalMemberState.Invited, invited.State);
        Assert.True(invited.StateChangedAt > declined.Sharing.StateChangedAt);
    }

    [Fact]
    public async Task LeavingWithCopy_ContinuesAloneFromThatMoment_AndReturningArchivesIt()
    {
        using var stage = await JournalStage.CreateAsync(samiJoined: true);
        await stage.WriteAsync(stage.Sami, "TOGETHER");

        var left = await AnswerAsync(stage.Sami, stage.TripId, JournalMembershipAnswer.LeaveWithCopy);
        Assert.Equal((JournalMemberState.Left, false), (left.Sharing.State, left.ActiveChapter!.IsShared));
        Assert.Contains("TOGETHER", left.ActiveChapter.DocumentJson);

        await stage.WriteAsync(stage.Sami, "SAMI_ALONE");
        await stage.WriteAsync(stage.Lena, "LENA_LATER");
        Assert.DoesNotContain("LENA_LATER", (await ActiveChapterAsync(stage.Sami, stage.TripId)).DocumentJson);
        Assert.DoesNotContain("SAMI_ALONE", (await ActiveChapterAsync(stage.Lena, stage.TripId)).DocumentJson);

        var back = await AnswerAsync(stage.Sami, stage.TripId, JournalMembershipAnswer.Return);
        Assert.Contains("LENA_LATER", back.ActiveChapter!.DocumentJson);
        Assert.Equal(2, back.Sharing.ArchivedChapterCount);
    }

    [Fact]
    public async Task LeavingWithoutCopy_LeavesOneWaitingThatBecomesTheOwnChapterWhenTaken()
    {
        using var stage = await JournalStage.CreateAsync(samiJoined: true);

        var left = await AnswerAsync(stage.Sami, stage.TripId, JournalMembershipAnswer.LeaveWithoutCopy);
        Assert.Null(left.ActiveChapter);
        Assert.Equal(JournalCopyReason.Left, left.Sharing.WaitingCopy!.Reason);
        await stage.WriteAsync(stage.Lena, "LENA_LATER");
        Assert.Null((await stage.TripAsync(stage.Sami)).ActiveChapter);

        var taken = await TakeCopyAsync(stage.Sami, stage.TripId);
        Assert.Equal(left.Sharing.WaitingCopy.ChapterId, taken.ActiveChapter!.Id);
        Assert.Contains("LENA_NOTE", taken.ActiveChapter.DocumentJson);
        Assert.Null(taken.Sharing.WaitingCopy);

        var again = await stage.Sami.PostAsync($"/api/trips/{stage.TripId}/journal/copy", null);
        Assert.Equal(HttpStatusCode.Conflict, again.StatusCode);
    }

    [Fact]
    public async Task ReturningWhileACopyWaits_ArchivesThatCopy()
    {
        using var stage = await JournalStage.CreateAsync(samiJoined: true);
        var left = await AnswerAsync(stage.Sami, stage.TripId, JournalMembershipAnswer.LeaveWithoutCopy);

        await AnswerAsync(stage.Sami, stage.TripId, JournalMembershipAnswer.Return);

        var archived = (await ArchiveAsync(stage.Sami, stage.TripId)).Single(c => c.ChapterId == left.Sharing.WaitingCopy!.ChapterId);
        Assert.True(archived.IsUntakenCopy);
    }

    [Fact]
    public async Task RemovedPerson_LosesTheSharedChapterAtOnce_AndSavesUnsavedEditsIntoTheWaitingCopyOnly()
    {
        using var stage = await JournalStage.CreateAsync(samiJoined: true);
        var shared = await stage.WriteAsync(stage.Sami, "TOGETHER");

        await ActOnPersonAsync(stage.Lena, stage.TripId, stage.SamiId, JournalPersonAction.Remove);

        var late = await stage.Sami.PutAsJsonAsync(
            $"/api/trips/{stage.TripId}/journal/chapter",
            new SaveJournalChapterRequest(shared.Id, shared.Revision, shared.DocumentJson));
        Assert.Equal(HttpStatusCode.Forbidden, late.StatusCode);
        var news = await stage.Sami.GetAsync(
            $"/api/trips/{stage.TripId}/journal/chapter?chapterId={shared.Id}&revision={shared.Revision}");
        Assert.Equal(HttpStatusCode.NotFound, news.StatusCode);

        var trip = await stage.TripAsync(stage.Sami);
        Assert.Null(trip.ActiveChapter);
        Assert.Equal((JournalCopyReason.Removed, "Lena"), (trip.Sharing!.WaitingCopy!.Reason, trip.Sharing.WaitingCopy.CausedByDisplayName));

        await WriteNoteAsync(stage.Sami, stage.TripId, await WaitingCopyAsync(stage.Sami, stage.TripId), "TYPED_LAST");
        Assert.NotNull((await stage.TripAsync(stage.Sami)).Sharing!.WaitingCopy);
        Assert.DoesNotContain("TYPED_LAST", (await ActiveChapterAsync(stage.Lena, stage.TripId)).DocumentJson);
        Assert.Equal(HttpStatusCode.NotFound, (await stage.Lena.GetAsync($"/api/trips/{stage.TripId}/journal/copy")).StatusCode);

        Assert.Equal(HttpStatusCode.Conflict, (await SendAnswerAsync(stage.Sami, stage.TripId, JournalMembershipAnswer.Return)).StatusCode);
        Assert.Contains("TYPED_LAST", (await TakeCopyAsync(stage.Sami, stage.TripId)).ActiveChapter!.DocumentJson);
    }

    [Fact]
    public async Task WaitingCopy_CannotBeWrittenByAnyoneElse()
    {
        using var stage = await JournalStage.CreateAsync(samiJoined: true);
        await AnswerAsync(stage.Sami, stage.TripId, JournalMembershipAnswer.LeaveWithoutCopy);
        var copy = await WaitingCopyAsync(stage.Sami, stage.TripId);

        var resp = await stage.Lena.PutAsJsonAsync(
            $"/api/trips/{stage.TripId}/journal/chapter",
            new SaveJournalChapterRequest(copy.Id, copy.Revision, copy.DocumentJson));

        Assert.Equal(HttpStatusCode.Forbidden, resp.StatusCode);
    }

    [Fact]
    public async Task TurningOff_KeepsTheChapterWithTheActingOwner_CopiesForOwners_AndLeavesCopiesWaitingForEditors()
    {
        using var stage = await JournalStage.CreateAsync(sharing: false);
        var (bob, bobId) = await stage.AddPersonAsync("Bob", TripRole.Owner);
        var (cara, _) = await stage.AddPersonAsync("Cara", TripRole.Editor);
        var bobOwn = await stage.WriteAsync(bob, "BOB_OWN");
        await stage.WriteAsync(cara, "CARA_OWN");
        var shared = (await SetSharedAsync(stage.Lena, stage.TripId, true)).ActiveChapter!;
        await AnswerAsync(stage.Sami, stage.TripId, JournalMembershipAnswer.Accept);
        Assert.Equal(shared.Id, (await ActiveChapterAsync(bob, stage.TripId)).Id);
        Assert.Equal(bobOwn.Id, Assert.Single(await ArchiveAsync(bob, stage.TripId)).ChapterId);
        await stage.WriteAsync(stage.Sami, "TOGETHER");

        var off = await SetSharedAsync(bob, stage.TripId, false);

        Assert.Equal((shared.Id, bobId), (off.ActiveChapter!.Id, off.ActiveChapter.OwnerUserId));
        var lena = await stage.TripAsync(stage.Lena);
        Assert.NotEqual(shared.Id, lena.ActiveChapter!.Id);
        Assert.Contains("TOGETHER", lena.ActiveChapter.DocumentJson);
        var sami = await stage.TripAsync(stage.Sami);
        Assert.Null(sami.ActiveChapter);
        Assert.Equal((JournalCopyReason.SharingOff, "Bob"), (sami.Sharing!.WaitingCopy!.Reason, sami.Sharing.WaitingCopy.CausedByDisplayName));
        Assert.Empty(sami.Sharing.SharedWith);
        var caraTrip = await stage.TripAsync(cara);
        Assert.Contains("CARA_OWN", caraTrip.ActiveChapter!.DocumentJson);
        Assert.Null(caraTrip.Sharing!.WaitingCopy);

        var people = await stage.Lena.GetFromJsonAsync<JournalPeopleDto>($"/api/trips/{stage.TripId}/journal/people", JsonOptions);
        Assert.All(people!.People, p => Assert.Equal((JournalMemberState.None, false), (p.State, p.InSharedChapter)));
    }

    [Theory]
    [InlineData(JournalMembershipAnswer.Decline)]
    [InlineData(JournalMembershipAnswer.Accept)]
    public async Task TurningOnAgain_InvitesEverybodyAfresh(JournalMembershipAnswer firstAnswer)
    {
        using var stage = await JournalStage.CreateAsync(sharing: true);
        await AnswerAsync(stage.Sami, stage.TripId, firstAnswer);
        await SetSharedAsync(stage.Lena, stage.TripId, false);

        await SetSharedAsync(stage.Lena, stage.TripId, true);

        var sami = await stage.TripAsync(stage.Sami);
        Assert.Equal(JournalMemberState.Invited, sami.Sharing!.State);
        Assert.Equal(firstAnswer == JournalMembershipAnswer.Accept, sami.Sharing.WaitingCopy is not null);
        await AnswerAsync(stage.Sami, stage.TripId, JournalMembershipAnswer.Accept);
        Assert.Null((await stage.TripAsync(stage.Sami)).Sharing!.WaitingCopy);
    }

    [Fact]
    public async Task OwnerWithOnlyAWaitingCopy_SharesThatCopy()
    {
        using var stage = await JournalStage.CreateAsync(samiJoined: true);
        await SetSharedAsync(stage.Lena, stage.TripId, false);
        await SetRoleAsync(stage.Lena, stage.TripId, stage.SamiId, TripRole.Owner);
        var copy = (await stage.TripAsync(stage.Sami)).Sharing!.WaitingCopy!;

        var on = await SetSharedAsync(stage.Sami, stage.TripId, true);

        Assert.Equal((copy.ChapterId, true), (on.ActiveChapter!.Id, on.ActiveChapter.IsShared));
        Assert.Null(on.Sharing.WaitingCopy);
    }

    [Fact]
    public async Task RoleChanges_WhileSharing_MoveThePersonInOrOut()
    {
        using var stage = await JournalStage.CreateAsync(samiJoined: true);

        await SetRoleAsync(stage.Lena, stage.TripId, stage.SamiId, TripRole.Viewer);
        var viewer = await stage.TripAsync(stage.Sami);
        Assert.Equal((JournalMemberState.None, JournalCopyReason.Removed), (viewer.Sharing!.State, viewer.Sharing.WaitingCopy!.Reason));
        Assert.Contains("LENA_NOTE", (await TakeCopyAsync(stage.Sami, stage.TripId)).ActiveChapter!.DocumentJson);

        await SetRoleAsync(stage.Lena, stage.TripId, stage.SamiId, TripRole.Editor);
        Assert.Equal(JournalMemberState.Invited, (await stage.TripAsync(stage.Sami)).Sharing!.State);

        await SetRoleAsync(stage.Lena, stage.TripId, stage.SamiId, TripRole.Owner);
        var owner = await stage.TripAsync(stage.Sami);
        Assert.True(owner.ActiveChapter!.IsShared);
        Assert.Equal(2, owner.Sharing!.ArchivedChapterCount);

        await SetRoleAsync(stage.Lena, stage.TripId, stage.SamiId, TripRole.Editor);
        var editor = await stage.TripAsync(stage.Sami);
        Assert.Equal((JournalMemberState.Joined, true), (editor.Sharing!.State, editor.ActiveChapter!.IsShared));
    }

    [Fact]
    public async Task EditorWhoWasNotIn_BecomesViewerWithoutACopy()
    {
        using var stage = await JournalStage.CreateAsync(sharing: true);

        await SetRoleAsync(stage.Lena, stage.TripId, stage.SamiId, TripRole.Viewer);

        var sami = await stage.TripAsync(stage.Sami);
        Assert.Equal(JournalMemberState.None, sami.Sharing!.State);
        Assert.Null(sami.Sharing.WaitingCopy);
        Assert.Contains("SAMI_OWN", sami.ActiveChapter!.DocumentJson);
    }

    [Fact]
    public async Task NewMembers_WhileSharing_StartInvitedAsEditorsOnly()
    {
        using var stage = await JournalStage.CreateAsync(sharing: true);

        var (editor, _) = await stage.AddPersonAsync("Nina", TripRole.Editor);
        var (viewer, _) = await stage.AddPersonAsync("Mara", TripRole.Viewer);

        Assert.Equal(JournalMemberState.Invited, (await stage.TripAsync(editor)).Sharing!.State);
        Assert.Equal(JournalMemberState.None, (await stage.TripAsync(viewer)).Sharing!.State);
    }

    [Fact]
    public async Task WithdrawnInvitation_RefusesTheAnswerWithTheCurrentState()
    {
        using var stage = await JournalStage.CreateAsync(sharing: true);
        await ActOnPersonAsync(stage.Lena, stage.TripId, stage.SamiId, JournalPersonAction.Withdraw);

        var resp = await SendAnswerAsync(stage.Sami, stage.TripId, JournalMembershipAnswer.Accept);

        Assert.Equal(HttpStatusCode.Conflict, resp.StatusCode);
        var conflict = (await resp.Content.ReadFromJsonAsync<JournalMembershipConflictDto>(JsonOptions))!;
        Assert.Equal(JournalMemberState.None, conflict.State.Sharing.State);
        Assert.Contains("SAMI_OWN", conflict.State.ActiveChapter!.DocumentJson);
    }

    [Fact]
    public async Task PeopleActions_ThatNoLongerFit_AnswerWithTheCurrentPeople()
    {
        using var stage = await JournalStage.CreateAsync(sharing: true);
        var (_, viewerId) = await stage.AddPersonAsync("Mara", TripRole.Viewer);
        var lenaId = (await stage.Lena.GetFromJsonAsync<JournalPeopleDto>($"/api/trips/{stage.TripId}/journal/people", JsonOptions))!
            .People.Single(p => p.Role == TripRole.Owner).UserId;

        foreach (var (target, action) in new[]
        {
            (stage.SamiId, JournalPersonAction.Remove),
            (stage.SamiId, JournalPersonAction.Invite),
            (viewerId, JournalPersonAction.Invite),
            (lenaId, JournalPersonAction.Remove)
        })
        {
            var resp = await SendPersonActionAsync(stage.Lena, stage.TripId, target, action);
            Assert.Equal(HttpStatusCode.Conflict, resp.StatusCode);
            Assert.Equal(3, (await resp.Content.ReadFromJsonAsync<JournalPeopleConflictDto>(JsonOptions))!.People.People.Count);
        }

        Assert.Equal(HttpStatusCode.NotFound, (await SendPersonActionAsync(
            stage.Lena, stage.TripId, Guid.NewGuid(), JournalPersonAction.Invite)).StatusCode);
    }

    [Fact]
    public async Task OnlyOwnersManagePeople_AndOnlyMembersSeeThem()
    {
        using var stage = await JournalStage.CreateAsync(sharing: true);
        var stranger = stage.NewClient();
        await RegisterAsync(stranger, "stranger@stage.test", "Stranger");

        Assert.Equal(HttpStatusCode.Forbidden, (await SendPersonActionAsync(
            stage.Sami, stage.TripId, stage.SamiId, JournalPersonAction.Invite)).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await SendAnswerAsync(
            stage.Lena, stage.TripId, JournalMembershipAnswer.LeaveWithCopy)).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await stage.Sami.PutAsJsonAsync(
            $"/api/trips/{stage.TripId}/journal/membership", new { })).StatusCode);

        var outside = await stranger.GetAsync($"/api/trips/{stage.TripId}/journal/people");
        Assert.True(outside.StatusCode is HttpStatusCode.NotFound or HttpStatusCode.Forbidden);
        Assert.DoesNotContain("@stage.test", await stage.Sami.GetStringAsync($"/api/trips/{stage.TripId}/journal/people"));
    }

    [Fact]
    public async Task JoiningAtTheArchiveLimit_IsRefusedAndChangesNothing()
    {
        using var stage = await JournalStage.CreateAsync(sharing: true);
        using (var scope = stage.Factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<WegmarkerlDbContext>();
            var now = DateTimeOffset.UtcNow;
            for (var i = 0; i < JournalMembershipRules.MaxArchivedChapters; i++)
            {
                var chapter = JournalChapterFactory.Create(stage.TripId, stage.SamiId, "{}", 1, stage.SamiId, now);
                chapter.Archive(now);
                db.JournalChapters.Add(chapter);
            }

            await db.SaveChangesAsync();
        }

        Assert.Equal(HttpStatusCode.BadRequest, (await SendAnswerAsync(
            stage.Sami, stage.TripId, JournalMembershipAnswer.Accept)).StatusCode);
        var sami = await stage.TripAsync(stage.Sami);
        Assert.Equal(JournalMemberState.Invited, sami.Sharing!.State);
        Assert.Contains("SAMI_OWN", sami.ActiveChapter!.DocumentJson);

        var first = (await ArchiveAsync(stage.Sami, stage.TripId))[0];
        Assert.Equal(HttpStatusCode.NoContent, (await stage.Sami.DeleteAsync(
            $"/api/trips/{stage.TripId}/journal/archive/{first.ChapterId}")).StatusCode);
        await AnswerAsync(stage.Sami, stage.TripId, JournalMembershipAnswer.Accept);
    }
}
