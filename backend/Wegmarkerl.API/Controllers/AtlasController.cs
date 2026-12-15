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
public sealed class AtlasController(AtlasService atlasService) : ControllerBase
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
        Ok(await atlasService.GetJournalAsync(SessionAuthHelper.GetRequiredUserId(User), ct));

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
}
