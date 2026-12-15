using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Wegmarkerl.Businesslogic.Services;

namespace Wegmarkerl.API.Controllers;

[ApiController]
public sealed class ConfigAndGeoController(IConfiguration config) : ControllerBase
{
    [HttpGet("/healthz")]
    public IActionResult Health() => Ok(new
    {
        status = "ok",
        version = config["Wegmarkerl:Version"] ?? "dev",
        commit = config["Wegmarkerl:Commit"] ?? "local"
    });

    [HttpGet("/api/config")]
    public async Task<IActionResult> GetConfig([FromServices] SettingsService service, CancellationToken ct) =>
        Ok(await service.GetPublicConfigAsync(ct));

    [Authorize]
    [EnableRateLimiting("public")]
    [HttpGet("/api/geocoding/search")]
    public async Task<IActionResult> SearchGeocoding(
        string? q,
        string? lang,
        [FromServices] GeocodingService service,
        CancellationToken ct) =>
        Ok(await service.SearchAsync(q ?? string.Empty, lang ?? "en", ct));
}
