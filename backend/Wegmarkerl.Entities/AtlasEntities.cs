namespace Wegmarkerl.Entities;

public sealed class CountryScratch
{
    public Guid UserId { get; set; }
    public string CountryCode { get; set; } = string.Empty;
    public string? Strokes { get; set; }
    public DateTimeOffset? ScratchedAt { get; set; }
    public DateTimeOffset UpdatedAt { get; set; }

    public User? User { get; set; }
}

public sealed class JournalNote
{
    public Guid TripId { get; set; }
    public Guid UserId { get; set; }
    public string Text { get; set; } = string.Empty;
    public DateTimeOffset UpdatedAt { get; set; }
}
