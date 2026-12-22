using Wegmarkerl.Entities;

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
}
