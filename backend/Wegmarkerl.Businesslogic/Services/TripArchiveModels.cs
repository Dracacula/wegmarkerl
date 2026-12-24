using System.Linq.Expressions;
using System.Text.Json;
using System.Text.Json.Serialization;
using Wegmarkerl.Entities;
using Wegmarkerl.Entities.Enums;

namespace Wegmarkerl.Businesslogic.Services;

internal static class TripArchiveFormat
{
    public const int MaxZipEntries = 500;
    public const int MaxTripJsonBytes = 5 * 1024 * 1024;
    public const int MaxImportedAttachments = 200;
    public const long MaxTotalAttachmentBytes = 100L * 1024L * 1024L;
    public const long MaxTotalUncompressedBytes = MaxTripJsonBytes + MaxTotalAttachmentBytes;
    public const int MaxImportedCategories = 100;
    public const int MaxImportedDays = 365;
    public const int MaxImportedStops = 5000;

    public static readonly JsonSerializerOptions JsonOptions = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        WriteIndented = true,
        Converters = { new JsonStringEnumConverter() }
    };
}

internal sealed record ExportBundle(
    int FormatVersion,
    DateTimeOffset ExportedAt,
    ExportTripData Trip,
    IReadOnlyList<MissingAttachmentFile>? MissingFiles = null);

internal sealed record MissingAttachmentFile(
    Guid TripId,
    Guid AttachmentId,
    string? FileName,
    string StorageKey);

internal sealed record ExportMemberData(
    Guid UserId,
    TripRole Role,
    DateTimeOffset AddedAt,
    JournalMemberState JournalState = JournalMemberState.None);

internal sealed record ExportTripJournalChapterData(
    int SchemaVersion,
    string DocumentJson);

internal sealed record ExportJournalChapterData(
    Guid Id,
    Guid TripId,
    Guid? OwnerUserId,
    JournalChapterState State,
    DateTimeOffset? ArchivedAt,
    JournalCopyReason? CopyReason,
    Guid? CopyCausedByUserId,
    int SchemaVersion,
    string DocumentJson,
    int Revision,
    Guid? UpdatedByUserId,
    DateTimeOffset CreatedAt,
    DateTimeOffset UpdatedAt)
{
    public static readonly Expression<Func<JournalChapter, ExportJournalChapterData>> Projection = c => new(
        c.Id,
        c.TripId,
        c.OwnerUserId,
        c.State,
        c.ArchivedAt,
        c.CopyReason,
        c.CopyCausedByUserId,
        c.SchemaVersion,
        c.DocumentJson,
        c.Revision,
        c.UpdatedByUserId,
        c.CreatedAt,
        c.UpdatedAt);

    public static readonly Func<JournalChapter, ExportJournalChapterData> From = Projection.Compile();
}

internal sealed record ExportJournalBookData(
    Guid UserId,
    string DocumentJson,
    int Revision,
    DateTimeOffset UpdatedAt);

internal sealed record ExportTripData(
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

internal sealed record ExportCategoryData(
    Guid Id,
    string Name,
    string Icon,
    string ColorHex,
    int SortOrder);

internal sealed record ExportDayData(
    Guid Id,
    TripDayKind Kind,
    DateOnly? Date,
    string Title,
    int SortOrder,
    string? Notes,
    IReadOnlyList<ExportStopData> Stops,
    IReadOnlyList<ExportLegData> Legs,
    ExportDayWeatherData? Weather = null);

internal sealed record ExportDayWeatherData(
    DateOnly Date,
    WeatherCondition Condition,
    double TempMinC,
    double TempMaxC,
    int? PrecipitationProbability,
    double? WindSpeedKmh,
    string? LocationLabel,
    DateTimeOffset CapturedAt);

internal sealed record ExportStopData(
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

internal sealed record ExportLegData(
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

internal sealed record ExportAttachmentData(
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
