using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.ModelBinding;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.Net.Http.Headers;
using Wegmarkerl.API.Middleware;
using Wegmarkerl.Businesslogic.Interfaces;
using Wegmarkerl.Businesslogic.Services;
using Wegmarkerl.DataAccess.Interfaces;

namespace Wegmarkerl.API.Controllers;

/// <summary>
/// Google Map Tiles proxy. Callers must be signed in or present an active share token,
/// so the server-side Google API key cannot be used by arbitrary visitors.
/// </summary>
[ApiController]
[Route("api/map")]
public sealed class MapTileController(
    ISettingsStore settingsStore,
    ShareProjectionService shares,
    IGoogleMapTiles tiles) : ControllerBase
{
    private const int MaxZoom = 22;

    [EnableRateLimiting("tiles")]
    [HttpGet("tiles/{z:int}/{x:int}/{y:int}")]
    public async Task<IActionResult> GetTile(
        int z,
        int x,
        int y,
        string? lang,
        string? share,
        [FromServices] ShareTileRateLimiter shareLimiter,
        CancellationToken ct)
    {
        var denied = await CheckAccessAsync(share, ct);
        if (denied is not null)
        {
            return denied;
        }

        if (User.Identity?.IsAuthenticated != true && !shareLimiter.TryAcquire(share!))
        {
            return StatusCode(StatusCodes.Status429TooManyRequests);
        }

        if (z is < 0 or > MaxZoom || x < 0 || y < 0 || x >= (1L << z) || y >= (1L << z))
        {
            return BadRequest();
        }

        var tile = await tiles.GetTileAsync(z, x, y, lang ?? "en", ct);
        if (tile is null)
        {
            return StatusCode(StatusCodes.Status502BadGateway);
        }

        Response.Headers.CacheControl = SanitizeTileCacheControl(tile.CacheControl);
        Response.Headers.Append(HeaderNames.Vary, "Cookie");
        return File(tile.Content, tile.ContentType);
    }

    [EnableRateLimiting("public")]
    [HttpGet("viewport")]
    public async Task<IActionResult> GetViewport(
        [BindRequired] int zoom,
        [BindRequired] double north,
        [BindRequired] double south,
        [BindRequired] double east,
        [BindRequired] double west,
        string? lang,
        string? share,
        CancellationToken ct)
    {
        var denied = await CheckAccessAsync(share, ct);
        if (denied is not null)
        {
            return denied;
        }

        if (zoom is < 0 or > MaxZoom ||
            !IsLatitude(north) || !IsLatitude(south) || !IsLongitude(east) || !IsLongitude(west))
        {
            return BadRequest();
        }

        var viewport = await tiles.GetViewportAsync(zoom, north, south, east, west, lang ?? "en", ct);
        return viewport is null
            ? StatusCode(StatusCodes.Status502BadGateway)
            : Ok(new
            {
                copyright = viewport.Copyright,
                maxZoom = viewport.MaxZoom,
                maxZoomRects = viewport.MaxZoomRects.Select(r => new
                {
                    maxZoom = r.MaxZoom,
                    north = r.North,
                    south = r.South,
                    east = r.East,
                    west = r.West
                })
            });
    }

    private async Task<IActionResult?> CheckAccessAsync(string? share, CancellationToken ct)
    {
        if (User.Identity?.IsAuthenticated != true && !await shares.IsShareActiveAsync(share, ct))
        {
            return Unauthorized();
        }

        var settings = await settingsStore.GetAsync(ct);
        if (!string.Equals(settings.MapProvider, "google", StringComparison.OrdinalIgnoreCase))
        {
            return NotFound();
        }

        return null;
    }

    public static string SanitizeTileCacheControl(string? upstreamCacheControl)
    {
        if (string.IsNullOrWhiteSpace(upstreamCacheControl) ||
            !CacheControlHeaderValue.TryParse(upstreamCacheControl, out var parsed))
        {
            return "private, no-cache";
        }

        parsed.Public = false;
        parsed.SharedMaxAge = null;
        parsed.Private = true;
        if (!parsed.MaxAge.HasValue && !parsed.NoCache && !parsed.NoStore)
        {
            parsed.NoCache = true;
        }

        return parsed.ToString();
    }

    private static bool IsLatitude(double v) => double.IsFinite(v) && v is >= -90 and <= 90;

    private static bool IsLongitude(double v) => double.IsFinite(v) && v is >= -180 and <= 180;
}
