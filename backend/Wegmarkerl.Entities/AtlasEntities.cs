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

public sealed class JournalChapter
{
    public Guid Id { get; set; }
    public Guid TripId { get; set; }
    public Guid? OwnerUserId { get; set; }
    public int SchemaVersion { get; set; } = 1;
    public string DocumentJson { get; set; } = "{}";
    public int Revision { get; set; } = 1;
    public Guid? UpdatedByUserId { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset UpdatedAt { get; set; }

    public Trip? Trip { get; set; }
    public User? OwnerUser { get; set; }
}

public sealed class JournalBookCover
{
    public Guid UserId { get; set; }
    public string CoverColor { get; set; } = "forest";
    public string Emblem { get; set; } = "compass";
    public string Title { get; set; } = string.Empty;
    public string Subtitle { get; set; } = string.Empty;
    public Guid? CoverPhotoAttachmentId { get; set; }
    public bool GoldFoil { get; set; } = true;
    public bool Embossed { get; set; }
    public DateTimeOffset UpdatedAt { get; set; }

    public User? User { get; set; }
    public Attachment? CoverPhotoAttachment { get; set; }
}
