using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Wegmarkerl.API.Auth;
using Wegmarkerl.Businesslogic.Services;
using Wegmarkerl.Entities.DTOs;

namespace Wegmarkerl.API.Controllers;

[ApiController]
[Route("api/packing/lists")]
[Authorize]
public sealed class SavedPackingListsController(PackingFillService fill) : ControllerBase
{
    [HttpGet]
    public async Task<IActionResult> List(CancellationToken ct) =>
        Ok(await fill.GetSavedListsAsync(SessionAuthHelper.GetRequiredUserId(User), ct));

    [HttpPatch("{listId:guid}")]
    public async Task<IActionResult> Rename(Guid listId, RenameSavedListRequest request, CancellationToken ct) =>
        Ok(await fill.RenameSavedListAsync(SessionAuthHelper.GetRequiredUserId(User), listId, request, ct));

    [HttpDelete("{listId:guid}")]
    public async Task<IActionResult> Delete(Guid listId, CancellationToken ct)
    {
        await fill.DeleteSavedListAsync(SessionAuthHelper.GetRequiredUserId(User), listId, ct);
        return NoContent();
    }
}
