using System.IO.Compression;
using Microsoft.Extensions.Logging;
using Wegmarkerl.Businesslogic.Helpers;
using Wegmarkerl.Businesslogic.Interfaces;
using Wegmarkerl.Entities;
using Wegmarkerl.Entities.DTOs;
using Wegmarkerl.Entities.Enums;

namespace Wegmarkerl.Businesslogic.Services;

/// Copies one archive's attachments into file storage and remembers what it wrote, so a failed import can remove it.
internal sealed class TripImportAttachments(
    ZipArchive archive,
    IFileStorage fileStorage,
    long maxUploadBytes,
    ILogger logger)
{
    private readonly HashSet<string> _seenArchivePaths = new(StringComparer.OrdinalIgnoreCase);
    private readonly List<string> _savedStorageKeys = [];
    private long _totalBytes;

    public async Task AddAsync(
        TripImportGraph import,
        IReadOnlyList<ExportAttachmentData> attachments,
        CancellationToken cancellationToken)
    {
        foreach (var source in attachments)
        {
            await AddOneAsync(import, source, cancellationToken);
        }
    }

    public async Task DeleteWrittenAsync()
    {
        foreach (var key in _savedStorageKeys)
        {
            try
            {
                await fileStorage.DeleteAsync(key, CancellationToken.None);
            }
            catch
            {
                // Best-effort cleanup of partially imported files
            }
        }
    }

    private async Task AddOneAsync(TripImportGraph import, ExportAttachmentData att, CancellationToken cancellationToken)
    {
        if (!Enum.IsDefined(att.OwnerType) || !Enum.IsDefined(att.Kind))
        {
            throw new ValidationException("Invalid trip archive: invalid attachment type or kind.");
        }

        if (import.MapOwnerId(att.OwnerType, att.OwnerId) is not { } ownerId)
        {
            return;
        }

        var bookingCode = TripImportFields.Optional(att.BookingCode, "Attachment booking code", AttachmentService.MaxBookingCodeLength);
        var fileName = TripImportFields.Optional(att.FileName, "Attachment file name", AttachmentService.MaxFileNameLength);
        var externalUrl = TripImportFields.HttpUrl(att.ExternalUrl);
        if (externalUrl is not null && externalUrl.Length > AttachmentService.MaxExternalUrlLength)
        {
            throw new ValidationException($"Attachment external URL must be at most {AttachmentService.MaxExternalUrlLength} characters.");
        }

        var attachment = new Attachment
        {
            Id = Guid.NewGuid(),
            OwnerType = att.OwnerType,
            OwnerId = ownerId,
            Kind = att.Kind,
            Label = ImportLabel(att.Label, fileName, externalUrl),
            FileName = fileName,
            ContentType = att.ContentType,
            ExternalUrl = externalUrl,
            BookingCode = bookingCode
        };

        if (att.Kind == AttachmentKind.Link)
        {
            if (string.IsNullOrWhiteSpace(externalUrl))
            {
                logger.LogWarning("Skipping imported link attachment {AttachmentId} with missing or invalid URL.", att.Id);
                return;
            }
        }
        else
        {
            if (await StoreFileAsync(att, fileName, cancellationToken) is not { } stored)
            {
                return;
            }

            attachment.StorageKey = stored.StorageKey;
            attachment.ContentType = stored.ContentType;
            attachment.SizeBytes = stored.SizeBytes;
        }

        import.AddAttachment(att.Id, attachment);
    }

    private static string ImportLabel(string? label, string? fileName, string? externalUrl)
    {
        if (!string.IsNullOrWhiteSpace(label))
        {
            return TripImportFields.Required(label, "Attachment label", AttachmentService.MaxLabelLength);
        }

        var fallback = (fileName ?? externalUrl ?? "Attachment").Trim();
        return fallback.Length > AttachmentService.MaxLabelLength
            ? fallback[..AttachmentService.MaxLabelLength]
            : fallback;
    }

    /// Null when the archive has no file for this attachment, which skips it.
    private async Task<StoredFileResult?> StoreFileAsync(
        ExportAttachmentData att,
        string? fileName,
        CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(att.ArchiveEntryPath))
        {
            logger.LogWarning("Skipping imported binary attachment {AttachmentId} with no archive entry path.", att.Id);
            return null;
        }

        if (!TripImportFields.IsSafeEntryPath(att.ArchiveEntryPath))
        {
            throw new ValidationException("Invalid trip archive: unsafe attachment archive path.");
        }

        if (!_seenArchivePaths.Add(att.ArchiveEntryPath))
        {
            throw new ValidationException("Invalid trip archive: duplicate attachment entry reference.");
        }

        var fileEntry = archive.GetEntry(att.ArchiveEntryPath);
        if (fileEntry is null)
        {
            logger.LogWarning(
                "Skipping imported attachment {AttachmentId}: archive entry '{ArchiveEntryPath}' was not found.",
                att.Id,
                att.ArchiveEntryPath);
            return null;
        }

        var remainingBudget = TripArchiveFormat.MaxTotalAttachmentBytes - _totalBytes;
        var perFileMax = Math.Min(maxUploadBytes, remainingBudget);
        if (perFileMax <= 0)
        {
            throw new ValidationException("Total decompressed attachment size exceeds the 100 MB limit.");
        }

        var declaredContentType = att.ContentType ?? "application/octet-stream";
        await using var fileStream = fileEntry.Open();
        // Imported images get the same EXIF/GPS stripping as direct uploads.
        var (streamToSave, shouldDispose) = await ImageMetadataStripper.StripIfSupportedAsync(
            fileStream,
            declaredContentType,
            perFileMax,
            cancellationToken);
        StoredFileResult stored;
        try
        {
            stored = await fileStorage.SaveAsync(
                streamToSave,
                fileName ?? "attachment",
                declaredContentType,
                perFileMax,
                cancellationToken);
        }
        finally
        {
            if (shouldDispose)
            {
                await streamToSave.DisposeAsync();
            }
        }
        _savedStorageKeys.Add(stored.StorageKey);
        _totalBytes += stored.SizeBytes;
        return stored;
    }
}
