using Wegmarkerl.Entities.Enums;

namespace Wegmarkerl.Entities.DTOs;

public sealed record AtlasFirstVisitDto(
    Guid TripId,
    string TripTitle,
    DateOnly? StartDate,
    DateOnly? EndDate);

public sealed record AtlasCountryDto(
    string Code,
    AtlasCountryState State,
    AtlasFirstVisitDto? FirstVisit,
    DateOnly? AvailableOn,
    string? Strokes);

public sealed record AtlasRouteStopDto(
    double Latitude,
    double Longitude,
    string CountryCode);

public sealed record AtlasTripRouteDto(
    Guid TripId,
    IReadOnlyList<AtlasRouteStopDto> Stops);

public sealed record AtlasResponseDto(
    IReadOnlyList<AtlasCountryDto> Countries,
    int ScratchedCount,
    int UnderFoilCount,
    int PlannedCount,
    IReadOnlyList<AtlasTripRouteDto> Routes);

public sealed record SaveScratchRequest(string Strokes);

public sealed record JournalCountryDto(
    string Code,
    AtlasCountryState State,
    bool IsFirstVisit);

/// <summary>A past day's stored weather as a journal weather element shows it: element condition id, °C.</summary>
public sealed record JournalDayWeatherDto(
    string Condition,
    double TempMinC,
    double TempMaxC,
    string? LocationLabel,
    DateOnly Date);

/// <param name="Weather">Member path only: null for upcoming days, for days without a stored snapshot and on every share payload.</param>
/// <param name="HasTicket">Member path only: the day holds a ticket attachment. Always false on share payloads.</param>
public sealed record JournalDayDto(
    Guid DayId,
    int? DayNumber,
    TripDayKind Kind,
    DateOnly? Date,
    string Title,
    bool IsUpcoming,
    JournalDayWeatherDto? Weather = null,
    bool HasTicket = false);

public sealed record JournalStopDto(
    Guid StopId,
    Guid DayId,
    int? DayNumber,
    string Title,
    string? CategoryName,
    string? CountryCode,
    double? Latitude,
    double? Longitude,
    TimeOnly? StartTime,
    TimeOnly? EndTime);

public sealed record JournalImageDto(
    Guid Id,
    string Label,
    AttachmentOwnerType OwnerType,
    Guid OwnerId,
    Guid? DayId,
    DateTimeOffset CreatedAt);

public sealed record JournalChapterDto(
    Guid Id,
    Guid TripId,
    bool IsShared,
    Guid? OwnerUserId,
    int SchemaVersion,
    string DocumentJson,
    int Revision,
    bool CanEdit,
    Guid? UpdatedByUserId,
    string? UpdatedByDisplayName,
    DateTimeOffset CreatedAt,
    DateTimeOffset UpdatedAt);

public sealed record JournalTripDto(
    Guid TripId,
    string Title,
    DateOnly? StartDate,
    DateOnly? EndDate,
    IReadOnlyList<JournalCountryDto> Countries,
    IReadOnlyList<JournalStopDto> Stops,
    string Note,
    IReadOnlyList<Guid> ImageAttachmentIds,
    IReadOnlyList<JournalImageDto> Images,
    bool CanUploadPhotos,
    bool IsActive = false,
    int? CurrentDayNumber = null,
    IReadOnlyList<JournalDayDto>? Days = null,
    TripRole Role = TripRole.Viewer,
    bool SharedJournalEnabled = false,
    bool? UseSharedJournal = null,
    string? OwnerDisplayName = null,
    JournalChapterDto? ActiveChapter = null,
    bool IsUpcoming = false);

public sealed record JournalResponseDto(
    IReadOnlyList<JournalTripDto> Trips,
    int ScratchedCount,
    int UnderFoilCount,
    DateOnly Today);

public sealed record SaveJournalNoteRequest(string? Text);

public sealed record SaveJournalChapterRequest(
    Guid ChapterId,
    int ExpectedRevision,
    string DocumentJson);

public sealed record UpdateJournalSettingsRequest(
    bool SharedJournalEnabled);

public sealed record UpdateJournalMembershipRequest(
    bool UseSharedJournal);

public sealed record JournalChapterStateDto(
    Guid TripId,
    bool SharedJournalEnabled,
    bool? UseSharedJournal,
    JournalChapterDto ActiveChapter);

public sealed record JournalConflictResponseDto(
    string Message,
    JournalChapterDto LatestChapter);

public sealed record JournalBookDto(
    string DocumentJson,
    int Revision,
    DateTimeOffset? UpdatedAt);

public sealed record SaveJournalBookRequest(
    int ExpectedRevision,
    string DocumentJson);

public sealed record JournalBookConflictResponseDto(
    string Message,
    JournalBookDto Latest);
