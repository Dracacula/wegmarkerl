using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Wegmarkerl.API.Auth;
using Wegmarkerl.Businesslogic.Services;
using Wegmarkerl.Entities.DTOs;

namespace Wegmarkerl.API.Controllers;

[ApiController]
[Route("api/admin")]
[Authorize(Policy = "AdminOnly")]
public sealed class AdminController(
    SettingsService settingsService,
    AuthService authService,
    BackupService backupService,
    RoutingService routingService,
    IConfiguration config) : ControllerBase
{
    [HttpGet("settings")]
    public async Task<IActionResult> GetSettings(CancellationToken ct) =>
        Ok(await settingsService.GetAdminSettingsAsync(ct));

    [HttpPut("settings")]
    public async Task<IActionResult> UpdateSettings(UpdateAdminSettingsRequest request, CancellationToken ct)
    {
        var adminId = SessionAuthHelper.GetRequiredUserId(User);
        return Ok(await settingsService.UpdateAdminSettingsAsync(request, adminId, ct));
    }

    [EnableRateLimiting("routing")]
    [HttpPost("routing/recalculate")]
    public async Task<IActionResult> RecalculateAllRoutes([FromQuery] bool onlyFallback = true, CancellationToken ct = default) =>
        Ok(await routingService.RecalculateAllTripsAsync(onlyFallback, ct));

    [HttpGet("users")]
    public async Task<IActionResult> ListUsers(CancellationToken ct) =>
        Ok(await authService.ListUsersAsync(ct));

    [HttpPost("users")]
    public async Task<IActionResult> CreateUser(CreateAdminUserRequest request, CancellationToken ct)
    {
        var created = await authService.CreateUserByAdminAsync(request, ct);
        return Created($"/api/admin/users/{created.Id}", created);
    }

    [HttpPatch("users/{userId:guid}")]
    public async Task<IActionResult> UpdateUser(Guid userId, UpdateAdminUserRequest request, CancellationToken ct)
    {
        var adminId = SessionAuthHelper.GetRequiredUserId(User);
        return Ok(await authService.UpdateUserByAdminAsync(userId, adminId, request, ct));
    }

    [HttpDelete("users/{userId:guid}")]
    public async Task<IActionResult> DeleteUser(Guid userId, CancellationToken ct)
    {
        var adminId = SessionAuthHelper.GetRequiredUserId(User);
        await authService.DeleteUserByAdminAsync(userId, adminId, ct);
        return NoContent();
    }

    [HttpPost("users/{userId:guid}/reset-link")]
    public async Task<IActionResult> CreateResetLink(Guid userId, CancellationToken ct)
    {
        var configuredBase = config["Wegmarkerl:PublicBaseUrl"]?.Trim().TrimEnd('/');
        var origin = !string.IsNullOrWhiteSpace(configuredBase)
            ? configuredBase
            : $"{Request.Scheme}://{Request.Host}";
        return Ok(await authService.CreatePasswordResetLinkAsync(userId, origin, ct));
    }

    [HttpGet("backup")]
    public async Task<IActionResult> Backup(CancellationToken ct)
    {
        var (stream, fileName) = await backupService.ExportAdminDisasterBackupAsync(ct);
        return File(stream, "application/zip", fileName);
    }
}
