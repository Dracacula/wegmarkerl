using Wegmarkerl.Entities.Enums;

namespace Wegmarkerl.Entities;

public sealed class Trip
{
    public Guid Id { get; set; }
    public string Title { get; set; } = string.Empty;
    public string? Description { get; set; }
    public DateOnly? StartDate { get; set; }
    public DateOnly? EndDate { get; set; }
    public Guid? CoverAttachmentId { get; set; }
    public string? GeneralNotes { get; set; }
    public Guid CreatedByUserId { get; set; }
    public bool SharedJournalEnabled { get; set; }
    public int RowVersion { get; set; } = 1;
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset UpdatedAt { get; set; }

    public ICollection<TripMember> Members { get; set; } = new List<TripMember>();
    public ICollection<TripDay> Days { get; set; } = new List<TripDay>();
    public ICollection<Category> Categories { get; set; } = new List<Category>();
    public ICollection<Attachment> Attachments { get; set; } = new List<Attachment>();
    public ICollection<ShareLink> ShareLinks { get; set; } = new List<ShareLink>();
    public ICollection<TripInvite> Invites { get; set; } = new List<TripInvite>();
    public ICollection<TripEmailInvitation> EmailInvitations { get; set; } = new List<TripEmailInvitation>();
    public ICollection<JournalChapter> JournalChapters { get; set; } = new List<JournalChapter>();
}

public sealed class TripMember
{
    public Guid TripId { get; set; }
    public Guid UserId { get; set; }
    public TripRole Role { get; set; } = TripRole.Viewer;
    public JournalMemberState JournalState { get; set; }
    public DateTimeOffset? JournalStateChangedAt { get; set; }
    public DateTimeOffset AddedAt { get; set; }

    public Trip? Trip { get; set; }
    public User? User { get; set; }
}

public sealed class TripInvite
{
    public Guid Id { get; set; }
    public Guid TripId { get; set; }
    public string Token { get; set; } = string.Empty;
    public TripRole Role { get; set; } = TripRole.Editor;
    public DateTimeOffset ExpiresAt { get; set; }
    public DateTimeOffset? UsedAt { get; set; }
    public Guid CreatedByUserId { get; set; }
    public DateTimeOffset CreatedAt { get; set; }

    public Trip? Trip { get; set; }
}

/// <summary>
/// Pending invitation of a person (by normalized email) to a trip. Grants no access until
/// the account holding that email accepts it.
/// </summary>
public sealed class TripEmailInvitation
{
    public Guid Id { get; set; }
    public Guid TripId { get; set; }
    public string Email { get; set; } = string.Empty;
    public TripRole Role { get; set; } = TripRole.Viewer;
    public Guid InvitedByUserId { get; set; }
    public DateTimeOffset CreatedAt { get; set; }

    public Trip? Trip { get; set; }
}

public sealed class TripDay
{
    public Guid Id { get; set; }
    public Guid TripId { get; set; }
    public TripDayKind Kind { get; set; } = TripDayKind.Day;
    public DateOnly? Date { get; set; }
    public string Title { get; set; } = string.Empty;
    public int SortOrder { get; set; }
    public string? Notes { get; set; }

    public Trip? Trip { get; set; }
    public ICollection<TripStop> Stops { get; set; } = new List<TripStop>();
    public ICollection<TravelLeg> Legs { get; set; } = new List<TravelLeg>();
    public TripDayWeather? Weather { get; set; }
}

public sealed class Category
{
    public Guid Id { get; set; }
    public Guid? TripId { get; set; }
    public string? TranslationKey { get; set; }
    public string Name { get; set; } = string.Empty;
    public string Icon { get; set; } = "map-pin";
    public string ColorHex { get; set; } = "#1B5E4B";
    public int SortOrder { get; set; }

    public Trip? Trip { get; set; }
}

public sealed class TripStop
{
    public Guid Id { get; set; }
    public Guid TripDayId { get; set; }
    public Guid? CategoryId { get; set; }
    public int SortOrder { get; set; }
    public string Title { get; set; } = string.Empty;
    public TimeOnly? StartTime { get; set; }
    public TimeOnly? EndTime { get; set; }
    public bool IsTimeFixed { get; set; }
    public double? Latitude { get; set; }
    public double? Longitude { get; set; }
    public string? CountryCode { get; set; }
    public string? Address { get; set; }
    public string? WebsiteUrl { get; set; }
    public string? BookingRef { get; set; }
    public string? MetadataJson { get; set; }
    public string? Notes { get; set; }
    public bool IsPrivateNotes { get; set; }
    public int RowVersion { get; set; } = 1;

    public TripDay? TripDay { get; set; }
    public Category? Category { get; set; }
}

public sealed class TravelLeg
{
    public Guid Id { get; set; }
    public Guid TripDayId { get; set; }
    public Guid FromStopId { get; set; }
    public Guid ToStopId { get; set; }
    public TravelMode Mode { get; set; } = TravelMode.Walk;
    public bool IsManualOverride { get; set; }
    public int? DurationMinutes { get; set; }
    public int? DistanceMeters { get; set; }
    public string? RouteGeoJson { get; set; }
    public DateTimeOffset? RouteComputedAt { get; set; }
    public RouteCalculationStatus RoutingStatus { get; set; } = RouteCalculationStatus.None;
    public int RouteVersion { get; set; } = 1;
    public string? Carrier { get; set; }
    public string? LineOrFlightNumber { get; set; }
    public TimeOnly? DepartureTime { get; set; }
    public TimeOnly? ArrivalTime { get; set; }
    public string? BookingRef { get; set; }
    public string? Notes { get; set; }

    public TripDay? TripDay { get; set; }
}

public sealed class Attachment
{
    public Guid Id { get; set; }
    public Guid TripId { get; set; }
    public AttachmentOwnerType OwnerType { get; set; }
    public Guid OwnerId { get; set; }
    public AttachmentKind Kind { get; set; }
    public string Label { get; set; } = string.Empty;
    public string? FileName { get; set; }
    public string? StorageKey { get; set; }
    public string? ContentType { get; set; }
    public long SizeBytes { get; set; }
    public string? ExternalUrl { get; set; }
    public string? BookingCode { get; set; }
    public DateTimeOffset CreatedAt { get; set; }

    public Trip? Trip { get; set; }
}

public sealed class ShareLink
{
    public Guid Id { get; set; }
    public Guid TripId { get; set; }
    public string Token { get; set; } = string.Empty;
    public string Label { get; set; } = string.Empty;
    public ShareScopeType ScopeType { get; set; } = ShareScopeType.FullTrip;
    public List<Guid> ScopedDayIds { get; set; } = new();
    public List<Guid> ScopedStopIds { get; set; } = new();
    public bool IncludePrivateNotes { get; set; }
    public bool IncludeTickets { get; set; }
    public bool IncludeJournal { get; set; }
    public Guid? JournalChapterId { get; set; }
    public DateTimeOffset? ExpiresAt { get; set; }
    public DateTimeOffset? RevokedAt { get; set; }
    public Guid CreatedByUserId { get; set; }
    public DateTimeOffset CreatedAt { get; set; }

    public Trip? Trip { get; set; }
    public JournalChapter? JournalChapter { get; set; }
}
