using Wegmarkerl.Entities.Enums;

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
    public JournalChapterState State { get; set; }
    public DateTimeOffset? ArchivedAt { get; set; }
    public JournalCopyReason? CopyReason { get; set; }
    public Guid? CopyCausedByUserId { get; set; }
    public int SchemaVersion { get; set; } = 1;
    public string DocumentJson { get; set; } = "{}";
    public int Revision { get; set; } = 1;
    public Guid? UpdatedByUserId { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset UpdatedAt { get; set; }

    public Trip? Trip { get; set; }
    public User? OwnerUser { get; set; }
}

public sealed class JournalBook
{
    public Guid UserId { get; set; }
    public string DocumentJson { get; set; } = "{}";
    public int Revision { get; set; } = 1;
    public DateTimeOffset UpdatedAt { get; set; }

    public User? User { get; set; }
}
