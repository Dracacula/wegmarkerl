using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Wegmarkerl.API.Auth;
using Wegmarkerl.API.Middleware;
using Wegmarkerl.Businesslogic.Helpers;
using Wegmarkerl.Businesslogic.Services;
using Wegmarkerl.Entities.DTOs;

namespace Wegmarkerl.API.Controllers;

[ApiController]
[Route("api/trips")]
[Authorize]
public sealed class TripsController(TripService service, IConfiguration config) : ControllerBase
{
    [HttpGet]
    public async Task<IActionResult> List(CancellationToken ct) =>
        Ok(await service.ListTripsAsync(SessionAuthHelper.GetRequiredUserId(User), ct));

    [HttpPost]
    public async Task<IActionResult> Create(CreateTripRequest request, CancellationToken ct)
    {
        var trip = await service.CreateTripAsync(SessionAuthHelper.GetRequiredUserId(User), request, ct);
        return Created($"/api/trips/{trip.Id}", trip);
    }

    [HttpGet("{tripId:guid}")]
    [CompressedAnswer]
    public async Task<IActionResult> Get(Guid tripId, CancellationToken ct) =>
        Ok(await service.GetTripDetailAsync(tripId, SessionAuthHelper.GetRequiredUserId(User), ct));

    [HttpPatch("{tripId:guid}")]
    public async Task<IActionResult> Update(Guid tripId, UpdateTripRequest request, CancellationToken ct) =>
        Ok(await service.UpdateTripAsync(tripId, SessionAuthHelper.GetRequiredUserId(User), request, ct));

    [HttpDelete("{tripId:guid}")]
    public async Task<IActionResult> Delete(Guid tripId, CancellationToken ct)
    {
        await service.DeleteTripAsync(tripId, SessionAuthHelper.GetRequiredUserId(User), ct);
        return NoContent();
    }

    [HttpGet("{tripId:guid}/export")]
    public async Task<IActionResult> Export(Guid tripId, [FromServices] BackupService backupService, CancellationToken ct)
    {
        var (stream, fileName) = await backupService.ExportTripZipAsync(tripId, SessionAuthHelper.GetRequiredUserId(User), ct);
        return File(stream, "application/zip", fileName);
    }

    [HttpPost("import")]
    [RequestSizeLimit(BackupService.MaxImportBytes)]
    public async Task<IActionResult> Import([FromServices] BackupService backupService, CancellationToken ct)
    {
        var form = await Request.ReadFormAsync(ct);
        var file = form.Files.GetFile("file") ?? form.Files.FirstOrDefault()
            ?? throw new ValidationException("A ZIP file is required in form field 'file'.");

        await using var stream = file.OpenReadStream();
        var imported = await backupService.ImportTripZipAsync(stream, SessionAuthHelper.GetRequiredUserId(User), ct);
        return Created($"/api/trips/{imported.Id}", imported);
    }

    [HttpPost("{tripId:guid}/days")]
    public async Task<IActionResult> CreateDay(Guid tripId, CreateDayRequest request, CancellationToken ct)
    {
        var day = await service.CreateDayAsync(tripId, SessionAuthHelper.GetRequiredUserId(User), request, ct);
        return Created($"/api/trips/{tripId}/days/{day.Id}", day);
    }

    [HttpPatch("{tripId:guid}/days/{dayId:guid}")]
    public async Task<IActionResult> UpdateDay(Guid tripId, Guid dayId, UpdateDayRequest request, CancellationToken ct) =>
        Ok(await service.UpdateDayAsync(tripId, dayId, SessionAuthHelper.GetRequiredUserId(User), request, ct));

    [HttpDelete("{tripId:guid}/days/{dayId:guid}")]
    public async Task<IActionResult> DeleteDay(Guid tripId, Guid dayId, CancellationToken ct)
    {
        await service.DeleteDayAsync(tripId, dayId, SessionAuthHelper.GetRequiredUserId(User), ct);
        return NoContent();
    }

    [EnableRateLimiting("weather")]
    [HttpGet("{tripId:guid}/days/{dayId:guid}/weather")]
    public async Task<IActionResult> GetDayWeather(Guid tripId, Guid dayId, [FromServices] WeatherService weather, CancellationToken ct) =>
        Ok(await weather.GetTripDayWeatherAsync(tripId, dayId, SessionAuthHelper.GetRequiredUserId(User), ct));

    [HttpPost("{tripId:guid}/categories")]
    public async Task<IActionResult> CreateCategory(Guid tripId, CreateCategoryRequest request, CancellationToken ct)
    {
        var category = await service.CreateCategoryAsync(tripId, SessionAuthHelper.GetRequiredUserId(User), request, ct);
        return Created($"/api/trips/{tripId}/categories/{category.Id}", category);
    }

    [HttpDelete("{tripId:guid}/categories/{categoryId:guid}")]
    public async Task<IActionResult> DeleteCategory(Guid tripId, Guid categoryId, CancellationToken ct)
    {
        await service.DeleteCategoryAsync(tripId, categoryId, SessionAuthHelper.GetRequiredUserId(User), ct);
        return NoContent();
    }

    /// <summary>
    /// Invites a person by email. Always answers with the pending invitation (same shape whether
    /// or not an account exists) and never adds the person directly; they must accept.
    /// </summary>
    [HttpPost("{tripId:guid}/members")]
    public async Task<IActionResult> InviteMember(Guid tripId, AddMemberRequest request, CancellationToken ct) =>
        Ok(await service.InviteMemberByEmailAsync(tripId, SessionAuthHelper.GetRequiredUserId(User), request, ct));

    [HttpGet("{tripId:guid}/members/invitations")]
    public async Task<IActionResult> ListMemberInvitations(Guid tripId, CancellationToken ct) =>
        Ok(await service.ListEmailInvitationsAsync(tripId, SessionAuthHelper.GetRequiredUserId(User), ct));

    [HttpDelete("{tripId:guid}/members/invitations/{invitationId:guid}")]
    public async Task<IActionResult> RevokeMemberInvitation(Guid tripId, Guid invitationId, CancellationToken ct)
    {
        await service.RevokeEmailInvitationAsync(tripId, invitationId, SessionAuthHelper.GetRequiredUserId(User), ct);
        return NoContent();
    }

    [HttpGet("/api/invitations")]
    public async Task<IActionResult> ListMyInvitations(CancellationToken ct) =>
        Ok(await service.ListMyInvitationsAsync(SessionAuthHelper.GetRequiredUserId(User), ct));

    [HttpPost("/api/invitations/{invitationId:guid}/accept")]
    public async Task<IActionResult> AcceptMyInvitation(Guid invitationId, CancellationToken ct) =>
        Ok(await service.AcceptMyInvitationAsync(invitationId, SessionAuthHelper.GetRequiredUserId(User), ct));

    [HttpPost("/api/invitations/{invitationId:guid}/decline")]
    public async Task<IActionResult> DeclineMyInvitation(Guid invitationId, CancellationToken ct)
    {
        await service.DeclineMyInvitationAsync(invitationId, SessionAuthHelper.GetRequiredUserId(User), ct);
        return NoContent();
    }

    [HttpPatch("{tripId:guid}/members/{userId:guid}")]
    public async Task<IActionResult> UpdateMember(Guid tripId, Guid userId, UpdateMemberRequest request, CancellationToken ct) =>
        Ok(await service.UpdateMemberRoleAsync(tripId, userId, SessionAuthHelper.GetRequiredUserId(User), request, ct));

    [HttpDelete("{tripId:guid}/members/{userId:guid}")]
    public async Task<IActionResult> RemoveMember(Guid tripId, Guid userId, CancellationToken ct)
    {
        await service.RemoveMemberAsync(tripId, userId, SessionAuthHelper.GetRequiredUserId(User), ct);
        return NoContent();
    }

    [HttpPost("{tripId:guid}/leave")]
    public async Task<IActionResult> Leave(Guid tripId, CancellationToken ct)
    {
        await service.LeaveTripAsync(tripId, SessionAuthHelper.GetRequiredUserId(User), ct);
        return NoContent();
    }

    [HttpGet("{tripId:guid}/invites")]
    public async Task<IActionResult> ListInvites(Guid tripId, CancellationToken ct) =>
        Ok(await service.ListInvitesAsync(tripId, SessionAuthHelper.GetRequiredUserId(User), ResolvePublicOrigin(), ct));

    [HttpPost("{tripId:guid}/invites")]
    public async Task<IActionResult> CreateInvite(Guid tripId, CreateInviteRequest request, CancellationToken ct)
    {
        var invite = await service.CreateInviteAsync(tripId, SessionAuthHelper.GetRequiredUserId(User), request, ResolvePublicOrigin(), ct);
        return Created($"/api/invites/{invite.Token}", invite);
    }

    [HttpDelete("{tripId:guid}/invites/{inviteId:guid}")]
    public async Task<IActionResult> RevokeInvite(Guid tripId, Guid inviteId, CancellationToken ct)
    {
        await service.RevokeInviteAsync(tripId, inviteId, SessionAuthHelper.GetRequiredUserId(User), ct);
        return NoContent();
    }

    [AllowAnonymous]
    [EnableRateLimiting("public")]
    [HttpGet("/api/invites/{token}")]
    public async Task<IActionResult> GetInvitePreview(string token, CancellationToken ct) =>
        Ok(await service.GetInvitePreviewAsync(token, ct));

    [EnableRateLimiting("auth")]
    [HttpPost("/api/invites/{token}/accept")]
    public async Task<IActionResult> AcceptInvite(string token, CancellationToken ct) =>
        Ok(await service.AcceptInviteAsync(token, SessionAuthHelper.GetRequiredUserId(User), ct));

    private string ResolvePublicOrigin()
    {
        var configured = config["Wegmarkerl:PublicBaseUrl"]?.Trim();
        return !string.IsNullOrEmpty(configured)
            ? configured.TrimEnd('/')
            : $"{Request.Scheme}://{Request.Host}";
    }
}
