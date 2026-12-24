namespace Wegmarkerl.Businesslogic.Rules;

public static class JournalAttachmentReferences
{
    public static IReadOnlySet<Guid> ReferencedIds(JournalDocument document)
    {
        return (document.Pages ?? [])
            .Where(p => p?.Elements is not null)
            .SelectMany(p => p.Elements)
            .Where(e => e is not null)
            .SelectMany(JournalElementPhotos.Ids)
            .ToHashSet();
    }

    public static bool RemoveDeleted(JournalDocument document, IReadOnlySet<Guid> deletedIds)
    {
        var changed = false;
        foreach (var page in document.Pages)
        {
            if (page?.Elements is null)
            {
                continue;
            }

            for (var i = page.Elements.Count - 1; i >= 0; i--)
            {
                var element = page.Elements[i];
                if (element is null)
                {
                    continue;
                }

                var rewrite = JournalElementPhotos.Rewrite(
                    element, id => deletedIds.Contains(id) ? null : id, dropUnreadable: false);
                changed |= rewrite != JournalPhotoRewrite.Unchanged;
                if (rewrite == JournalPhotoRewrite.Emptied)
                {
                    page.Elements.RemoveAt(i);
                }
            }
        }

        return changed;
    }
}
