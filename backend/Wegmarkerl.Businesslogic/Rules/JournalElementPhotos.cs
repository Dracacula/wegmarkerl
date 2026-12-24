namespace Wegmarkerl.Businesslogic.Rules;

public enum JournalPhotoRewrite
{
    Unchanged,
    Changed,
    Emptied
}

public static class JournalElementPhotos
{
    public static IEnumerable<Guid> Ids(JournalElementDoc element)
    {
        if (element.Type == JournalElementTypes.Photo && Guid.TryParse(element.AttachmentId, out var id))
        {
            yield return id;
        }
        else if (element.Type == JournalElementTypes.PhotoStrip)
        {
            foreach (var raw in element.AttachmentIds ?? [])
            {
                if (Guid.TryParse(raw, out var stripId) && stripId != Guid.Empty)
                {
                    yield return stripId;
                }
            }
        }
    }

    public static JournalPhotoRewrite Rewrite(JournalElementDoc element, Func<Guid, Guid?> map, bool dropUnreadable) =>
        element.Type switch
        {
            JournalElementTypes.Photo => RewritePhoto(element, map, dropUnreadable),
            JournalElementTypes.PhotoStrip => RewriteStrip(element, map, dropUnreadable),
            _ => RewriteFits(element, map, dropUnreadable)
        };

    private static JournalPhotoRewrite RewritePhoto(JournalElementDoc element, Func<Guid, Guid?> map, bool dropUnreadable)
    {
        if (!Guid.TryParse(element.AttachmentId, out var id))
        {
            return dropUnreadable ? JournalPhotoRewrite.Emptied : JournalPhotoRewrite.Unchanged;
        }

        if (map(id) is not { } mapped)
        {
            return JournalPhotoRewrite.Emptied;
        }

        if (mapped == id)
        {
            return JournalPhotoRewrite.Unchanged;
        }

        element.AttachmentId = mapped.ToString();
        return JournalPhotoRewrite.Changed;
    }

    private static JournalPhotoRewrite RewriteStrip(JournalElementDoc element, Func<Guid, Guid?> map, bool dropUnreadable)
    {
        if (element.AttachmentIds is not { } ids)
        {
            return JournalPhotoRewrite.Unchanged;
        }

        var kept = new List<string>(ids.Count);
        foreach (var raw in ids)
        {
            if (!Guid.TryParse(raw, out var id))
            {
                if (!dropUnreadable)
                {
                    kept.Add(raw);
                }
            }
            else if (map(id) is { } mapped)
            {
                kept.Add(mapped == id ? raw : mapped.ToString());
            }
        }

        if (kept.SequenceEqual(ids))
        {
            return JournalPhotoRewrite.Unchanged;
        }

        element.AttachmentIds = kept;
        return kept.Count == 0 ? JournalPhotoRewrite.Emptied : JournalPhotoRewrite.Changed;
    }

    private static JournalPhotoRewrite RewriteFits(JournalElementDoc element, Func<Guid, Guid?> map, bool dropUnreadable)
    {
        if (element.Fits is not { } fits
            || (!dropUnreadable
                && !(element.Type == JournalElementTypes.Gallery
                    && fits.Keys.Any(raw => Guid.TryParse(raw, out var id) && map(id) != id))))
        {
            return JournalPhotoRewrite.Unchanged;
        }

        element.Fits = JournalPhotoFits.Remap(fits, map);
        return JournalPhotoRewrite.Changed;
    }
}
