using System.Text;
using System.Text.Json;
using Wegmarkerl.Businesslogic.Helpers;

namespace Wegmarkerl.Businesslogic.Rules;

public enum JournalImportDrop
{
    PhotoNotImported,
    DayNotImported
}

public static class JournalDocumentImport
{
    public static string Remap(
        string rawDocumentJson,
        IReadOnlyDictionary<Guid, Guid> dayMap,
        IReadOnlyDictionary<Guid, Guid> attachmentMap,
        IReadOnlySet<Guid> importedImageIds,
        Action<string, JournalImportDrop> onDrop)
    {
        var doc = Parse(rawDocumentJson);
        doc.GeneratedDayKeys = RemapDayKeys(doc.GeneratedDayKeys, dayMap);
        doc.RemovedDayKeys = RemapDayKeys(doc.RemovedDayKeys, dayMap);
        doc.RetiredStamps = null;
        doc.RetiredPages = null;

        Guid? ImportedImage(Guid id) =>
            attachmentMap.TryGetValue(id, out var newId) && importedImageIds.Contains(newId) ? newId : null;

        foreach (var page in doc.Pages)
        {
            if (page is not null)
            {
                RemapPage(page, dayMap, ImportedImage, onDrop);
            }
        }

        var remappedJson = JournalDocumentJson.Serialize(doc);
        var validation = JournalDocumentValidator.Validate(
            remappedJson,
            importedImageIds,
            new HashSet<string>(StringComparer.Ordinal),
            JournalStampRules.ExistingStamps(doc));
        return validation.IsValid
            ? remappedJson
            : throw new ValidationException($"Invalid trip archive: {validation.Error}");
    }

    private static JournalDocument Parse(string rawDocumentJson)
    {
        if (Encoding.UTF8.GetByteCount(rawDocumentJson) > JournalDocumentValidator.MaxDocumentUtf8Bytes)
        {
            throw new ValidationException("Invalid trip archive: journal chapter document exceeds maximum size.");
        }

        JournalDocument? doc;
        try
        {
            doc = JsonSerializer.Deserialize<JournalDocument>(rawDocumentJson, JournalDocumentJson.SerializerOptions);
        }
        catch (JsonException)
        {
            throw new ValidationException("Invalid trip archive: malformed journal chapter document.");
        }

        if (doc is null || doc.Pages is null || doc.GeneratedDayKeys is null)
        {
            throw new ValidationException("Invalid trip archive: incomplete journal chapter document.");
        }

        return JournalDocumentUpgrade.ToCurrent(doc);
    }

    private static List<string> RemapDayKeys(IEnumerable<string>? keys, IReadOnlyDictionary<Guid, Guid> dayMap)
    {
        var remapped = new List<string>();
        var seen = new HashSet<string>(StringComparer.Ordinal);
        foreach (var key in keys ?? [])
        {
            if (string.IsNullOrWhiteSpace(key))
            {
                continue;
            }

            var mappedKey = !Guid.TryParse(key, out var oldDayId)
                ? key
                : dayMap.TryGetValue(oldDayId, out var newDayId) ? newDayId.ToString() : null;

            if (mappedKey is not null && seen.Add(mappedKey))
            {
                remapped.Add(mappedKey);
            }
        }

        return remapped;
    }

    private static void RemapPage(
        JournalPageDoc page,
        IReadOnlyDictionary<Guid, Guid> dayMap,
        Func<Guid, Guid?> importedImage,
        Action<string, JournalImportDrop> onDrop)
    {
        if (page.DayId is not null && Guid.TryParse(page.DayId, out var oldPageDayId))
        {
            page.DayId = dayMap.TryGetValue(oldPageDayId, out var newPageDayId) ? newPageDayId.ToString() : null;
            if (page.DayId is null && page.Kind == JournalPageKinds.Day)
            {
                page.Kind = JournalPageKinds.Custom;
            }
        }

        if (page.Elements is null)
        {
            return;
        }

        var remappedElements = new List<JournalElementDoc>(page.Elements.Count);
        foreach (var element in page.Elements)
        {
            if (element is null)
            {
                continue;
            }

            var photos = JournalElementPhotos.Rewrite(element, importedImage, dropUnreadable: true);
            if (photos == JournalPhotoRewrite.Emptied && element.Type == JournalElementTypes.Photo)
            {
                onDrop(element.Id, JournalImportDrop.PhotoNotImported);
            }
            else if (!RemapDay(element, dayMap))
            {
                onDrop(element.Id, JournalImportDrop.DayNotImported);
            }
            else
            {
                remappedElements.Add(element);
            }
        }

        page.Elements = remappedElements;
    }

    private static bool RemapDay(JournalElementDoc element, IReadOnlyDictionary<Guid, Guid> dayMap)
    {
        if (element.Type is not (JournalElementTypes.Stops or JournalElementTypes.Gallery or JournalElementTypes.Map or JournalElementTypes.Ticket)
            || element.DayId is null
            || !Guid.TryParse(element.DayId, out var oldDayId))
        {
            return true;
        }

        if (dayMap.TryGetValue(oldDayId, out var newDayId))
        {
            element.DayId = newDayId.ToString();
            return true;
        }

        // A second map without a day fails validation and would block the whole import.
        if (element.Type == JournalElementTypes.Map)
        {
            return true;
        }

        element.DayId = null;
        return !(string.Equals(element.Scope, "day", StringComparison.Ordinal) && element.DayNumber is null);
    }
}
