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
    JournalSharingDto? Sharing = null,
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
    bool SharedJournalEnabled,
    bool SharePrivateNote = false);

public enum JournalMembershipAnswer
{
    Accept,
    Decline,
    LeaveWithCopy,
    LeaveWithoutCopy,
    Return
}

public enum JournalPersonAction
{
    Invite,
    Withdraw,
    Remove
}

public sealed record AnswerJournalMembershipRequest(JournalMembershipAnswer? Answer);

public sealed record UpdateJournalPersonRequest(JournalPersonAction? Action);

public sealed record JournalWaitingCopyDto(
    Guid ChapterId,
    JournalCopyReason Reason,
    string? CausedByDisplayName,
    DateTimeOffset CreatedAt);

public sealed record JournalSharingDto(
    bool Enabled,
    JournalMemberState State,
    DateTimeOffset? StateChangedAt,
    bool InSharedChapter,
    IReadOnlyList<string> SharedWith,
    JournalWaitingCopyDto? WaitingCopy,
    int ArchivedChapterCount,
    string? OldPrivateNote);

public sealed record JournalChapterStateDto(
    Guid TripId,
    JournalSharingDto Sharing,
    JournalChapterDto? ActiveChapter);

public sealed record JournalPersonDto(
    Guid UserId,
    string DisplayName,
    TripRole Role,
    JournalMemberState State,
    bool InSharedChapter);

public sealed record JournalPeopleDto(
    bool SharingEnabled,
    IReadOnlyList<JournalPersonDto> People);

public sealed record JournalMembershipConflictDto(
    string Message,
    JournalChapterStateDto State);

public sealed record JournalPeopleConflictDto(
    string Message,
    JournalPeopleDto People);

public sealed record JournalArchivedChapterDto(
    Guid ChapterId,
    Guid TripId,
    string TripTitle,
    DateTimeOffset ArchivedAt,
    DateTimeOffset CreatedAt,
    bool IsUntakenCopy,
    int PageCount,
    int ShareLinkCount);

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
