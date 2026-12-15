using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Wegmarkerl.API.Auth;
using Wegmarkerl.Businesslogic.Services;
using Wegmarkerl.Entities.DTOs;

namespace Wegmarkerl.API.Controllers;

[ApiController]
[Route("api/trips/{tripId:guid}/packing")]
[Authorize]
public sealed class PackingController(
    PackingListService lists,
    PackingFillService fill,
    GroupPackingService groupPacking) : ControllerBase
{
    [HttpGet]
    public async Task<IActionResult> Get(Guid tripId, CancellationToken ct) =>
        Ok(await lists.GetAsync(tripId, SessionAuthHelper.GetRequiredUserId(User), ResolveDefaultBagName(), ct));

    [HttpPut("categories/{categoryId:guid}")]
    public async Task<IActionResult> PutCategory(
        Guid tripId,
        Guid categoryId,
        PutPackingCategoryRequest request,
        CancellationToken ct) =>
        Ok(await lists.PutCategoryAsync(
            tripId,
            SessionAuthHelper.GetRequiredUserId(User),
            categoryId,
            request,
            ResolveDefaultBagName(),
            ct));

    [HttpPost("categories/{categoryId:guid}/pack")]
    public async Task<IActionResult> PackCategory(
        Guid tripId,
        Guid categoryId,
        PackCategoryRequest request,
        CancellationToken ct) =>
        Ok(await lists.PackCategoryAsync(
            tripId,
            SessionAuthHelper.GetRequiredUserId(User),
            categoryId,
            request,
            ResolveDefaultBagName(),
            ct));

    [HttpDelete("categories/{categoryId:guid}")]
    public async Task<IActionResult> DeleteCategory(Guid tripId, Guid categoryId, CancellationToken ct)
    {
        await lists.DeleteCategoryAsync(
            tripId,
            SessionAuthHelper.GetRequiredUserId(User),
            categoryId,
            ResolveDefaultBagName(),
            ct);
        return NoContent();
    }

    [HttpPost("categories/{categoryId:guid}/share")]
    public async Task<IActionResult> ShareCategory(Guid tripId, Guid categoryId, CancellationToken ct) =>
        Ok(await groupPacking.SharePersonalCategoryAsync(
            tripId,
            SessionAuthHelper.GetRequiredUserId(User),
            categoryId,
            ResolveDefaultBagName(),
            ct));

    [HttpPut("items/{itemId:guid}")]
    public async Task<IActionResult> PutItem(
        Guid tripId,
        Guid itemId,
        PutPackingItemRequest request,
        CancellationToken ct) =>
        Ok(await lists.PutItemAsync(
            tripId,
            SessionAuthHelper.GetRequiredUserId(User),
            itemId,
            request,
            ResolveDefaultBagName(),
            ct));

    [HttpPatch("items/{itemId:guid}")]
    public async Task<IActionResult> PatchItem(
        Guid tripId,
        Guid itemId,
        PatchPackingItemRequest request,
        CancellationToken ct) =>
        Ok(await lists.PatchItemAsync(
            tripId,
            SessionAuthHelper.GetRequiredUserId(User),
            itemId,
            request,
            ResolveDefaultBagName(),
            ct));

    [HttpDelete("items/{itemId:guid}")]
    public async Task<IActionResult> DeleteItem(Guid tripId, Guid itemId, CancellationToken ct)
    {
        await lists.DeleteItemAsync(
            tripId,
            SessionAuthHelper.GetRequiredUserId(User),
            itemId,
            ResolveDefaultBagName(),
            ct);
        return NoContent();
    }

    [HttpPut("bags/{bagId:guid}")]
    public async Task<IActionResult> PutBag(
        Guid tripId,
        Guid bagId,
        PutPackingBagRequest request,
        CancellationToken ct) =>
        Ok(await lists.PutBagAsync(
            tripId,
            SessionAuthHelper.GetRequiredUserId(User),
            bagId,
            request,
            ResolveDefaultBagName(),
            ct));

    [HttpDelete("bags/{bagId:guid}")]
    public async Task<IActionResult> DeleteBag(Guid tripId, Guid bagId, CancellationToken ct)
    {
        await lists.DeleteBagAsync(
            tripId,
            SessionAuthHelper.GetRequiredUserId(User),
            bagId,
            ResolveDefaultBagName(),
            ct);
        return NoContent();
    }

    [HttpGet("sources")]
    public async Task<IActionResult> GetSources(Guid tripId, CancellationToken ct) =>
        Ok(await fill.GetSourcesAsync(tripId, SessionAuthHelper.GetRequiredUserId(User), ct));

    [HttpPost("fill/preview")]
    public async Task<IActionResult> PreviewFill(Guid tripId, FillPreviewRequest request, CancellationToken ct) =>
        Ok(await fill.PreviewAsync(tripId, SessionAuthHelper.GetRequiredUserId(User), request, ct));

    [HttpPost("import")]
    public async Task<IActionResult> Import(Guid tripId, ImportPackingRequest request, CancellationToken ct) =>
        Ok(await fill.ImportAsync(
            tripId,
            SessionAuthHelper.GetRequiredUserId(User),
            ResolveDefaultBagName(),
            request,
            ct));

    [HttpPost("import/undo")]
    public async Task<IActionResult> UndoImport(Guid tripId, UndoImportRequest request, CancellationToken ct) =>
        Ok(await fill.UndoImportAsync(
            tripId,
            SessionAuthHelper.GetRequiredUserId(User),
            ResolveDefaultBagName(),
            request,
            ct));

    [HttpPost("save-as")]
    public async Task<IActionResult> SaveAs(Guid tripId, SaveAsRequest request, CancellationToken ct) =>
        Ok(await fill.SaveAsAsync(
            tripId,
            SessionAuthHelper.GetRequiredUserId(User),
            ResolveDefaultBagName(),
            request,
            ct));

    private string ResolveDefaultBagName()
    {
        var header = Request.Headers.AcceptLanguage.ToString();
        if (string.IsNullOrWhiteSpace(header))
        {
            return "Suitcase";
        }

        var first = header.Split(',', 2)[0].Split(';', 2)[0].Trim();
        return first.Equals("de", StringComparison.OrdinalIgnoreCase) ||
               first.StartsWith("de-", StringComparison.OrdinalIgnoreCase)
            ? "Koffer"
            : "Suitcase";
    }
}
