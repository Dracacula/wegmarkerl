using System.IO.Compression;
using System.Text.Json;
using System.Text.Json.Serialization;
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
    private const int MaxZipEntries = 500;
    private const int MaxTripJsonBytes = 5 * 1024 * 1024;
    private const int MaxImportedAttachments = 200;
    private const long MaxTotalAttachmentBytes = 100L * 1024L * 1024L;
    private const long MaxTotalUncompressedBytes = MaxTripJsonBytes + MaxTotalAttachmentBytes;
    private const int MaxImportedCategories = 100;
    private const int MaxImportedDays = 365;
    private const double MinDayWeatherTempC = -80;
    private const double MaxDayWeatherTempC = 70;
    private const int MaxImportedStops = 5000;
    private const int ZipFileBufferSize = 65536;

    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        WriteIndented = true,
        Converters = { new JsonStringEnumConverter() }
    };

    private sealed record ExportBundle(
        int FormatVersion,
        DateTimeOffset ExportedAt,
        ExportTripData Trip,
        IReadOnlyList<MissingAttachmentFile>? MissingFiles = null);

    private sealed record MissingAttachmentFile(
        Guid TripId,
        Guid AttachmentId,
        string? FileName,
        string StorageKey);

    private sealed record ExportMemberData(
        Guid UserId,
        TripRole Role,
        DateTimeOffset AddedAt,
        bool? UseSharedJournal = null);

    private sealed record ExportTripJournalChapterData(
        int SchemaVersion,
        string DocumentJson);

    private sealed record ExportJournalChapterData(
        Guid Id,
        Guid TripId,
        Guid? OwnerUserId,
        int SchemaVersion,
        string DocumentJson,
        int Revision,
        Guid? UpdatedByUserId,
        DateTimeOffset CreatedAt,
        DateTimeOffset UpdatedAt);

    private sealed record ExportJournalBookData(
        Guid UserId,
        string DocumentJson,
        int Revision,
        DateTimeOffset UpdatedAt);

    private sealed record ExportTripData(
        Guid Id,
        string Title,
        string? Description,
        DateOnly? StartDate,
        DateOnly? EndDate,
        string? GeneralNotes,
        IReadOnlyList<ExportCategoryData> CustomCategories,
        IReadOnlyList<ExportDayData> Days,
        IReadOnlyList<ExportAttachmentData> Attachments,
        Guid? CoverAttachmentId = null,
        IReadOnlyList<ExportMemberData>? Members = null,
        bool SharedJournalEnabled = false,
        ExportTripJournalChapterData? JournalChapter = null,
        IReadOnlyList<ExportJournalChapterData>? JournalChapters = null);

    private sealed record ExportCategoryData(
        Guid Id,
        string Name,
        string Icon,
        string ColorHex,
        int SortOrder);

    private sealed record ExportDayData(
        Guid Id,
        TripDayKind Kind,
        DateOnly? Date,
        string Title,
        int SortOrder,
        string? Notes,
        IReadOnlyList<ExportStopData> Stops,
        IReadOnlyList<ExportLegData> Legs,
        ExportDayWeatherData? Weather = null);

    private sealed record ExportDayWeatherData(
        DateOnly Date,
        WeatherCondition Condition,
        double TempMinC,
        double TempMaxC,
        int? PrecipitationProbability,
        double? WindSpeedKmh,
        string? LocationLabel,
        DateTimeOffset CapturedAt);

    private sealed record ExportStopData(
        Guid Id,
        Guid? CategoryId,
        int SortOrder,
        string Title,
        TimeOnly? StartTime,
        TimeOnly? EndTime,
        double? Latitude,
        double? Longitude,
        string? Address,
        string? WebsiteUrl,
        string? BookingRef,
        string? MetadataJson,
        string? Notes,
        bool IsPrivateNotes,
        bool IsTimeFixed = false);

    private sealed record ExportLegData(
        Guid Id,
        Guid FromStopId,
        Guid ToStopId,
        TravelMode Mode,
        bool IsManualOverride,
        int? DurationMinutes,
        int? DistanceMeters,
        string? RouteGeoJson,
        string? Carrier,
        string? LineOrFlightNumber,
        TimeOnly? DepartureTime,
        TimeOnly? ArrivalTime,
        string? BookingRef,
        string? Notes);

    private sealed record ExportAttachmentData(
        Guid Id,
        AttachmentOwnerType OwnerType,
        Guid OwnerId,
        AttachmentKind Kind,
        string Label,
        string? FileName,
        string? ContentType,
        long SizeBytes,
        string? ExternalUrl,
        string? BookingCode,
        string? ArchiveEntryPath);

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

        var useSharedJournal = await db.TripMembers
            .AsNoTracking()
            .Where(m => m.TripId == tripId && m.UserId == userId)
            .Select(m => m.UseSharedJournal)
            .FirstOrDefaultAsync(cancellationToken);

        var exportSharedChapter = JournalService.ShouldUseSharedChapter(trip.SharedJournalEnabled, role, useSharedJournal);
        var activeChapter = exportSharedChapter
            ? await db.JournalChapters
                .AsNoTracking()
                .FirstOrDefaultAsync(c => c.TripId == tripId && c.OwnerUserId == null, cancellationToken)
            : await db.JournalChapters
                .AsNoTracking()
                .FirstOrDefaultAsync(c => c.TripId == tripId && c.OwnerUserId == userId, cancellationToken);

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
            var jsonEntry = archive.CreateEntry("trip.json", CompressionLevel.Optimal);
            await using var entryStream = jsonEntry.Open();
            await JsonSerializer.SerializeAsync(entryStream, bundle, JsonOptions, cancellationToken);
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
        ZipArchive archive;
        try
        {
            archive = new ZipArchive(zipStream, ZipArchiveMode.Read, leaveOpen: true);
        }
        catch (InvalidDataException)
        {
            throw new ValidationException("Invalid or corrupted trip ZIP archive.");
        }

        using (archive)
        {
            if (archive.Entries.Count > MaxZipEntries)
            {
                throw new ValidationException($"Trip archive contains too many entries (maximum {MaxZipEntries}).");
            }

            long declaredTotalBytes = 0;
            foreach (var entry in archive.Entries)
            {
                if (entry.Length < 0 || entry.Length > MaxTotalUncompressedBytes - declaredTotalBytes)
                {
                    throw new ValidationException("Trip archive uncompressed size exceeds the maximum allowed limit.");
                }
                declaredTotalBytes += entry.Length;
            }

            var jsonEntry = archive.GetEntry("trip.json")
                ?? throw new ValidationException("Invalid trip archive: missing trip.json.");

            ExportBundle? bundle;
            await using (var entryStream = jsonEntry.Open())
            {
                using var boundedJson = await ReadBoundedStreamAsync(
                    entryStream,
                    MaxTripJsonBytes,
                    "trip.json exceeds the maximum allowed size of 5 MB.",
                    cancellationToken);
                try
                {
                    bundle = await JsonSerializer.DeserializeAsync<ExportBundle>(boundedJson, JsonOptions, cancellationToken);
                }
                catch (JsonException)
                {
                    throw new ValidationException("Invalid trip archive: malformed trip.json.");
                }
            }

            if (bundle?.Trip is null)
            {
                throw new ValidationException("Invalid trip archive: unreadable trip.json.");
            }

            var src = bundle.Trip;
            var srcCategories = src.CustomCategories ?? [];
            var srcDays = src.Days ?? [];
            var srcAttachments = src.Attachments ?? [];

            var tripTitle = ValidateRequiredString(src.Title, "Trip title", 200);
            var tripDescription = ValidateOptionalString(src.Description, "Trip description", 2000);
            if (src.StartDate.HasValue && src.EndDate.HasValue && src.EndDate.Value < src.StartDate.Value)
            {
                throw new ValidationException("Invalid trip archive: end date cannot be earlier than start date.");
            }

            if (srcCategories.Count > MaxImportedCategories)
            {
                throw new ValidationException($"Trip archive contains too many custom categories (maximum {MaxImportedCategories}).");
            }

            if (srcDays.Count > MaxImportedDays)
            {
                throw new ValidationException($"Trip archive contains too many days (maximum {MaxImportedDays}).");
            }

            if (srcAttachments.Count > MaxImportedAttachments)
            {
                throw new ValidationException($"Trip archive contains too many attachments (maximum {MaxImportedAttachments}).");
            }

            var now = DateTimeOffset.UtcNow;
            var newTripId = Guid.NewGuid();

            var categoryMap = new Dictionary<Guid, Guid>();
            var dayMap = new Dictionary<Guid, Guid>();
            var stopMap = new Dictionary<Guid, Guid>();
            var legMap = new Dictionary<Guid, Guid>();
            var attachmentMap = new Dictionary<Guid, Guid>();

            var globalCategoryIds = (await db.Categories
                .AsNoTracking()
                .Where(c => c.TripId == null)
                .Select(c => c.Id)
                .ToListAsync(cancellationToken))
                .ToHashSet();

            var trip = new Trip
            {
                Id = newTripId,
                Title = tripTitle,
                Description = tripDescription,
                StartDate = src.StartDate,
                EndDate = src.EndDate,
                GeneralNotes = src.GeneralNotes,
                CreatedByUserId = userId,
                RowVersion = 1,
                CreatedAt = now,
                UpdatedAt = now
            };

            trip.Members.Add(new TripMember
            {
                TripId = newTripId,
                UserId = userId,
                Role = TripRole.Owner,
                AddedAt = now
            });

            foreach (var cat in srcCategories)
            {
                var catName = ValidateRequiredString(cat.Name, "Category name", 100);
                var catIcon = string.IsNullOrWhiteSpace(cat.Icon)
                    ? "map-pin"
                    : ValidateRequiredString(cat.Icon, "Category icon", 64);
                var catColor = string.IsNullOrWhiteSpace(cat.ColorHex)
                    ? "#1B5E4B"
                    : ValidateRequiredString(cat.ColorHex, "Category color", 16);

                var newCatId = Guid.NewGuid();
                categoryMap[cat.Id] = newCatId;
                trip.Categories.Add(new Category
                {
                    Id = newCatId,
                    TripId = newTripId,
                    Name = catName,
                    Icon = catIcon,
                    ColorHex = catColor,
                    SortOrder = cat.SortOrder
                });
            }

            var totalStopCount = 0;
            foreach (var d in srcDays.OrderBy(x => x.SortOrder))
            {
                if (!Enum.IsDefined(d.Kind))
                {
                    throw new ValidationException("Invalid trip archive: invalid day kind.");
                }

                var dayTitle = ValidateRequiredString(d.Title, "Day title", 200);
                var newDayId = Guid.NewGuid();
                dayMap[d.Id] = newDayId;

                var day = new TripDay
                {
                    Id = newDayId,
                    TripId = newTripId,
                    Kind = d.Kind,
                    Date = d.Date,
                    Title = dayTitle,
                    SortOrder = d.SortOrder,
                    Notes = d.Notes
                };

                var dayStopMap = new Dictionary<Guid, Guid>();
                var srcStops = d.Stops ?? [];
                totalStopCount += srcStops.Count;
                if (totalStopCount > MaxImportedStops)
                {
                    throw new ValidationException($"Trip archive contains too many stops (maximum {MaxImportedStops}).");
                }

                foreach (var s in srcStops.OrderBy(x => x.SortOrder))
                {
                    var stopTitle = ValidateRequiredString(s.Title, "Stop title", 200);
                    var stopAddress = ValidateOptionalString(s.Address, "Stop address", 500);
                    var stopBookingRef = ValidateOptionalString(s.BookingRef, "Stop booking reference", 120);
                    var sanitizedWebsite = SanitizeHttpUrl(s.WebsiteUrl);
                    if (sanitizedWebsite is not null && sanitizedWebsite.Length > 1000)
                    {
                        throw new ValidationException("Stop website URL must be at most 1000 characters.");
                    }

                    if (s.Latitude.HasValue && (!double.IsFinite(s.Latitude.Value) || s.Latitude.Value is < -90 or > 90))
                    {
                        throw new ValidationException("Invalid trip archive: stop latitude must be between -90 and 90.");
                    }
                    if (s.Longitude.HasValue && (!double.IsFinite(s.Longitude.Value) || s.Longitude.Value is < -180 or > 180))
                    {
                        throw new ValidationException("Invalid trip archive: stop longitude must be between -180 and 180.");
                    }

                    var newStopId = Guid.NewGuid();
                    stopMap[s.Id] = newStopId;
                    dayStopMap[s.Id] = newStopId;

                    Guid? mappedCategoryId = null;
                    if (s.CategoryId.HasValue)
                    {
                        if (categoryMap.TryGetValue(s.CategoryId.Value, out var customId))
                        {
                            mappedCategoryId = customId;
                        }
                        else if (globalCategoryIds.Contains(s.CategoryId.Value))
                        {
                            mappedCategoryId = s.CategoryId.Value;
                        }
                    }

                    day.Stops.Add(new TripStop
                    {
                        Id = newStopId,
                        TripDayId = newDayId,
                        CategoryId = mappedCategoryId,
                        SortOrder = s.SortOrder,
                        Title = stopTitle,
                        StartTime = s.StartTime,
                        EndTime = s.EndTime,
                        IsTimeFixed = s.IsTimeFixed && s.StartTime.HasValue,
                        Latitude = s.Latitude,
                        Longitude = s.Longitude,
                        CountryCode = s.Latitude.HasValue && s.Longitude.HasValue
                            ? countryLookup.Lookup(s.Latitude.Value, s.Longitude.Value)
                            : null,
                        Address = stopAddress,
                        WebsiteUrl = sanitizedWebsite,
                        BookingRef = stopBookingRef,
                        MetadataJson = s.MetadataJson,
                        Notes = s.Notes,
                        IsPrivateNotes = s.IsPrivateNotes,
                        RowVersion = 1
                    });
                }

                foreach (var l in d.Legs ?? [])
                {
                    if (!Enum.IsDefined(l.Mode))
                    {
                        throw new ValidationException("Invalid trip archive: invalid travel mode.");
                    }

                    if (!dayStopMap.TryGetValue(l.FromStopId, out var fromId) ||
                        !dayStopMap.TryGetValue(l.ToStopId, out var toId) ||
                        fromId == toId)
                    {
                        throw new ValidationException("Invalid trip archive: travel leg references stops outside its day.");
                    }

                    var carrier = ValidateOptionalString(l.Carrier, "Leg carrier", 120);
                    var lineNumber = ValidateOptionalString(l.LineOrFlightNumber, "Leg line or flight number", 64);
                    var legBookingRef = ValidateOptionalString(l.BookingRef, "Leg booking reference", 120);

                    var newLegId = Guid.NewGuid();
                    legMap[l.Id] = newLegId;

                    day.Legs.Add(new TravelLeg
                    {
                        Id = newLegId,
                        TripDayId = newDayId,
                        FromStopId = fromId,
                        ToStopId = toId,
                        Mode = l.Mode,
                        IsManualOverride = l.IsManualOverride,
                        DurationMinutes = l.DurationMinutes,
                        DistanceMeters = l.DistanceMeters,
                        RouteGeoJson = l.RouteGeoJson,
                        RoutingStatus = l.IsManualOverride
                            ? RouteCalculationStatus.Manual
                            : !string.IsNullOrWhiteSpace(l.RouteGeoJson)
                                ? RouteCalculationStatus.Calculated
                                : l.DistanceMeters.HasValue || l.DurationMinutes.HasValue
                                    ? RouteCalculationStatus.Fallback
                                    : RouteCalculationStatus.None,
                        RouteVersion = 1,
                        Carrier = carrier,
                        LineOrFlightNumber = lineNumber,
                        DepartureTime = l.DepartureTime,
                        ArrivalTime = l.ArrivalTime,
                        BookingRef = legBookingRef,
                        Notes = l.Notes
                    });
                }

                day.Weather = ImportDayWeather(d.Weather, newDayId);
                trip.Days.Add(day);
            }

            var settings = await settingsStore.GetAsync(cancellationToken);
            var maxBytes = (long)settings.MaxUploadMb * 1024L * 1024L;
            var seenArchivePaths = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            var savedStorageKeys = new List<string>();
            long totalAttachmentBytes = 0;

            try
            {
                foreach (var att in srcAttachments)
                {
                    if (!Enum.IsDefined(att.OwnerType) || !Enum.IsDefined(att.Kind))
                    {
                        throw new ValidationException("Invalid trip archive: invalid attachment type or kind.");
                    }

                    Guid? mappedOwnerId = att.OwnerType switch
                    {
                        AttachmentOwnerType.Trip => newTripId,
                        AttachmentOwnerType.Day => dayMap.TryGetValue(att.OwnerId, out var did) ? did : null,
                        AttachmentOwnerType.Stop => stopMap.TryGetValue(att.OwnerId, out var sid) ? sid : null,
                        AttachmentOwnerType.Leg => legMap.TryGetValue(att.OwnerId, out var lid) ? lid : null,
                        _ => null
                    };

                    if (!mappedOwnerId.HasValue)
                    {
                        continue;
                    }

                    var bookingCode = ValidateOptionalString(att.BookingCode, "Attachment booking code", AttachmentService.MaxBookingCodeLength);
                    var fileName = ValidateOptionalString(att.FileName, "Attachment file name", AttachmentService.MaxFileNameLength);
                    var sanitizedExternalUrl = SanitizeHttpUrl(att.ExternalUrl);
                    if (sanitizedExternalUrl is not null && sanitizedExternalUrl.Length > AttachmentService.MaxExternalUrlLength)
                    {
                        throw new ValidationException($"Attachment external URL must be at most {AttachmentService.MaxExternalUrlLength} characters.");
                    }

                    string label;
                    if (string.IsNullOrWhiteSpace(att.Label))
                    {
                        var fallback = (fileName ?? sanitizedExternalUrl ?? "Attachment").Trim();
                        label = fallback.Length > AttachmentService.MaxLabelLength
                            ? fallback[..AttachmentService.MaxLabelLength]
                            : fallback;
                    }
                    else
                    {
                        label = ValidateRequiredString(att.Label, "Attachment label", AttachmentService.MaxLabelLength);
                    }

                    string? storageKey = null;
                    string? contentType = att.ContentType;
                    long sizeBytes = 0;

                    if (att.Kind == AttachmentKind.Link)
                    {
                        if (string.IsNullOrWhiteSpace(sanitizedExternalUrl))
                        {
                            logger.LogWarning("Skipping imported link attachment {AttachmentId} with missing or invalid URL.", att.Id);
                            continue;
                        }
                    }
                    else
                    {
                        if (string.IsNullOrWhiteSpace(att.ArchiveEntryPath))
                        {
                            logger.LogWarning("Skipping imported binary attachment {AttachmentId} with no archive entry path.", att.Id);
                            continue;
                        }

                        if (!IsSafeArchiveEntryPath(att.ArchiveEntryPath))
                        {
                            throw new ValidationException("Invalid trip archive: unsafe attachment archive path.");
                        }

                        if (!seenArchivePaths.Add(att.ArchiveEntryPath))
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
                            continue;
                        }

                        var remainingBudget = MaxTotalAttachmentBytes - totalAttachmentBytes;
                        var perFileMax = Math.Min(maxBytes, remainingBudget);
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
                        savedStorageKeys.Add(stored.StorageKey);
                        totalAttachmentBytes += stored.SizeBytes;

                        storageKey = stored.StorageKey;
                        contentType = stored.ContentType;
                        sizeBytes = stored.SizeBytes;
                    }

                    var newAttachmentId = Guid.NewGuid();
                    attachmentMap[att.Id] = newAttachmentId;

                    trip.Attachments.Add(new Attachment
                    {
                        Id = newAttachmentId,
                        TripId = newTripId,
                        OwnerType = att.OwnerType,
                        OwnerId = mappedOwnerId.Value,
                        Kind = att.Kind,
                        Label = label,
                        FileName = fileName,
                        StorageKey = storageKey,
                        ContentType = contentType,
                        SizeBytes = sizeBytes,
                        ExternalUrl = sanitizedExternalUrl,
                        BookingCode = bookingCode,
                        CreatedAt = now
                    });
                }

                if (src.CoverAttachmentId.HasValue && attachmentMap.TryGetValue(src.CoverAttachmentId.Value, out var mappedCoverId))
                {
                    trip.CoverAttachmentId = mappedCoverId;
                }

                trip.SharedJournalEnabled = false;
                if (src.JournalChapter is not null && !string.IsNullOrWhiteSpace(src.JournalChapter.DocumentJson))
                {
                    var importedImageIds = trip.Attachments
                        .Where(a => a.Kind == AttachmentKind.Image)
                        .Select(a => a.Id)
                        .ToHashSet();

                    var remappedDocumentJson = RemapAndValidateImportedJournalDocument(
                        src.JournalChapter.DocumentJson,
                        dayMap,
                        attachmentMap,
                        importedImageIds);

                    trip.JournalChapters.Add(new JournalChapter
                    {
                        Id = Guid.NewGuid(),
                        TripId = newTripId,
                        OwnerUserId = userId,
                        SchemaVersion = JournalDocumentValidator.CurrentSchemaVersion,
                        DocumentJson = remappedDocumentJson,
                        Revision = 1,
                        UpdatedByUserId = userId,
                        CreatedAt = now,
                        UpdatedAt = now
                    });
                }

                db.Trips.Add(trip);
                await db.SaveChangesAsync(cancellationToken);
            }
            catch
            {
                foreach (var key in savedStorageKeys)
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
                throw;
            }

            return await tripService.LoadTripDetailAsync(newTripId, TripRole.Owner, cancellationToken);
        }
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
            .Select(m => new { m.TripId, m.UserId, m.Role, m.UseSharedJournal, m.AddedAt })
            .ToListAsync(cancellationToken);

        var journalChapters = await db.JournalChapters
            .AsNoTracking()
            .OrderBy(c => c.TripId)
            .ThenBy(c => c.OwnerUserId)
            .Select(c => new ExportJournalChapterData(
                c.Id,
                c.TripId,
                c.OwnerUserId,
                c.SchemaVersion,
                c.DocumentJson,
                c.Revision,
                c.UpdatedByUserId,
                c.CreatedAt,
                c.UpdatedAt))
            .ToListAsync(cancellationToken);

        var journalBooks = await db.JournalBooks
            .AsNoTracking()
            .OrderBy(b => b.UserId)
            .Select(b => new ExportJournalBookData(b.UserId, b.DocumentJson, b.Revision, b.UpdatedAt))
            .ToListAsync(cancellationToken);

        var stream = await BuildTempZipStreamAsync(async archive =>
        {
            var exportedTrips = new List<ExportTripData>(trips.Count);
            var missingFiles = new List<MissingAttachmentFile>();
            foreach (var trip in trips)
            {
                var tripChapters = trip.JournalChapters
                    .OrderBy(c => c.OwnerUserId)
                    .Select(c => new ExportJournalChapterData(
                        c.Id,
                        c.TripId,
                        c.OwnerUserId,
                        c.SchemaVersion,
                        c.DocumentJson,
                        c.Revision,
                        c.UpdatedByUserId,
                        c.CreatedAt,
                        c.UpdatedAt))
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

            var manifestEntry = archive.CreateEntry("backup.json", CompressionLevel.Optimal);
            await using var entryStream = manifestEntry.Open();
            await JsonSerializer.SerializeAsync(entryStream, manifest, JsonOptions, cancellationToken);
        });

        var stamp = DateTimeOffset.UtcNow.ToString("yyyyMMdd-HHmmss");
        return (stream, $"wegmarkerl-backup-{stamp}.zip");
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

    private static async Task<MemoryStream> ReadBoundedStreamAsync(
        Stream source,
        int maxBytes,
        string errorMessage,
        CancellationToken cancellationToken)
    {
        var ms = new MemoryStream();
        var buffer = new byte[16384];
        int totalRead = 0;
        int read;
        while ((read = await source.ReadAsync(buffer, cancellationToken)) > 0)
        {
            totalRead += read;
            if (totalRead > maxBytes)
            {
                ms.Dispose();
                throw new ValidationException(errorMessage);
            }
            ms.Write(buffer, 0, read);
        }
        ms.Position = 0;
        return ms;
    }

    private static string? SanitizeHttpUrl(string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw))
        {
            return null;
        }

        var trimmed = raw.Trim();
        if (Uri.TryCreate(trimmed, UriKind.Absolute, out var uri) &&
            (uri.Scheme.Equals(Uri.UriSchemeHttp, StringComparison.OrdinalIgnoreCase) ||
             uri.Scheme.Equals(Uri.UriSchemeHttps, StringComparison.OrdinalIgnoreCase)))
        {
            return trimmed;
        }

        return null;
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

    private static bool IsSafeArchiveEntryPath(string path)
    {
        if (string.IsNullOrWhiteSpace(path) ||
            path.StartsWith('/') ||
            path.Contains('\\') ||
            path.Contains(':') ||
            path.Any(char.IsControl))
        {
            return false;
        }

        foreach (var segment in path.Split('/'))
        {
            if (segment is ".." or ".")
            {
                return false;
            }
        }

        return true;
    }

    private static string ValidateRequiredString(string? value, string fieldName, int maxLength)
    {
        if (string.IsNullOrWhiteSpace(value))
        {
            throw new ValidationException($"Invalid trip archive: {fieldName} is required.");
        }

        var trimmed = value.Trim();
        if (trimmed.Length > maxLength)
        {
            throw new ValidationException($"Invalid trip archive: {fieldName} must be at most {maxLength} characters.");
        }

        return trimmed;
    }

    private static TripDayWeather? ImportDayWeather(ExportDayWeatherData? source, Guid dayId)
    {
        if (source is null)
        {
            return null;
        }

        if (!Enum.IsDefined(source.Condition))
        {
            throw new ValidationException("Invalid trip archive: invalid day weather condition.");
        }

        if (!double.IsFinite(source.TempMinC) || !double.IsFinite(source.TempMaxC)
            || source.TempMinC is < MinDayWeatherTempC or > MaxDayWeatherTempC
            || source.TempMaxC is < MinDayWeatherTempC or > MaxDayWeatherTempC)
        {
            throw new ValidationException(
                $"Invalid trip archive: day weather temperatures must be between {MinDayWeatherTempC} and {MaxDayWeatherTempC}.");
        }

        if (source.PrecipitationProbability is < 0 or > 100)
        {
            throw new ValidationException("Invalid trip archive: day weather precipitation must be between 0 and 100.");
        }

        if (source.WindSpeedKmh is { } wind && (!double.IsFinite(wind) || wind is < 0 or > 500))
        {
            throw new ValidationException("Invalid trip archive: day weather wind speed is out of range.");
        }

        return new TripDayWeather
        {
            TripDayId = dayId,
            Date = source.Date,
            Condition = source.Condition,
            TempMinC = source.TempMinC,
            TempMaxC = source.TempMaxC,
            PrecipitationProbability = source.PrecipitationProbability,
            WindSpeedKmh = source.WindSpeedKmh,
            LocationLabel = ValidateOptionalString(source.LocationLabel, "Day weather location", DayWeatherCaptureRules.MaxLocationLabelLength),
            CapturedAt = source.CapturedAt
        };
    }

    private static string? ValidateOptionalString(string? value, string fieldName, int maxLength)
    {
        if (string.IsNullOrWhiteSpace(value))
        {
            return null;
        }

        var trimmed = value.Trim();
        if (trimmed.Length > maxLength)
        {
            throw new ValidationException($"Invalid trip archive: {fieldName} must be at most {maxLength} characters.");
        }

        return trimmed;
    }

    private string RemapAndValidateImportedJournalDocument(
        string rawDocumentJson,
        IReadOnlyDictionary<Guid, Guid> dayMap,
        IReadOnlyDictionary<Guid, Guid> attachmentMap,
        IReadOnlySet<Guid> importedImageIds)
    {
        if (System.Text.Encoding.UTF8.GetByteCount(rawDocumentJson) > JournalDocumentValidator.MaxDocumentUtf8Bytes)
        {
            throw new ValidationException("Invalid trip archive: journal chapter document exceeds maximum size.");
        }

        JournalDocument? doc;
        try
        {
            doc = JsonSerializer.Deserialize<JournalDocument>(rawDocumentJson, JournalDocumentJson.SerializerOptions);
        }
        catch (JsonException)
        {
            throw new ValidationException("Invalid trip archive: malformed journal chapter document.");
        }

        if (doc is null || doc.Pages is null || doc.GeneratedDayKeys is null)
        {
            throw new ValidationException("Invalid trip archive: incomplete journal chapter document.");
        }

        doc = JournalDocumentUpgrade.ToCurrent(doc);

        List<string> RemapDayKeys(IEnumerable<string>? keys)
        {
            var remapped = new List<string>();
            var seen = new HashSet<string>(StringComparer.Ordinal);
            foreach (var key in keys ?? [])
            {
                if (string.IsNullOrWhiteSpace(key))
                {
                    continue;
                }

                string? mappedKey;
                if (Guid.TryParse(key, out var oldDayId))
                {
                    mappedKey = dayMap.TryGetValue(oldDayId, out var newDayId) ? newDayId.ToString() : null;
                }
                else
                {
                    mappedKey = key;
                }

                if (mappedKey is not null && seen.Add(mappedKey))
                {
                    remapped.Add(mappedKey);
                }
            }

            return remapped;
        }

        doc.GeneratedDayKeys = RemapDayKeys(doc.GeneratedDayKeys);
        doc.RemovedDayKeys = RemapDayKeys(doc.RemovedDayKeys);
        doc.RetiredStamps = null;

        foreach (var page in doc.Pages)
        {
            if (page is null)
            {
                continue;
            }

            if (page.DayId is not null && Guid.TryParse(page.DayId, out var oldPageDayId))
            {
                page.DayId = dayMap.TryGetValue(oldPageDayId, out var newPageDayId)
                    ? newPageDayId.ToString()
                    : null;
                if (page.DayId is null && page.Kind == JournalPageKinds.Day)
                {
                    page.Kind = JournalPageKinds.Custom;
                }
            }

            if (page.Elements is null)
            {
                continue;
            }

            var remappedElements = new List<JournalElementDoc>(page.Elements.Count);
            foreach (var element in page.Elements)
            {
                if (element is null)
                {
                    continue;
                }

                if (string.Equals(element.Type, "photo", StringComparison.Ordinal))
                {
                    if (Guid.TryParse(element.AttachmentId, out var oldAttId) &&
                        attachmentMap.TryGetValue(oldAttId, out var newAttId) &&
                        importedImageIds.Contains(newAttId))
                    {
                        element.AttachmentId = newAttId.ToString();
                        remappedElements.Add(element);
                    }
                    else
                    {
                        logger.LogWarning(
                            "Skipping imported journal photo element {ElementId}: referenced image attachment was not imported.",
                            element.Id);
                    }
                    continue;
                }

                if (string.Equals(element.Type, "photo-strip", StringComparison.Ordinal))
                {
                    element.AttachmentIds = element.AttachmentIds?
                        .Select(raw => Guid.TryParse(raw, out var oldId) &&
                            attachmentMap.TryGetValue(oldId, out var newId) &&
                            importedImageIds.Contains(newId)
                                ? newId.ToString()
                                : null)
                        .OfType<string>()
                        .ToList();
                    remappedElements.Add(element);
                    continue;
                }

                element.Fits = JournalPhotoFits.Remap(
                    element.Fits,
                    id => attachmentMap.TryGetValue(id, out var newId) && importedImageIds.Contains(newId) ? newId : null);

                if (element.Type is "stops" or "gallery")
                {
                    if (element.DayId is not null && Guid.TryParse(element.DayId, out var oldElemDayId))
                    {
                        if (dayMap.TryGetValue(oldElemDayId, out var newElemDayId))
                        {
                            element.DayId = newElemDayId.ToString();
                        }
                        else
                        {
                            element.DayId = null;
                            if (string.Equals(element.Scope, "day", StringComparison.Ordinal) && element.DayNumber is null)
                            {
                                logger.LogWarning(
                                    "Skipping imported journal element {ElementId}: referenced day was not imported.",
                                    element.Id);
                                continue;
                            }
                        }
                    }
                }

                remappedElements.Add(element);
            }

            page.Elements = remappedElements;
        }

        var remappedJson = JournalDocumentJson.Serialize(doc);
        var validation = JournalDocumentValidator.Validate(
            remappedJson,
            importedImageIds,
            new HashSet<string>(StringComparer.Ordinal),
            JournalStampRules.ExistingStamps(doc));
        if (!validation.IsValid)
        {
            throw new ValidationException($"Invalid trip archive: {validation.Error}");
        }

        return remappedJson;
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

        IReadOnlyList<ExportMemberData>? members = includeMembers
            ? trip.Members
                .OrderByDescending(m => m.Role)
                .ThenBy(m => m.AddedAt)
                .Select(m => new ExportMemberData(m.UserId, m.Role, m.AddedAt, m.UseSharedJournal))
                .ToList()
            : null;

        return new ExportTripData(
            trip.Id,
            trip.Title,
            trip.Description,
            trip.StartDate,
            trip.EndDate,
            trip.GeneralNotes,
            trip.Categories.Select(c => new ExportCategoryData(c.Id, c.Name, c.Icon, c.ColorHex, c.SortOrder)).ToList(),
            trip.Days.OrderBy(d => d.SortOrder).Select(d => new ExportDayData(
                d.Id,
                d.Kind,
                d.Date,
                d.Title,
                d.SortOrder,
                d.Notes,
                d.Stops.OrderBy(s => s.SortOrder).Select(s => new ExportStopData(
                    s.Id, s.CategoryId, s.SortOrder, s.Title, s.StartTime, s.EndTime,
                    s.Latitude, s.Longitude, s.Address, s.WebsiteUrl, s.BookingRef,
                    s.MetadataJson, s.Notes, s.IsPrivateNotes, s.IsTimeFixed)).ToList(),
                d.Legs.Select(l => new ExportLegData(
                    l.Id, l.FromStopId, l.ToStopId, l.Mode, l.IsManualOverride,
                    l.DurationMinutes, l.DistanceMeters, l.RouteGeoJson, l.Carrier,
                    l.LineOrFlightNumber, l.DepartureTime, l.ArrivalTime, l.BookingRef, l.Notes)).ToList(),
                d.Weather is null
                    ? null
                    : new ExportDayWeatherData(
                        d.Weather.Date, d.Weather.Condition, d.Weather.TempMinC, d.Weather.TempMaxC,
                        d.Weather.PrecipitationProbability, d.Weather.WindSpeedKmh, d.Weather.LocationLabel,
                        d.Weather.CapturedAt))).ToList(),
            attachmentExports,
            trip.CoverAttachmentId,
            members,
            trip.SharedJournalEnabled,
            singleTripChapter,
            allChapters);
    }
}
