using Wegmarkerl.Entities;
using Wegmarkerl.Entities.Enums;

namespace Wegmarkerl.Businesslogic.Rules;

public static class JournalChapterFactory
{
    public static JournalChapter Create(
        Guid tripId,
        Guid? ownerUserId,
        string documentJson,
        int schemaVersion,
        Guid updatedByUserId,
        DateTimeOffset now) => new()
        {
            Id = Guid.NewGuid(),
            TripId = tripId,
            OwnerUserId = ownerUserId,
            SchemaVersion = schemaVersion,
            DocumentJson = documentJson,
            Revision = 1,
            UpdatedByUserId = updatedByUserId,
            CreatedAt = now,
            UpdatedAt = now
        };

    public static void Write(
        this JournalChapter chapter,
        string documentJson,
        DateTimeOffset now,
        Guid? userId = null,
        int? schemaVersion = null)
    {
        chapter.DocumentJson = documentJson;
        chapter.SchemaVersion = schemaVersion ?? chapter.SchemaVersion;
        chapter.Revision++;
        chapter.UpdatedByUserId = userId ?? chapter.UpdatedByUserId;
        chapter.UpdatedAt = now;
    }

    // A move bumps the revision so that a save based on the state before it is refused.
    public static void Archive(this JournalChapter chapter, DateTimeOffset now)
    {
        chapter.State = JournalChapterState.Archived;
        chapter.ArchivedAt = now;
        chapter.Revision++;
    }

    public static void MoveTo(this JournalChapter chapter, Guid? ownerUserId)
    {
        chapter.OwnerUserId = ownerUserId;
        chapter.Revision++;
    }

    public static void Take(this JournalChapter chapter)
    {
        chapter.State = JournalChapterState.Active;
        chapter.CopyReason = null;
        chapter.CopyCausedByUserId = null;
        chapter.Revision++;
    }

    public static void MarkCopied(this JournalChapter chapter) => chapter.Revision++;
}
