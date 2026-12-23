using Microsoft.EntityFrameworkCore;
using Wegmarkerl.Businesslogic.Helpers;
using Wegmarkerl.Businesslogic.Interfaces;
using Wegmarkerl.Businesslogic.Rules;
using Wegmarkerl.DataAccess.Interfaces;
using Wegmarkerl.Entities;
using Wegmarkerl.Entities.DTOs;
using Wegmarkerl.Entities.Enums;

namespace Wegmarkerl.Businesslogic.Services;

public sealed class JournalMembershipService(
    IWegmarkerlDbContext db,
    ITripAuthorizationService auth,
    JournalService journalService,
    TimeProvider timeProvider)
{
    private sealed class StepNoLongerFitsException : Exception;

    public async Task<JournalPeopleDto> GetPeopleAsync(Guid tripId, Guid userId, CancellationToken cancellationToken = default)
    {
        await auth.EnsureCanReadAsync(tripId, userId, cancellationToken);
        return await JournalSharingLoader.LoadPeopleAsync(db, tripId, cancellationToken);
    }

    public async Task<JournalChapterStateDto> SetSharingAsync(
        Guid tripId,
        Guid userId,
        bool enabled,
        bool sharePrivateNote,
        CancellationToken cancellationToken = default)
    {
        await JournalChapterMoves.RunAsync(
            db,
            async () =>
            {
                await auth.EnsureIsOwnerAsync(tripId, userId, cancellationToken);
                var trip = await db.Trips.FirstOrDefaultAsync(t => t.Id == tripId, cancellationToken)
                    ?? throw new NotFoundException("Trip not found.");
                if (trip.SharedJournalEnabled != enabled)
                {
                    var members = await db.TripMembers.Where(m => m.TripId == tripId).ToListAsync(cancellationToken);
                    await (enabled
                        ? TurnOnAsync(trip, members, userId, sharePrivateNote, cancellationToken)
                        : TurnOffAsync(trip, members, userId, cancellationToken));
                }

                return true;
            },
            cancellationToken,
            copiesSharedOfTrip: enabled ? null : tripId);

        return await LoadStateAsync(tripId, userId, cancellationToken);
    }

    public async Task<JournalChapterStateDto> AnswerAsync(
        Guid tripId,
        Guid userId,
        JournalMembershipAnswer answer,
        CancellationToken cancellationToken = default)
    {
        try
        {
            await JournalChapterMoves.RunAsync(
                db,
                () => ApplyAnswerAsync(tripId, userId, answer, cancellationToken),
                cancellationToken,
                copiesSharedOfTrip: answer is JournalMembershipAnswer.LeaveWithCopy or JournalMembershipAnswer.LeaveWithoutCopy
                    ? tripId
                    : null);
        }
        catch (StepNoLongerFitsException)
        {
            throw await MembershipConflictAsync(tripId, userId, cancellationToken);
        }

        return await LoadStateAsync(tripId, userId, cancellationToken);
    }

    public async Task<JournalPeopleDto> UpdatePersonAsync(
        Guid tripId,
        Guid actingUserId,
        Guid targetUserId,
        JournalPersonAction action,
        CancellationToken cancellationToken = default)
    {
        try
        {
            await JournalChapterMoves.RunAsync(
                db,
                () => ApplyActionAsync(tripId, actingUserId, targetUserId, action, cancellationToken),
                cancellationToken,
                copiesSharedOfTrip: action == JournalPersonAction.Remove ? tripId : null);
        }
        catch (StepNoLongerFitsException)
        {
            db.ClearChangeTracker();
            throw new JournalPeopleConflictException(
                "This person's state has changed.",
                await JournalSharingLoader.LoadPeopleAsync(db, tripId, cancellationToken));
        }

        return await JournalSharingLoader.LoadPeopleAsync(db, tripId, cancellationToken);
    }

    public async Task<JournalChapterDto> GetWaitingCopyAsync(Guid tripId, Guid userId, CancellationToken cancellationToken = default)
    {
        await auth.EnsureCanReadAsync(tripId, userId, cancellationToken);
        var waiting = await JournalChapterMoves.FindOwnAsync(
            db, tripId, userId, JournalChapterState.Waiting, cancellationToken)
            ?? throw new NotFoundException("No copy is waiting.");
        return await journalService.ToChapterDtoAsync(waiting, canEdit: true, null, cancellationToken);
    }

    public async Task<JournalChapterStateDto> TakeWaitingCopyAsync(
        Guid tripId,
        Guid userId,
        CancellationToken cancellationToken = default)
    {
        try
        {
            await JournalChapterMoves.RunAsync(
                db,
                async () =>
                {
                    await auth.EnsureCanReadAsync(tripId, userId, cancellationToken);
                    var waiting = await JournalChapterMoves.FindOwnAsync(
                        db, tripId, userId, JournalChapterState.Waiting, cancellationToken)
                        ?? throw new StepNoLongerFitsException();
                    waiting.Take();
                    return await db.SaveChangesAsync(cancellationToken);
                },
                cancellationToken);
        }
        catch (StepNoLongerFitsException)
        {
            throw await MembershipConflictAsync(tripId, userId, cancellationToken);
        }

        return await LoadStateAsync(tripId, userId, cancellationToken);
    }

    private async Task TurnOnAsync(
        Trip trip,
        IReadOnlyList<TripMember> members,
        Guid actingUserId,
        bool sharePrivateNote,
        CancellationToken cancellationToken)
    {
        var now = timeProvider.GetUtcNow();
        if (await JournalChapterMoves.FindSharedAsync(db, trip.Id, cancellationToken) is { } leftover)
        {
            leftover.MoveTo(actingUserId);
            leftover.Archive(now);
            await db.SaveChangesAsync(cancellationToken);
        }

        var chapter = await JournalChapterMoves.FindOwnAsync(
                db, trip.Id, actingUserId, JournalChapterState.Active, cancellationToken)
            ?? await JournalChapterMoves.FindOwnAsync(
                db, trip.Id, actingUserId, JournalChapterState.Waiting, cancellationToken);
        if (chapter is null)
        {
            db.JournalChapters.Add(JournalChapterFactory.Create(
                trip.Id,
                null,
                await journalService.NewDocumentJsonAsync(trip.Id, sharePrivateNote ? actingUserId : null, cancellationToken),
                JournalDocumentValidator.CurrentSchemaVersion,
                actingUserId,
                now));
        }
        else
        {
            if (!sharePrivateNote)
            {
                await LeaveOutPrivateNoteAsync(chapter, actingUserId, now, cancellationToken);
            }

            if (chapter.State == JournalChapterState.Waiting)
            {
                chapter.Take();
            }

            chapter.MoveTo(null);
            var ownLinks = await db.ShareLinks
                .Where(s => s.TripId == trip.Id && s.JournalChapterId == chapter.Id)
                .ToListAsync(cancellationToken);
            foreach (var link in ownLinks)
            {
                link.JournalChapterId = null;
            }
        }

        trip.SharedJournalEnabled = true;
        foreach (var member in members)
        {
            member.SetJournalState(JournalMembershipRules.InitialState(true, member.Role), now);
        }

        await db.SaveChangesAsync(cancellationToken);
        foreach (var owner in members.Where(m => m.Role == TripRole.Owner))
        {
            await JournalChapterMoves.ArchiveOwnAsync(db, trip.Id, owner.UserId, now, cancellationToken);
        }
    }

    private async Task LeaveOutPrivateNoteAsync(
        JournalChapter chapter,
        Guid userId,
        DateTimeOffset now,
        CancellationToken cancellationToken)
    {
        // An unreadable chapter may hold the note, so it must not be shared.
        var doc = JournalDocumentJson.TryDeserialize(chapter.DocumentJson)
            ?? throw new ValidationException("The journal chapter could not be read.");
        var removed = JournalLegacyNoteMarker.LeaveOut(doc);
        if (removed.Count == 0)
        {
            return;
        }

        var note = await db.JournalNotes
            .FirstOrDefaultAsync(n => n.TripId == chapter.TripId && n.UserId == userId, cancellationToken);
        var kept = JournalLegacyNoteMarker.KeepIn(note?.Text, removed);
        if (kept != note?.Text)
        {
            if (kept.Length > AtlasService.MaxJournalNoteLength)
            {
                throw new ValidationException($"Journal note must be at most {AtlasService.MaxJournalNoteLength} characters.");
            }

            if (note is null)
            {
                db.JournalNotes.Add(new JournalNote { TripId = chapter.TripId, UserId = userId, Text = kept, UpdatedAt = now });
            }
            else
            {
                note.Text = kept;
                note.UpdatedAt = now;
            }
        }

        chapter.Write(JournalDocumentJson.Serialize(doc), now, userId);
    }

    private async Task TurnOffAsync(
        Trip trip,
        IReadOnlyList<TripMember> members,
        Guid actingUserId,
        CancellationToken cancellationToken)
    {
        var now = timeProvider.GetUtcNow();
        if (await JournalChapterMoves.FindSharedAsync(db, trip.Id, cancellationToken) is { } shared)
        {
            foreach (var member in members.Where(m =>
                m.UserId != actingUserId && JournalMembershipRules.IsInSharedChapter(true, m.Role, m.JournalState)))
            {
                await JournalChapterMoves.CopySharedAsync(
                    db,
                    shared,
                    member.UserId,
                    member.Role == TripRole.Owner ? null : JournalCopyReason.SharingOff,
                    actingUserId,
                    now,
                    cancellationToken);
            }

            await JournalChapterMoves.ArchiveOwnAsync(db, trip.Id, actingUserId, now, cancellationToken);
            shared.MoveTo(actingUserId);
        }

        trip.SharedJournalEnabled = false;
        foreach (var member in members)
        {
            member.SetJournalState(JournalMemberState.None, now);
        }

        await db.SaveChangesAsync(cancellationToken);
    }

    private async Task<bool> ApplyAnswerAsync(
        Guid tripId,
        Guid userId,
        JournalMembershipAnswer answer,
        CancellationToken cancellationToken)
    {
        var role = await auth.EnsureCanEditAsync(tripId, userId, cancellationToken);
        if (role == TripRole.Owner)
        {
            throw new ValidationException("Trip owners are always in the shared chapter.");
        }

        var member = await LoadSharingMemberAsync(tripId, userId, cancellationToken);
        var next = JournalMembershipRules.StateAfterAnswer(member.JournalState, answer) ?? throw new StepNoLongerFitsException();
        var now = timeProvider.GetUtcNow();

        if (next == JournalMemberState.Joined)
        {
            await EnsureArchiveHasRoomAsync(tripId, userId, cancellationToken);
            await JournalChapterMoves.ArchiveOwnAsync(db, tripId, userId, now, cancellationToken);
        }
        else if (next == JournalMemberState.Left)
        {
            await JournalChapterMoves.CopySharedAsync(
                db,
                await RequireSharedAsync(tripId, cancellationToken),
                userId,
                answer == JournalMembershipAnswer.LeaveWithCopy ? null : JournalCopyReason.Left,
                causedByUserId: null,
                now,
                cancellationToken);
        }

        member.SetJournalState(next, now);
        await db.SaveChangesAsync(cancellationToken);
        return true;
    }

    private async Task<bool> ApplyActionAsync(
        Guid tripId,
        Guid actingUserId,
        Guid targetUserId,
        JournalPersonAction action,
        CancellationToken cancellationToken)
    {
        await auth.EnsureIsOwnerAsync(tripId, actingUserId, cancellationToken);
        var member = await LoadSharingMemberAsync(tripId, targetUserId, cancellationToken);
        if (member.Role != TripRole.Editor)
        {
            throw new StepNoLongerFitsException();
        }

        var next = JournalMembershipRules.StateAfterAction(member.JournalState, action) ?? throw new StepNoLongerFitsException();
        var now = timeProvider.GetUtcNow();
        if (next == JournalMemberState.Removed)
        {
            await JournalChapterMoves.CopySharedAsync(
                db,
                await RequireSharedAsync(tripId, cancellationToken),
                targetUserId,
                JournalCopyReason.Removed,
                actingUserId,
                now,
                cancellationToken);
        }

        member.SetJournalState(next, now);
        await db.SaveChangesAsync(cancellationToken);
        return true;
    }

    private async Task<TripMember> LoadSharingMemberAsync(Guid tripId, Guid userId, CancellationToken cancellationToken)
    {
        var member = await db.TripMembers
            .Include(m => m.Trip)
            .FirstOrDefaultAsync(m => m.TripId == tripId && m.UserId == userId, cancellationToken)
            ?? throw new NotFoundException("Trip member not found.");
        return member.Trip!.SharedJournalEnabled ? member : throw new StepNoLongerFitsException();
    }

    private async Task<JournalChapter> RequireSharedAsync(Guid tripId, CancellationToken cancellationToken) =>
        await JournalChapterMoves.FindSharedAsync(db, tripId, cancellationToken)
        ?? throw new NotFoundException("Journal chapter not found.");

    private async Task EnsureArchiveHasRoomAsync(Guid tripId, Guid userId, CancellationToken cancellationToken)
    {
        var states = await db.JournalChapters
            .Where(c => c.TripId == tripId && c.OwnerUserId == userId)
            .Select(c => c.State)
            .ToListAsync(cancellationToken);
        var archived = states.Count(s => s == JournalChapterState.Archived);
        if (archived < states.Count && archived >= JournalMembershipRules.MaxArchivedChapters)
        {
            throw new ValidationException(
                $"Your archive for this trip holds {JournalMembershipRules.MaxArchivedChapters} chapters. Delete one first.");
        }
    }

    private async Task<JournalMembershipConflictException> MembershipConflictAsync(
        Guid tripId,
        Guid userId,
        CancellationToken cancellationToken)
    {
        db.ClearChangeTracker();
        return new JournalMembershipConflictException(
            "The shared chapter has changed.",
            await LoadStateAsync(tripId, userId, cancellationToken));
    }

    private async Task<JournalChapterStateDto> LoadStateAsync(Guid tripId, Guid userId, CancellationToken cancellationToken)
    {
        var membership = await journalService.LoadMembershipAsync(tripId, userId, cancellationToken);
        var autoFill = await journalService.BuildAutoFillContextAsync(
            tripId, membership.InSharedChapter ? null : userId, cancellationToken);
        var (chapter, _) = await journalService.EnsureAndGetActiveChapterAsync(
            membership, autoFill, displayNamesByUserId: null, cancellationToken);
        var sharing = await JournalSharingLoader.LoadAsync(db, userId, [tripId], cancellationToken);
        return new JournalChapterStateDto(tripId, sharing[tripId], chapter);
    }
}
