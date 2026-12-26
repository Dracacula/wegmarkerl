using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Wegmarkerl.API.Auth;
using Wegmarkerl.API.Middleware;
using Wegmarkerl.Businesslogic.Helpers;
using Wegmarkerl.Businesslogic.Services;
using Wegmarkerl.Entities.DTOs;

namespace Wegmarkerl.API.Controllers;

[ApiController]
[Route("api/atlas")]
[Authorize]
public sealed class AtlasController(
    AtlasService atlasService,
    JournalReadService journalReadService,
    JournalService journalService,
    JournalMembershipService journalMembershipService,
    JournalArchiveService journalArchiveService,
    JournalBookService journalBookService) : ControllerBase
{
    [HttpGet]
    public async Task<IActionResult> Get(CancellationToken ct) =>
        Ok(await atlasService.GetAtlasAsync(SessionAuthHelper.GetRequiredUserId(User), ct));

    [HttpPut("countries/{code}/scratch")]
    [RequestSizeLimit(65536)]
    public async Task<IActionResult> SaveScratch(string code, SaveScratchRequest request, CancellationToken ct)
    {
        await atlasService.SaveScratchAsync(
            SessionAuthHelper.GetRequiredUserId(User),
            code,
            request?.Strokes,
            ct);
        return NoContent();
    }

    [HttpPost("countries/{code}/reveal")]
    public async Task<IActionResult> Reveal(string code, CancellationToken ct)
    {
        await atlasService.RevealAsync(SessionAuthHelper.GetRequiredUserId(User), code, ct);
        return NoContent();
    }

    [HttpGet("journal")]
    [CompressedAnswer]
    public async Task<IActionResult> GetJournal(CancellationToken ct) =>
        Ok(await journalReadService.GetJournalAsync(SessionAuthHelper.GetRequiredUserId(User), ct));

    [HttpGet("journal/book")]
    public async Task<IActionResult> GetJournalBook(CancellationToken ct) =>
        Ok(await journalBookService.GetAsync(SessionAuthHelper.GetRequiredUserId(User), ct));

    [HttpPut("journal/book")]
    [RequestSizeLimit(81_920)]
    public async Task<IActionResult> SaveJournalBook(SaveJournalBookRequest? request, CancellationToken ct)
    {
        if (request is null)
        {
            throw new ValidationException("Request body is required.");
        }

        try
        {
            return Ok(await journalBookService.SaveAsync(SessionAuthHelper.GetRequiredUserId(User), request, ct));
        }
        catch (JournalBookConflictException ex)
        {
            return Conflict(new JournalBookConflictResponseDto(ex.Message, ex.Latest));
        }
    }

    [HttpPut("/api/trips/{tripId:guid}/journal-note")]
    [RequestSizeLimit(16384)]
    public async Task<IActionResult> SaveJournalNote(Guid tripId, SaveJournalNoteRequest? request, CancellationToken ct)
    {
        if (request is null)
        {
            throw new ValidationException("Request body is required.");
        }

        await atlasService.SaveJournalNoteAsync(
            tripId,
            SessionAuthHelper.GetRequiredUserId(User),
            request.Text,
            ct);
        return NoContent();
    }

    [HttpGet("/api/trips/{tripId:guid}/journal/chapter")]
    public async Task<IActionResult> GetJournalChapterNews(
        Guid tripId,
        [FromQuery] Guid chapterId,
        [FromQuery] int revision,
        CancellationToken ct)
    {
        var chapter = await journalService.GetChapterNewsAsync(
            tripId,
            SessionAuthHelper.GetRequiredUserId(User),
            chapterId,
            revision,
            ct);
        return chapter is null ? NoContent() : Ok(chapter);
    }

    [HttpPut("/api/trips/{tripId:guid}/journal/chapter")]
    [RequestSizeLimit(600_000)]
    public async Task<IActionResult> SaveJournalChapter(Guid tripId, SaveJournalChapterRequest? request, CancellationToken ct)
    {
        if (request is null)
        {
            throw new ValidationException("Request body is required.");
        }

        try
        {
            var updated = await journalService.SaveChapterAsync(
                tripId,
                SessionAuthHelper.GetRequiredUserId(User),
                request,
                ct);
            return Ok(updated);
        }
        catch (JournalConflictException ex)
        {
            return Conflict(new JournalConflictResponseDto(ex.Message, ex.LatestChapter));
        }
    }

    [HttpPatch("/api/trips/{tripId:guid}/journal/settings")]
    public async Task<IActionResult> UpdateJournalSettings(Guid tripId, UpdateJournalSettingsRequest? request, CancellationToken ct)
    {
        if (request is null)
        {
            throw new ValidationException("Request body is required.");
        }

        var state = await journalMembershipService.SetSharingAsync(
            tripId,
            SessionAuthHelper.GetRequiredUserId(User),
            request.SharedJournalEnabled,
            request.SharePrivateNote,
            ct);
        return Ok(state);
    }

    [HttpPut("/api/trips/{tripId:guid}/journal/membership")]
    public async Task<IActionResult> AnswerJournalMembership(Guid tripId, AnswerJournalMembershipRequest? request, CancellationToken ct)
    {
        if (request?.Answer is not { } answer || !Enum.IsDefined(answer))
        {
            throw new ValidationException("Answer is required.");
        }

        return await MembershipResultAsync(() =>
            journalMembershipService.AnswerAsync(tripId, SessionAuthHelper.GetRequiredUserId(User), answer, ct));
    }

    [HttpGet("/api/trips/{tripId:guid}/journal/people")]
    public async Task<IActionResult> GetJournalPeople(Guid tripId, CancellationToken ct) =>
        Ok(await journalMembershipService.GetPeopleAsync(tripId, SessionAuthHelper.GetRequiredUserId(User), ct));

    [HttpPut("/api/trips/{tripId:guid}/journal/people/{userId:guid}")]
    public async Task<IActionResult> UpdateJournalPerson(
        Guid tripId,
        Guid userId,
        UpdateJournalPersonRequest? request,
        CancellationToken ct)
    {
        if (request?.Action is not { } action || !Enum.IsDefined(action))
        {
            throw new ValidationException("Action is required.");
        }

        try
        {
            return Ok(await journalMembershipService.UpdatePersonAsync(
                tripId, SessionAuthHelper.GetRequiredUserId(User), userId, action, ct));
        }
        catch (JournalPeopleConflictException ex)
        {
            return Conflict(new JournalPeopleConflictDto(ex.Message, ex.People));
        }
    }

    [HttpGet("/api/trips/{tripId:guid}/journal/copy")]
    public async Task<IActionResult> GetWaitingJournalCopy(Guid tripId, CancellationToken ct) =>
        Ok(await journalMembershipService.GetWaitingCopyAsync(tripId, SessionAuthHelper.GetRequiredUserId(User), ct));

    [HttpPost("/api/trips/{tripId:guid}/journal/copy")]
    public Task<IActionResult> TakeWaitingJournalCopy(Guid tripId, CancellationToken ct) =>
        MembershipResultAsync(() =>
            journalMembershipService.TakeWaitingCopyAsync(tripId, SessionAuthHelper.GetRequiredUserId(User), ct));

    [HttpGet("journal/archive")]
    public async Task<IActionResult> ListJournalArchive(CancellationToken ct) =>
        Ok(await journalArchiveService.ListAsync(SessionAuthHelper.GetRequiredUserId(User), tripId: null, ct));

    [HttpGet("/api/trips/{tripId:guid}/journal/archive")]
    public async Task<IActionResult> ListTripJournalArchive(Guid tripId, CancellationToken ct) =>
        Ok(await journalArchiveService.ListAsync(SessionAuthHelper.GetRequiredUserId(User), tripId, ct));

    [HttpGet("/api/trips/{tripId:guid}/journal/archive/{chapterId:guid}")]
    public async Task<IActionResult> ReadArchivedJournalChapter(Guid tripId, Guid chapterId, CancellationToken ct) =>
        Ok(await journalArchiveService.ReadAsync(tripId, chapterId, SessionAuthHelper.GetRequiredUserId(User), ct));

    [HttpDelete("/api/trips/{tripId:guid}/journal/archive/{chapterId:guid}")]
    public async Task<IActionResult> DeleteArchivedJournalChapter(Guid tripId, Guid chapterId, CancellationToken ct)
    {
        await journalArchiveService.DeleteAsync(tripId, chapterId, SessionAuthHelper.GetRequiredUserId(User), ct);
        return NoContent();
    }

    private async Task<IActionResult> MembershipResultAsync(Func<Task<JournalChapterStateDto>> step)
    {
        try
        {
            return Ok(await step());
        }
        catch (JournalMembershipConflictException ex)
        {
            return Conflict(new JournalMembershipConflictDto(ex.Message, ex.State));
        }
    }
}
