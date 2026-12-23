using System.IO.Compression;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using Wegmarkerl.Businesslogic.Helpers;
using Wegmarkerl.Businesslogic.Interfaces;
using Wegmarkerl.Businesslogic.Rules;
using Wegmarkerl.DataAccess.Interfaces;
using Wegmarkerl.Entities;
using Wegmarkerl.Entities.DTOs;
using Wegmarkerl.Entities.Enums;
using Wegmarkerl.Entities.Helpers;

namespace Wegmarkerl.Businesslogic.Services;

public sealed class BackupService(
    IWegmarkerlDbContext db,
    ITripAuthorizationService auth,
    IFileStorage fileStorage,
    ISettingsStore settingsStore,
    TripService tripService,
    CountryLookup countryLookup,
    ILogger<BackupService> logger)
{
    private const int ZipFileBufferSize = 65536;

    public async Task<(Stream ZipStream, string FileName)> ExportTripZipAsync(
        Guid tripId,
        Guid userId,
        CancellationToken cancellationToken = default)
    {
        var role = await auth.EnsureCanReadAsync(tripId, userId, cancellationToken);

        var trip = await db.Trips
            .AsNoTracking()
            .Include(t => t.Days).ThenInclude(d => d.Stops)
            .Include(t => t.Days).ThenInclude(d => d.Legs)
            .Include(t => t.Days).ThenInclude(d => d.Weather)
            .Include(t => t.Categories)
            .Include(t => t.Attachments)
            .FirstOrDefaultAsync(t => t.Id == tripId, cancellationToken)
            ?? throw new NotFoundException("Trip not found.");

        var journalState = await db.TripMembers
            .AsNoTracking()
            .Where(m => m.TripId == tripId && m.UserId == userId)
            .Select(m => m.JournalState)
            .FirstOrDefaultAsync(cancellationToken);

        var exportSharedChapter = JournalMembershipRules.IsInSharedChapter(trip.SharedJournalEnabled, role, journalState);
        var activeChapter = exportSharedChapter
            ? await db.JournalChapters
                .AsNoTracking()
                .FirstOrDefaultAsync(c => c.TripId == tripId && c.OwnerUserId == null, cancellationToken)
            : await db.JournalChapters
                .AsNoTracking()
                .FirstOrDefaultAsync(
                    c => c.TripId == tripId && c.OwnerUserId == userId && c.State == JournalChapterState.Active,
                    cancellationToken);

        var exportedChapter = activeChapter is null
            ? null
            : new ExportTripJournalChapterData(activeChapter.SchemaVersion, activeChapter.DocumentJson);

        var stream = await BuildTempZipStreamAsync(async archive =>
        {
            var missingFiles = new List<MissingAttachmentFile>();
            var exportData = await WriteTripIntoArchiveAsync(
                archive,
                trip,
                prefix: "",
                includeMembers: false,
                exportedChapter,
                allChapters: null,
                missingFiles,
                cancellationToken);
            var bundle = new ExportBundle(1, DateTimeOffset.UtcNow, exportData, missingFiles);
            await WriteJsonEntryAsync(archive, "trip.json", bundle, cancellationToken);
        });

        var safeTitle = new string(trip.Title.Where(c => char.IsLetterOrDigit(c) || c == '-' || c == '_').ToArray());
        if (string.IsNullOrWhiteSpace(safeTitle)) safeTitle = "trip";
        return (stream, $"wegmarkerl-{safeTitle}.zip");
    }

    public async Task<TripDetailDto> ImportTripZipAsync(
        Stream zipStream,
        Guid userId,
        CancellationToken cancellationToken = default)
    {
        using var archive = TripArchiveReader.Open(zipStream);
        var src = await TripArchiveReader.ReadTripAsync(archive, cancellationToken);
        var import = TripImportGraph.Create(src, userId);

        var globalCategoryIds = (await db.Categories
            .AsNoTracking()
            .Where(c => c.TripId == null)
            .Select(c => c.Id)
            .ToListAsync(cancellationToken))
            .ToHashSet();

        import.AddCategories(src.CustomCategories ?? []);
        import.AddDays(src.Days ?? [], globalCategoryIds, countryLookup);

        var settings = await settingsStore.GetAsync(cancellationToken);
        var maxBytes = (long)settings.MaxUploadMb * 1024L * 1024L;
        var files = new TripImportAttachments(archive, fileStorage, maxBytes, logger);

        try
        {
            await files.AddAsync(import, src.Attachments ?? [], cancellationToken);
            import.ApplyCover(src.CoverAttachmentId);
            import.AddJournalChapter(src.JournalChapter, LogDroppedJournalElement);

            db.Trips.Add(import.Trip);
            await db.SaveChangesAsync(cancellationToken);
        }
        catch
        {
            await files.DeleteWrittenAsync();
            throw;
        }

        return await tripService.LoadTripDetailAsync(import.Trip.Id, TripRole.Owner, cancellationToken);
    }

    public async Task<(Stream ZipStream, string FileName)> ExportAdminDisasterBackupAsync(CancellationToken cancellationToken = default)
    {
        var trips = await db.Trips
            .AsNoTracking()
            .Include(t => t.Days).ThenInclude(d => d.Stops)
            .Include(t => t.Days).ThenInclude(d => d.Legs)
            .Include(t => t.Days).ThenInclude(d => d.Weather)
            .Include(t => t.Categories)
            .Include(t => t.Attachments)
            .Include(t => t.Members)
            .Include(t => t.JournalChapters)
            .OrderBy(t => t.CreatedAt)
            .ToListAsync(cancellationToken);

        var settings = await settingsStore.GetAsync(cancellationToken);
        var users = await db.Users
            .AsNoTracking()
            .Select(u => new { u.Id, u.Email, u.DisplayName, u.Role, u.Locale, u.IsActive, u.CreatedAt })
            .ToListAsync(cancellationToken);

        var externalLogins = await db.ExternalLogins
            .AsNoTracking()
            .Select(e => new { e.Id, e.UserId, e.Provider, e.Issuer, e.Subject, e.Email, e.CreatedAt })
            .ToListAsync(cancellationToken);

        var tripMembers = await db.TripMembers
            .AsNoTracking()
            .Select(m => new { m.TripId, m.UserId, m.Role, m.JournalState, m.JournalStateChangedAt, m.AddedAt })
            .ToListAsync(cancellationToken);

        var journalChapters = await db.JournalChapters
            .AsNoTracking()
            .OrderBy(c => c.TripId)
            .ThenBy(c => c.OwnerUserId)
            .Select(ExportJournalChapterData.Projection)
            .ToListAsync(cancellationToken);

        var journalBooks = await db.JournalBooks
            .AsNoTracking()
            .OrderBy(b => b.UserId)
            .Select(b => new ExportJournalBookData(b.UserId, b.DocumentJson, b.Revision, b.UpdatedAt))
            .ToListAsync(cancellationToken);

        var stream = await BuildTempZipStreamAsync(async archive =>
        {
            var missingFiles = new List<MissingAttachmentFile>();
            var exportedTrips = await WriteBackupTripsAsync(archive, trips, missingFiles, cancellationToken);

            var manifest = new
            {
                formatVersion = 1,
                exportedAt = DateTimeOffset.UtcNow,
                users,
                externalLogins,
                settings = DtoMapper.ToAdminDto(settings),
                tripMembers,
                journalChapters,
                journalBooks,
                trips = exportedTrips,
                missingFiles
            };

            await WriteJsonEntryAsync(archive, "backup.json", manifest, cancellationToken);
        });

        var stamp = DateTimeOffset.UtcNow.ToString("yyyyMMdd-HHmmss");
        return (stream, $"wegmarkerl-backup-{stamp}.zip");
    }

    private async Task<List<ExportTripData>> WriteBackupTripsAsync(
        ZipArchive archive,
        List<Trip> trips,
        List<MissingAttachmentFile> missingFiles,
        CancellationToken cancellationToken)
    {
        var exportedTrips = new List<ExportTripData>(trips.Count);
        foreach (var trip in trips)
        {
            var tripChapters = trip.JournalChapters
                .OrderBy(c => c.OwnerUserId)
                .Select(ExportJournalChapterData.From)
                .ToList();

            var data = await WriteTripIntoArchiveAsync(
                archive,
                trip,
                prefix: $"trips/{trip.Id}/",
                includeMembers: true,
                singleTripChapter: null,
                allChapters: tripChapters,
                missingFiles,
                cancellationToken);
            exportedTrips.Add(data);
        }

        return exportedTrips;
    }

    private static async Task WriteJsonEntryAsync<T>(
        ZipArchive archive,
        string entryName,
        T value,
        CancellationToken cancellationToken)
    {
        var entry = archive.CreateEntry(entryName, CompressionLevel.Optimal);
        await using var entryStream = entry.Open();
        await JsonSerializer.SerializeAsync(entryStream, value, TripArchiveFormat.JsonOptions, cancellationToken);
    }

    private static async Task<Stream> BuildTempZipStreamAsync(Func<ZipArchive, Task> writeArchiveAsync)
    {
        var tempPath = Path.Combine(Path.GetTempPath(), $"wegmarkerl-zip-{Guid.NewGuid():N}.zip");
        try
        {
            await using (var writeStream = new FileStream(
                tempPath,
                FileMode.CreateNew,
                FileAccess.ReadWrite,
                FileShare.None,
                ZipFileBufferSize,
                useAsync: true))
            using (var archive = new ZipArchive(writeStream, ZipArchiveMode.Create, leaveOpen: false))
            {
                await writeArchiveAsync(archive);
            }

            return new FileStream(
                tempPath,
                FileMode.Open,
                FileAccess.Read,
                FileShare.Read,
                ZipFileBufferSize,
                FileOptions.Asynchronous | FileOptions.SequentialScan | FileOptions.DeleteOnClose);
        }
        catch
        {
            TryDeleteTempFile(tempPath);
            throw;
        }
    }

    private static void TryDeleteTempFile(string path)
    {
        try
        {
            if (File.Exists(path))
            {
                File.Delete(path);
            }
        }
        catch
        {
            // Best-effort temp file cleanup
        }
    }

    internal static string SanitizeArchiveFileName(string? rawName)
    {
        if (string.IsNullOrWhiteSpace(rawName))
        {
            return "file";
        }

        // Normalize Windows and POSIX path separators and extract basename
        var normalized = rawName.Replace('\\', '/');
        var lastSlash = normalized.LastIndexOf('/');
        var baseName = lastSlash >= 0 ? normalized[(lastSlash + 1)..] : normalized;

        // Strip drive-letter prefix (e.g. "C:foo.txt") and colons / unsafe chars / control chars
        var cleanedChars = new char[baseName.Length];
        var len = 0;
        foreach (var ch in baseName)
        {
            if (char.IsControl(ch) || ch is '/' or '\\' or ':' or '<' or '>' or '"' or '|' or '?' or '*')
            {
                continue;
            }
            cleanedChars[len++] = ch;
        }

        var cleaned = new string(cleanedChars, 0, len).Trim();
        while (cleaned.Contains("..", StringComparison.Ordinal))
        {
            cleaned = cleaned.Replace("..", "_", StringComparison.Ordinal);
        }

        cleaned = cleaned.Trim('.', ' ');
        if (string.IsNullOrWhiteSpace(cleaned))
        {
            return "file";
        }

        if (cleaned.Length > 120)
        {
            var ext = Path.GetExtension(cleaned);
            if (ext.Length is > 0 and <= 16)
            {
                cleaned = cleaned[..(120 - ext.Length)] + ext;
            }
            else
            {
                cleaned = cleaned[..120];
            }
        }

        return cleaned;
    }

    private void LogDroppedJournalElement(string elementId, JournalImportDrop reason)
    {
        if (reason == JournalImportDrop.PhotoNotImported)
        {
            logger.LogWarning(
                "Skipping imported journal photo element {ElementId}: referenced image attachment was not imported.",
                elementId);
        }
        else
        {
            logger.LogWarning(
                "Skipping imported journal element {ElementId}: referenced day was not imported.",
                elementId);
        }
    }

    private async Task<ExportTripData> WriteTripIntoArchiveAsync(
        ZipArchive archive,
        Trip trip,
        string prefix,
        bool includeMembers,
        ExportTripJournalChapterData? singleTripChapter,
        IReadOnlyList<ExportJournalChapterData>? allChapters,
        List<MissingAttachmentFile> missingFiles,
        CancellationToken cancellationToken)
    {
        var attachmentExports = new List<ExportAttachmentData>();

        foreach (var att in trip.Attachments)
        {
            string? archivePath = null;
            if (!string.IsNullOrEmpty(att.StorageKey))
            {
                try
                {
                    await using var stream = await fileStorage.OpenReadAsync(att.StorageKey, cancellationToken);
                    var safeName = SanitizeArchiveFileName(att.FileName);
                    archivePath = $"{prefix}attachments/{att.Id}_{safeName}";
                    var entry = archive.CreateEntry(archivePath, CompressionLevel.Optimal);
                    await using var dest = entry.Open();
                    await stream.CopyToAsync(dest, cancellationToken);
                }
                catch (Exception ex) when (ex is FileNotFoundException or DirectoryNotFoundException)
                {
                    archivePath = null;
                    missingFiles.Add(new MissingAttachmentFile(trip.Id, att.Id, att.FileName, att.StorageKey));
                }
            }

            attachmentExports.Add(new ExportAttachmentData(
                att.Id,
                att.OwnerType,
                att.OwnerId,
                att.Kind,
                att.Label,
                att.FileName,
                att.ContentType,
                att.SizeBytes,
                att.ExternalUrl,
                att.BookingCode,
                archivePath));
        }

        return TripArchiveMapping.ToExport(
            trip, attachmentExports, includeMembers, singleTripChapter, allChapters);
    }
}
