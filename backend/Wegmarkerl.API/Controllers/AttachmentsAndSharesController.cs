using Wegmarkerl.Businesslogic.Storage;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http.Features;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.Net.Http.Headers;
using Wegmarkerl.API.Auth;
using Wegmarkerl.API.Middleware;
using Wegmarkerl.Businesslogic.Helpers;
using Wegmarkerl.Businesslogic.Interfaces;
using Wegmarkerl.Businesslogic.Services;
using Wegmarkerl.DataAccess.Interfaces;
using Wegmarkerl.Entities.DTOs;
using Wegmarkerl.Entities.Enums;

namespace Wegmarkerl.API.Controllers;

[ApiController]
[Route("api")]
public sealed class AttachmentsAndSharesController(
    AttachmentService attachments,
    ShareProjectionService shares,
    JournalShareLinkService journalShares,
    IConfiguration config) : ControllerBase
{
    [Authorize]
    [HttpPost("trips/{tripId:guid}/attachments")]
    public async Task<IActionResult> Upload(
        Guid tripId,
        [FromServices] ITripAuthorizationService auth,
        [FromServices] ISettingsStore settingsStore,
        CancellationToken ct)
    {
        var userId = SessionAuthHelper.GetRequiredUserId(User);
        await auth.EnsureCanEditAsync(tripId, userId, ct);

        var settings = await settingsStore.GetAsync(ct);
        var maxBodyBytes = (long)settings.MaxUploadMb * 1024L * 1024L + (1024L * 1024L);

        var bodySizeFeature = HttpContext.Features.Get<IHttpMaxRequestBodySizeFeature>();
        if (bodySizeFeature is { IsReadOnly: false })
        {
            bodySizeFeature.MaxRequestBodySize = maxBodyBytes;
        }

        if (Request.ContentLength is { } contentLength && contentLength > maxBodyBytes)
        {
            return PayloadTooLarge(settings.MaxUploadMb);
        }

        IFormCollection form;
        try
        {
            form = await Request.ReadFormAsync(new FormOptions { MultipartBodyLengthLimit = maxBodyBytes }, ct);
        }
        catch (InvalidDataException ex) when (
            ex.Message.Contains("length", StringComparison.OrdinalIgnoreCase) ||
            ex.Message.Contains("limit", StringComparison.OrdinalIgnoreCase))
        {
            return PayloadTooLarge(settings.MaxUploadMb);
        }
        catch (InvalidDataException)
        {
            throw new ValidationException("Invalid multipart upload payload.");
        }

        if (!Enum.TryParse<AttachmentOwnerType>(form["ownerType"], ignoreCase: true, out var ownerType))
        {
            throw new ValidationException("Invalid or missing ownerType.");
        }
        if (!Guid.TryParse(form["ownerId"], out var ownerId))
        {
            throw new ValidationException("Invalid or missing ownerId.");
        }
        if (!Enum.TryParse<AttachmentKind>(form["kind"], ignoreCase: true, out var kind))
        {
            throw new ValidationException("Invalid or missing kind.");
        }

        var label = form["label"].FirstOrDefault() ?? string.Empty;
        var bookingCode = form["bookingCode"].FirstOrDefault();
        var externalUrl = form["externalUrl"].FirstOrDefault();
        var file = form.Files.GetFile("file") ?? form.Files.FirstOrDefault();

        await using var stream = file?.OpenReadStream();
        var dto = await attachments.UploadAsync(
            tripId,
            userId,
            ownerType,
            ownerId,
            kind,
            label,
            bookingCode,
            externalUrl,
            stream,
            file?.FileName,
            file?.ContentType,
            ct);

        return Created($"/api/attachments/{dto.Id}", dto);
    }

    [Authorize]
    [HttpGet("attachments/{attachmentId:guid}")]
    public async Task<IActionResult> Download(Guid attachmentId, [FromQuery] string? size, CancellationToken ct)
    {
        var (stream, contentType, fileName) = await attachments.OpenAuthorizedAsync(
            attachmentId,
            SessionAuthHelper.GetRequiredUserId(User),
            PhotoRenditions.ParseSize(size),
            ct);
        return StreamAttachment(stream, contentType, fileName);
    }

    [Authorize]
    [HttpDelete("trips/{tripId:guid}/attachments/{attachmentId:guid}")]
    public async Task<IActionResult> DeleteAttachment(Guid tripId, Guid attachmentId, CancellationToken ct)
    {
        await attachments.DeleteAsync(tripId, attachmentId, SessionAuthHelper.GetRequiredUserId(User), ct);
        return NoContent();
    }

    [Authorize]
    [HttpGet("trips/{tripId:guid}/shares")]
    public async Task<IActionResult> ListShares(Guid tripId, CancellationToken ct) =>
        Ok(await shares.ListSharesAsync(tripId, SessionAuthHelper.GetRequiredUserId(User), ResolvePublicOrigin(), ct));

    [Authorize]
    [HttpPost("trips/{tripId:guid}/shares")]
    public async Task<IActionResult> CreateShare(Guid tripId, CreateShareLinkRequest request, CancellationToken ct)
    {
        var share = await shares.CreateShareAsync(
            tripId,
            SessionAuthHelper.GetRequiredUserId(User),
            request,
            ResolvePublicOrigin(),
            ct);
        return Created($"/api/shares/{share.Token}", share);
    }

    [Authorize]
    [HttpDelete("trips/{tripId:guid}/shares/{shareId:guid}")]
    public async Task<IActionResult> RevokeShare(Guid tripId, Guid shareId, CancellationToken ct)
    {
        await shares.RevokeShareAsync(tripId, shareId, SessionAuthHelper.GetRequiredUserId(User), ct);
        return NoContent();
    }

    [Authorize]
    [HttpGet("trips/{tripId:guid}/journal/shares")]
    public async Task<IActionResult> ListJournalShares(Guid tripId, CancellationToken ct) =>
        Ok(await journalShares.ListAsync(tripId, SessionAuthHelper.GetRequiredUserId(User), ResolvePublicOrigin(), ct));

    [Authorize]
    [HttpPost("trips/{tripId:guid}/journal/shares")]
    public async Task<IActionResult> CreateJournalShare(
        Guid tripId,
        [FromBody(EmptyBodyBehavior = Microsoft.AspNetCore.Mvc.ModelBinding.EmptyBodyBehavior.Allow)] CreateJournalShareRequest? request,
        CancellationToken ct)
    {
        var share = await journalShares.CreateAsync(
            tripId,
            SessionAuthHelper.GetRequiredUserId(User),
            request,
            ResolvePublicOrigin(),
            ct);
        return Created($"/api/shares/{share.Token}", share);
    }

    [Authorize]
    [HttpDelete("trips/{tripId:guid}/journal/shares/{shareId:guid}")]
    public async Task<IActionResult> RevokeJournalShare(Guid tripId, Guid shareId, CancellationToken ct)
    {
        await journalShares.RevokeAsync(tripId, shareId, SessionAuthHelper.GetRequiredUserId(User), ct);
        return NoContent();
    }

    [EnableRateLimiting("public")]
    [HttpGet("shares/{token}")]
    [CompressedAnswer]
    public async Task<IActionResult> GetSharedTrip(string token, CancellationToken ct) =>
        Ok(await shares.GetSharedTripAsync(token, ct));

    [EnableRateLimiting("sharePhotos")]
    [HttpGet("shares/{token}/attachments/{attachmentId:guid}")]
    public async Task<IActionResult> DownloadShared(string token, Guid attachmentId, [FromQuery] string? size, CancellationToken ct)
    {
        var (stream, contentType, fileName) = await attachments.OpenSharedAuthorizedAsync(token, attachmentId, PhotoRenditions.ParseSize(size), ct);
        return StreamAttachment(stream, contentType, fileName);
    }

    [EnableRateLimiting("weather")]
    [HttpGet("shares/{token}/days/{dayId:guid}/weather")]
    public async Task<IActionResult> GetSharedDayWeather(
        string token,
        Guid dayId,
        [FromServices] ITripAuthorizationService auth,
        [FromServices] WeatherService weather,
        CancellationToken ct)
    {
        await auth.ResolveActiveShareAsync(token, ct);
        return Ok(await weather.GetSharedDayWeatherAsync(token, dayId, ct));
    }

    private ObjectResult PayloadTooLarge(int maxUploadMb) => Problem(
        title: "Payload Too Large",
        detail: $"Upload exceeds the maximum allowed size of {maxUploadMb} MB.",
        statusCode: StatusCodes.Status413PayloadTooLarge);

    private FileStreamResult StreamAttachment(Stream stream, string contentType, string fileName)
    {
        try
        {
            var normalized = (fileName ?? string.Empty).Replace('\\', '/');
            var baseName = Path.GetFileName(normalized);
            var sanitizedFileName = new string(baseName
                .Where(c => !char.IsControl(c) && c != '"')
                .ToArray())
                .Trim();

            var isInlineSafe =
                contentType.StartsWith("image/", StringComparison.OrdinalIgnoreCase) ||
                contentType.Equals("application/pdf", StringComparison.OrdinalIgnoreCase);

            if (isInlineSafe)
            {
                var cd = new ContentDispositionHeaderValue("inline");
                if (!string.IsNullOrWhiteSpace(sanitizedFileName))
                {
                    cd.SetHttpFileName(sanitizedFileName);
                }
                Response.Headers.ContentDisposition = cd.ToString();
                return File(stream, contentType, enableRangeProcessing: true);
            }

            var downloadName = string.IsNullOrWhiteSpace(sanitizedFileName) ? "attachment" : sanitizedFileName;
            return File(stream, contentType, downloadName, enableRangeProcessing: true);
        }
        catch
        {
            stream.Dispose();
            throw;
        }
    }

    private string ResolvePublicOrigin()
    {
        var configured = config["Wegmarkerl:PublicBaseUrl"]?.Trim();
        return !string.IsNullOrEmpty(configured)
            ? configured.TrimEnd('/')
            : $"{Request.Scheme}://{Request.Host}";
    }
}
