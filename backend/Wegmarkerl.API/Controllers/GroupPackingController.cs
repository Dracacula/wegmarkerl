using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Wegmarkerl.API.Auth;
using Wegmarkerl.Businesslogic.Helpers;
using Wegmarkerl.Businesslogic.Services;
using Wegmarkerl.Entities.DTOs;

namespace Wegmarkerl.API.Controllers;

[ApiController]
[Route("api/trips/{tripId:guid}/packing/group")]
[Authorize]
public sealed class GroupPackingController(GroupPackingService groupPacking) : ControllerBase
{
    [HttpGet]
    public async Task<IActionResult> Get(Guid tripId, CancellationToken ct) =>
        Ok(await groupPacking.GetAsync(tripId, SessionAuthHelper.GetRequiredUserId(User), ct));

    [HttpPut("categories/{categoryId:guid}")]
    public async Task<IActionResult> PutCategory(
        Guid tripId,
        Guid categoryId,
        PutGroupPackingCategoryRequest? request,
        CancellationToken ct)
    {
        if (request is null)
        {
            throw new ValidationException("Request body is required.");
        }

        return Ok(await groupPacking.PutCategoryAsync(
            tripId,
            SessionAuthHelper.GetRequiredUserId(User),
            categoryId,
            request,
            ct));
    }

    [HttpDelete("categories/{categoryId:guid}")]
    public async Task<IActionResult> DeleteCategory(Guid tripId, Guid categoryId, CancellationToken ct)
    {
        await groupPacking.DeleteCategoryAsync(
            tripId,
            SessionAuthHelper.GetRequiredUserId(User),
            categoryId,
            ct);
        return NoContent();
    }

    [HttpPost("categories/{categoryId:guid}/unshare")]
    public async Task<IActionResult> UnshareCategory(Guid tripId, Guid categoryId, CancellationToken ct) =>
        Ok(await groupPacking.UnshareGroupCategoryAsync(
            tripId,
            SessionAuthHelper.GetRequiredUserId(User),
            categoryId,
            ResolveDefaultBagName(),
            ct));

    [HttpPut("items/{itemId:guid}")]
    public async Task<IActionResult> PutItem(
        Guid tripId,
        Guid itemId,
        PutGroupPackingItemRequest? request,
        CancellationToken ct)
    {
        if (request is null)
        {
            throw new ValidationException("Request body is required.");
        }

        return Ok(await groupPacking.PutItemAsync(
            tripId,
            SessionAuthHelper.GetRequiredUserId(User),
            itemId,
            request,
            ct));
    }

    [HttpPatch("items/{itemId:guid}")]
    public async Task<IActionResult> PatchItem(
        Guid tripId,
        Guid itemId,
        PatchGroupPackingItemRequest? request,
        CancellationToken ct)
    {
        if (request is null)
        {
            throw new ValidationException("Request body is required.");
        }

        return Ok(await groupPacking.PatchItemAsync(
            tripId,
            SessionAuthHelper.GetRequiredUserId(User),
            itemId,
            request,
            ct));
    }

    [HttpDelete("items/{itemId:guid}")]
    public async Task<IActionResult> DeleteItem(Guid tripId, Guid itemId, CancellationToken ct)
    {
        await groupPacking.DeleteItemAsync(
            tripId,
            SessionAuthHelper.GetRequiredUserId(User),
            itemId,
            ct);
        return NoContent();
    }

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
