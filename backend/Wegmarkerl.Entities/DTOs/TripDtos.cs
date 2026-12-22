using System.Text.Json.Serialization;
using Wegmarkerl.Entities.Enums;
using Wegmarkerl.Entities.Helpers;

namespace Wegmarkerl.Entities.DTOs;

public sealed record TripSummaryDto(
    Guid Id,
    string Title,
    string? Description,
    DateOnly? StartDate,
    DateOnly? EndDate,
    Guid? CoverAttachmentId,
    TripRole Role,
    int DayCount,
    int StopCount,
    DateTimeOffset UpdatedAt);

public sealed record TripDetailDto(
    Guid Id,
    string Title,
    string? Description,
    DateOnly? StartDate,
    DateOnly? EndDate,
    Guid? CoverAttachmentId,
    string? GeneralNotes,
    TripRole Role,
    int RowVersion,
    IReadOnlyList<CategoryDto> Categories,
    IReadOnlyList<TripDayDto> Days,
    IReadOnlyList<AttachmentDto> Attachments,
    IReadOnlyList<MemberDto> Members);

public sealed record CreateTripRequest(
    string Title,
    string? Description,
    DateOnly? StartDate,
    DateOnly? EndDate,
    bool CreateDefaultJourneys = false);

public sealed record UpdateTripRequest(
    string? Title = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingDefault)] Optional<string?> Description = default,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingDefault)] Optional<DateOnly?> StartDate = default,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingDefault)] Optional<DateOnly?> EndDate = default,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingDefault)] Optional<string?> GeneralNotes = default,
    bool ShiftDays = false,
    Guid? CoverAttachmentId = null,
    bool ClearCoverAttachment = false);

public sealed record TripDayDto(
    Guid Id,
    TripDayKind Kind,
    DateOnly? Date,
    string Title,
    int SortOrder,
    string? Notes,
    IReadOnlyList<TripStopDto> Stops,
    IReadOnlyList<TravelLegDto> Legs);

public sealed record CreateDayRequest(
    TripDayKind Kind,
    DateOnly? Date,
    string Title,
    int? InsertAtIndex);

public sealed record UpdateDayRequest(
    TripDayKind? Kind = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingDefault)] Optional<DateOnly?> Date = default,
    string? Title = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingDefault)] Optional<string?> Notes = default,
    int? SortOrder = null);

public sealed record CategoryDto(
    Guid Id,
    Guid? TripId,
    string? TranslationKey,
    string Name,
    string Icon,
    string ColorHex,
    int SortOrder);

public sealed record CreateCategoryRequest(
    string Name,
    string Icon,
    string ColorHex);

public sealed record TripStopDto(
    Guid Id,
    Guid TripDayId,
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
    int RowVersion,
    IReadOnlyList<AttachmentDto> Attachments,
    bool IsTimeFixed = false);

public sealed record CreateStopRequest(
    string Title,
    Guid? CategoryId,
    int? InsertAtIndex,
    TimeOnly? StartTime,
    TimeOnly? EndTime,
    double? Latitude,
    double? Longitude,
    string? Address,
    string? WebsiteUrl,
    string? BookingRef,
    string? MetadataJson,
    string? Notes,
    bool IsPrivateNotes = false,
    bool IsTimeFixed = false);

public sealed record UpdateStopRequest(
    string? Title = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingDefault)] Optional<Guid?> CategoryId = default,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingDefault)] Optional<TimeOnly?> StartTime = default,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingDefault)] Optional<TimeOnly?> EndTime = default,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingDefault)] Optional<double?> Latitude = default,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingDefault)] Optional<double?> Longitude = default,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingDefault)] Optional<string?> Address = default,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingDefault)] Optional<string?> WebsiteUrl = default,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingDefault)] Optional<string?> BookingRef = default,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingDefault)] Optional<string?> MetadataJson = default,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingDefault)] Optional<string?> Notes = default,
    bool? IsPrivateNotes = null,
    int? RippleDeltaMinutes = null,
    bool? IsTimeFixed = null);

public sealed record ReorderStopRequest(
    Guid StopId,
    Guid TargetDayId,
    int TargetIndex);

public sealed record StopMutationResponse(
    TripStopDto Stop,
    IReadOnlyList<TripStopDto>? UpdatedStops,
    IReadOnlyList<TravelLegDto> RecalculatedLegs);

public sealed record ReorderStopResponse(
    IReadOnlyList<TripDayDto> AffectedDays);

public sealed record DeleteStopResponse(
    TripDayDto AffectedDay);

public sealed record BatchUpdateDayTimesRequest(
    IReadOnlyList<Guid> ExpectedStopIds,
    AnchorStopTimeUpdate? Anchor,
    IReadOnlyList<StopTimeUpdateItem> Updates);

public sealed record AnchorStopTimeUpdate(
    Guid StopId,
    int ExpectedRowVersion,
    TimeOnly? StartTime,
    TimeOnly? EndTime,
    bool IsTimeFixed);

public sealed record StopTimeUpdateItem(
    Guid StopId,
    int ExpectedRowVersion,
    TimeOnly? StartTime,
    TimeOnly? EndTime);

public sealed record TravelLegDto(
    Guid Id,
    Guid TripDayId,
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
    string? Notes,
    RouteCalculationStatus RoutingStatus = RouteCalculationStatus.None);

public sealed record UpdateLegRequest(
    TravelMode Mode,
    bool IsManualOverride,
    int? DurationMinutes,
    int? DistanceMeters,
    string? Carrier,
    string? LineOrFlightNumber,
    TimeOnly? DepartureTime,
    TimeOnly? ArrivalTime,
    string? BookingRef,
    string? Notes,
    bool ForceRecalculate = false);

public sealed record AttachmentDto(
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
    DateTimeOffset CreatedAt);

public sealed record MemberDto(
    Guid UserId,
    string Email,
    string DisplayName,
    TripRole Role);

public sealed record AddMemberRequest(
    string Email,
    TripRole Role);

/// <summary>
/// Pending email invitation as seen by the trip Owner. The shape is identical whether or not
/// an account exists for the email, so the endpoint does not reveal account existence.
/// </summary>
public sealed record TripEmailInvitationDto(
    Guid Id,
    string Email,
    TripRole Role,
    DateTimeOffset CreatedAt);

/// <summary>Pending invitation as seen by the invited user.</summary>
public sealed record MyTripInvitationDto(
    Guid Id,
    Guid TripId,
    string TripTitle,
    string InvitedByDisplayName,
    TripRole Role,
    DateTimeOffset CreatedAt);

public sealed record UpdateMemberRequest(
    TripRole Role);

public sealed record CreateInviteRequest(
    TripRole Role,
    int? ExpiresInHours);

public sealed record InviteResponseDto(
    string Token,
    string InviteUrl,
    TripRole Role,
    DateTimeOffset ExpiresAt,
    Guid? Id = null,
    DateTimeOffset? CreatedAt = null);

public sealed record InvitePreviewDto(
    Guid TripId,
    string TripTitle,
    TripRole Role,
    DateTimeOffset ExpiresAt);

public sealed record AcceptInviteResponseDto(
    Guid TripId);

public sealed record ShareLinkDto(
    Guid Id,
    Guid TripId,
    string Token,
    string Label,
    ShareScopeType ScopeType,
    IReadOnlyList<Guid> ScopedDayIds,
    IReadOnlyList<Guid> ScopedStopIds,
    bool IncludePrivateNotes,
    bool IncludeTickets,
    DateTimeOffset? ExpiresAt,
    DateTimeOffset? RevokedAt,
    DateTimeOffset CreatedAt,
    string ShareUrl = "",
    bool IncludeJournal = false,
    Guid? JournalChapterId = null,
    Guid? CreatedByUserId = null,
    string? CreatedByDisplayName = null);

public sealed record CreateShareLinkRequest(
    string Label,
    ShareScopeType ScopeType,
    IReadOnlyList<Guid>? ScopedDayIds = null,
    IReadOnlyList<Guid>? ScopedStopIds = null,
    bool IncludePrivateNotes = false,
    bool IncludeTickets = false,
    DateTimeOffset? ExpiresAt = null,
    bool IncludeJournal = false);

public sealed record CreateJournalShareRequest(
    string? Label = null,
    DateTimeOffset? ExpiresAt = null);

public sealed record SharedJournalDto(
    Guid TripId,
    string Title,
    DateOnly? StartDate,
    DateOnly? EndDate,
    bool IsActive,
    int? CurrentDayNumber,
    IReadOnlyList<JournalDayDto> Days,
    IReadOnlyList<JournalCountryDto> Countries,
    IReadOnlyList<JournalStopDto> Stops,
    IReadOnlyList<JournalImageDto> Images,
    int SchemaVersion,
    string DocumentJson,
    SharedJournalCoverDto? Cover,
    DateOnly Today,
    DateOnly? BeginsOn,
    IReadOnlyList<SharedJournalMarkerDto> Markers);

/// <summary>A book marker of the shared chapter; <c>PageId</c> is null for a chapter tab that is not tied to a page.</summary>
public sealed record SharedJournalMarkerDto(
    string Id,
    string Kind,
    string? PageId,
    string? Edge,
    double? Offset,
    string? Colour,
    string? Text,
    double? X,
    double? Y,
    double? W,
    double? Rotation,
    string? Tint,
    string? Design,
    bool? Header,
    string? Title);

/// <summary>Title and name line are null when the owner never wrote them; the client shows its localized default.</summary>
public sealed record SharedJournalCoverDto(
    string? Title,
    string? NameLine,
    string Linen,
    string Foil,
    string Emblem,
    string Front,
    Guid? PhotoAttachmentId,
    SharedPhotoFitDto? PhotoFit = null);

/// <summary>The share of the hidden part of a photo that lies left of (X) and above (Y) its frame, and the zoom.</summary>
public sealed record SharedPhotoFitDto(double X, double Y, double Zoom);

public sealed record SharedTripDto(
    Guid TripId,
    string Title,
    string? Description,
    DateOnly? StartDate,
    DateOnly? EndDate,
    Guid? CoverAttachmentId,
    string? GeneralNotes,
    ShareScopeType ScopeType,
    bool IncludePrivateNotes,
    bool IncludeTickets,
    IReadOnlyList<CategoryDto> Categories,
    IReadOnlyList<TripDayDto> Days,
    IReadOnlyList<AttachmentDto> Attachments,
    string Label = "",
    SharedJournalDto? Journal = null);

public sealed record WeatherSlotDto(
    int Hour,
    double TemperatureC,
    double? FeelsLikeC,
    WeatherCondition Condition,
    int? PrecipitationProbability,
    double? WindSpeedKmh);

public sealed record DayWeatherSummaryDto(
    WeatherCondition Condition,
    double TempMinC,
    double TempMaxC,
    int? PrecipitationProbability,
    double? WindSpeedKmh,
    string? LocationLabel,
    IReadOnlyList<WeatherSlotDto> Slots);

public sealed record StopWeatherDto(
    bool IsHourly,
    int? MatchedHour,
    double TemperatureC,
    double TempMinC,
    double TempMaxC,
    double? FeelsLikeC,
    WeatherCondition Condition,
    int? PrecipitationProbability,
    double? WindSpeedKmh);

public sealed record DayWeatherDto(
    bool Available,
    string Provider,
    DateOnly? Date,
    DateTimeOffset FetchedAt,
    DayWeatherSummaryDto? DaySummary,
    IReadOnlyDictionary<Guid, StopWeatherDto> Stops);
