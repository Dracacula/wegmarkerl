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

public sealed record JournalStopDto(
    string Title,
    string? CountryCode,
    double? Latitude,
    double? Longitude);

public sealed record JournalImageDto(
    Guid Id,
    string Label);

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
    bool CanUploadPhotos);

public sealed record JournalResponseDto(
    IReadOnlyList<JournalTripDto> Trips,
    int ScratchedCount,
    int UnderFoilCount);

public sealed record SaveJournalNoteRequest(string? Text);
