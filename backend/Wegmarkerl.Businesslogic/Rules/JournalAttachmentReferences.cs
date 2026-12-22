namespace Wegmarkerl.Businesslogic.Rules;

/// <summary>Keeps chapter documents valid when trip images are deleted: the elements that placed them go with them.</summary>
public static class JournalAttachmentReferences
{
    /// <summary>Every attachment id the document's photos and photo strips reference.</summary>
    public static IReadOnlySet<Guid> ReferencedIds(JournalDocument document)
    {
        var ids = new HashSet<Guid>();
        foreach (var element in (document.Pages ?? []).Where(p => p?.Elements is not null).SelectMany(p => p.Elements).Where(e => e is not null))
        {
            if (element.Type == "photo" && Guid.TryParse(element.AttachmentId, out var id))
            {
                ids.Add(id);
            }
            else if (element.Type == "photo-strip" && element.AttachmentIds is not null)
            {
                ids.UnionWith(element.AttachmentIds.Select(raw => Guid.TryParse(raw, out var stripId) ? stripId : Guid.Empty).Where(g => g != Guid.Empty));
            }
        }

        return ids;
    }

    /// <summary>
    /// Removes photo elements of the deleted images, and the deleted ids from photo strips (a strip left with none is removed too).
    /// </summary>
    /// <returns>True when the document changed.</returns>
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

                if (element.Type == "photo" && IsDeleted(element.AttachmentId, deletedIds))
                {
                    page.Elements.RemoveAt(i);
                    changed = true;
                }
                else if (element.Type == "gallery" && element.Fits is { } fits && fits.Keys.Any(raw => IsDeleted(raw, deletedIds)))
                {
                    element.Fits = JournalPhotoFits.Remap(fits, id => deletedIds.Contains(id) ? null : id);
                    changed = true;
                }
                else if (element.Type == "photo-strip" && element.AttachmentIds is { Count: > 0 } ids)
                {
                    var kept = ids.Where(raw => !IsDeleted(raw, deletedIds)).ToList();
                    if (kept.Count == ids.Count)
                    {
                        continue;
                    }

                    changed = true;
                    if (kept.Count == 0)
                    {
                        page.Elements.RemoveAt(i);
                    }
                    else
                    {
                        element.AttachmentIds = kept;
                    }
                }
            }
        }

        return changed;
    }

    private static bool IsDeleted(string? raw, IReadOnlySet<Guid> deletedIds) =>
        Guid.TryParse(raw, out var id) && deletedIds.Contains(id);
}
