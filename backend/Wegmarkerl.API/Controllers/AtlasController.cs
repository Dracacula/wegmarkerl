using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Wegmarkerl.API.Auth;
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

        var state = await journalService.UpdateSettingsAsync(
            tripId,
            SessionAuthHelper.GetRequiredUserId(User),
            request.SharedJournalEnabled,
            ct);
        return Ok(state);
    }

    [HttpPut("/api/trips/{tripId:guid}/journal/membership")]
    public async Task<IActionResult> UpdateJournalMembership(Guid tripId, UpdateJournalMembershipRequest? request, CancellationToken ct)
    {
        if (request is null)
        {
            throw new ValidationException("Request body is required.");
        }

        var state = await journalService.UpdateMembershipAsync(
            tripId,
            SessionAuthHelper.GetRequiredUserId(User),
            request.UseSharedJournal,
            ct);
        return Ok(state);
    }
}
