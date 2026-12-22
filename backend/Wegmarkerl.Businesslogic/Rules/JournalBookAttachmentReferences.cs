namespace Wegmarkerl.Businesslogic.Rules;

/// <summary>The one place that knows where a book document holds photos: the cover photo and the photo decor of contents and bookplate.</summary>
public static class JournalBookAttachmentReferences
{
    public static IReadOnlyList<Guid> PhotoIds(JournalBookDocument document)
    {
        var ids = new HashSet<Guid>();
        if (document.Cover?.PhotoAttachmentId is { } coverPhoto)
        {
            ids.Add(coverPhoto);
        }

        foreach (var element in DecorLists(document).SelectMany(list => list))
        {
            if (PhotoId(element) is { } id)
            {
                ids.Add(id);
            }
        }

        return [.. ids];
    }

    /// <summary>Clears the cover photo and drops the decor photos for which <paramref name="isRemoved"/> is true.</summary>
    /// <returns>True when the document changed.</returns>
    public static bool RemovePhotos(JournalBookDocument document, Func<Guid, bool> isRemoved)
    {
        var changed = false;
        if (document.Cover?.PhotoAttachmentId is { } coverPhoto && isRemoved(coverPhoto))
        {
            document.Cover.PhotoAttachmentId = null;
            document.Cover.PhotoFit = null;
            changed = true;
        }

        foreach (var list in DecorLists(document))
        {
            changed |= list.RemoveAll(e => PhotoId(e) is { } id && isRemoved(id)) > 0;
        }

        return changed;
    }

    private static IEnumerable<List<JournalElementDoc>> DecorLists(JournalBookDocument document)
    {
        if (document.Contents?.Decor is { } contents)
        {
            yield return contents;
        }

        if (document.Bookplate?.Decor is { } bookplate)
        {
            yield return bookplate;
        }
    }

    private static Guid? PhotoId(JournalElementDoc? element) =>
        element is { Type: JournalElementTypes.Photo } && Guid.TryParse(element.AttachmentId, out var id) ? id : null;
}
