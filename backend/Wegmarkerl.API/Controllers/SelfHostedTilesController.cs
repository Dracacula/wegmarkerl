using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.Net.Http.Headers;
using Wegmarkerl.API.Middleware;
using Wegmarkerl.Businesslogic.Helpers;
using Wegmarkerl.Businesslogic.Services;
using Wegmarkerl.Businesslogic.Storage;

namespace Wegmarkerl.API.Controllers;

/// <summary>
/// Serves admin-mounted PMTiles vector archives and optional MapLibre glyph PBFs from the local
/// tiles directory over same-origin HTTP Range requests (no external tile CDN or CSP loosening).
/// Callers must be signed in or present an active share token.
/// </summary>
[ApiController]
[Route("api/map/selfhosted")]
public sealed partial class SelfHostedTilesController(
    SelfHostedTilesOptions options,
    ShareProjectionService shares) : ControllerBase
{
    [GeneratedRegex(@"^[A-Za-z0-9][A-Za-z0-9 _.-]{0,99}$", RegexOptions.CultureInvariant)]
    private static partial Regex SafeFontStackRegex();

    [GeneratedRegex(@"^\d{1,6}-\d{1,6}\.pbf$", RegexOptions.CultureInvariant)]
    private static partial Regex SafeGlyphRangeRegex();

    [EnableRateLimiting("tiles")]
    [HttpGet("{fileName}")]
    [HttpHead("{fileName}")]
    public async Task<IActionResult> GetPmTilesArchive(
        string fileName,
        string? share,
        [FromServices] ShareTileRateLimiter shareLimiter,
        CancellationToken ct)
    {
        var denied = await CheckAccessAsync(share, shareLimiter, ct);
        if (denied is not null)
        {
            return denied;
        }

        if (!OutboundUrlValidator.IsSafePmTilesFileName(fileName))
        {
            return BadRequest();
        }

        var fullPath = TryResolveContainedFile(options.RootPath, fileName);
        if (fullPath is null)
        {
            return NotFound();
        }

        Response.Headers.CacheControl = "private, max-age=3600";
        Response.Headers.Append(HeaderNames.Vary, "Cookie");
        return PhysicalFile(fullPath, "application/octet-stream", enableRangeProcessing: true);
    }

    [EnableRateLimiting("tiles")]
    [HttpGet("fonts/{fontstack}/{range}")]
    public async Task<IActionResult> GetFontGlyph(
        string fontstack,
        string range,
        string? share,
        [FromServices] ShareTileRateLimiter shareLimiter,
        CancellationToken ct)
    {
        var denied = await CheckAccessAsync(share, shareLimiter, ct);
        if (denied is not null)
        {
            return denied;
        }

        if (!SafeFontStackRegex().IsMatch(fontstack) ||
            fontstack.Contains("..", StringComparison.Ordinal) ||
            !SafeGlyphRangeRegex().IsMatch(range))
        {
            return BadRequest();
        }

        var fontsRoot = Path.Combine(options.RootPath, "fonts");
        var fullPath = TryResolveContainedFile(fontsRoot, Path.Combine(fontstack, range));
        if (fullPath is null)
        {
            return NotFound();
        }

        Response.Headers.CacheControl = "private, max-age=86400";
        Response.Headers.Append(HeaderNames.Vary, "Cookie");
        return PhysicalFile(fullPath, "application/x-protobuf");
    }

    private async Task<IActionResult?> CheckAccessAsync(
        string? share,
        ShareTileRateLimiter shareLimiter,
        CancellationToken ct)
    {
        if (User.Identity?.IsAuthenticated == true)
        {
            return null;
        }

        if (!await shares.IsShareActiveAsync(share, ct))
        {
            return Unauthorized();
        }

        if (!shareLimiter.TryAcquire(share!))
        {
            return StatusCode(StatusCodes.Status429TooManyRequests);
        }

        return null;
    }

    private static string? TryResolveContainedFile(string rootDir, string relativePath)
    {
        if (string.IsNullOrWhiteSpace(rootDir) || !Directory.Exists(rootDir))
        {
            return null;
        }

        var canonicalRoot = Path.GetFullPath(rootDir).TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar);
        var rootWithSep = canonicalRoot + Path.DirectorySeparatorChar;

        var candidate = Path.GetFullPath(Path.Combine(canonicalRoot, relativePath));
        if (!candidate.StartsWith(rootWithSep, StringComparison.Ordinal) || !System.IO.File.Exists(candidate))
        {
            return null;
        }

        // Reject symlinks on the file or any intermediate directory escaping outside the tiles root.
        var fileInfo = new FileInfo(candidate);
        if (fileInfo.LinkTarget is not null)
        {
            var resolvedTarget = Path.GetFullPath(fileInfo.ResolveLinkTarget(returnFinalTarget: true)?.FullName ?? string.Empty);
            if (!resolvedTarget.StartsWith(rootWithSep, StringComparison.Ordinal))
            {
                return null;
            }
        }

        var parentDir = fileInfo.Directory;
        while (parentDir is not null && !string.Equals(parentDir.FullName, canonicalRoot, StringComparison.Ordinal))
        {
            if (parentDir.LinkTarget is not null)
            {
                var resolvedDir = Path.GetFullPath(parentDir.ResolveLinkTarget(returnFinalTarget: true)?.FullName ?? string.Empty);
                if (!resolvedDir.StartsWith(rootWithSep, StringComparison.Ordinal))
                {
                    return null;
                }
            }
            parentDir = parentDir.Parent;
        }

        return candidate;
    }
}
