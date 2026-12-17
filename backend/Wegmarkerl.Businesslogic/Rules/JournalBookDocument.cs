using System.Text;
using System.Text.Json;

namespace Wegmarkerl.Businesslogic.Rules;

public sealed class JournalBookDocument
{
    public int Version { get; set; } = JournalBookDocumentValidator.CurrentVersion;
    public JournalBookCoverDoc Cover { get; set; } = new();
    public JournalBookplateDoc Bookplate { get; set; } = new();
    public JournalBookContentsDoc Contents { get; set; } = new();

    /// <summary>Option defaults come from the shared catalog; text stays null so the client shows its localized default.</summary>
    public static JournalBookDocument CreateDefault() => new()
    {
        Cover = new JournalBookCoverDoc
        {
            Linen = JournalCatalog.DefaultLinen,
            Foil = JournalCatalog.DefaultFoil,
            Emblem = JournalCatalog.DefaultEmblem,
            Front = JournalCatalog.DefaultFront
        }
    };
}

public sealed class JournalBookCoverDoc
{
    public string? Title { get; set; }
    public string? NameLine { get; set; }
    public string Linen { get; set; } = string.Empty;
    public string Foil { get; set; } = string.Empty;
    public string Emblem { get; set; } = string.Empty;
    public string Front { get; set; } = string.Empty;
    public Guid? PhotoAttachmentId { get; set; }
}

public sealed class JournalBookplateDoc
{
    public string? NameOverride { get; set; }
}

public sealed class JournalBookContentsDoc
{
    public string? Heading { get; set; }
    public string? Dedication { get; set; }
    public Dictionary<string, JournalBookChapterEntryDoc> Chapters { get; set; } = [];
    public List<JournalElementDoc> Decor { get; set; } = [];
}

public sealed class JournalBookChapterEntryDoc
{
    public string? Title { get; set; }
    public bool? Hidden { get; set; }
}

public static class JournalBookDocumentJson
{
    public static string Serialize(JournalBookDocument document) =>
        JsonSerializer.Serialize(document, JournalDocumentJson.SerializerOptions);

    public static JournalBookDocument? TryDeserialize(string? json)
    {
        if (string.IsNullOrWhiteSpace(json))
        {
            return null;
        }

        try
        {
            return JsonSerializer.Deserialize<JournalBookDocument>(json, JournalDocumentJson.SerializerOptions);
        }
        catch (JsonException)
        {
            return null;
        }
    }
}

public sealed record JournalBookValidationResult(bool IsValid, string? Error, JournalBookDocument? Document);

public static class JournalBookDocumentValidator
{
    public const int CurrentVersion = 1;
    public const int MaxDocumentUtf8Bytes = 64 * 1024;
    public const int MaxTextLength = 80;
    public const int MaxDedicationLength = 160;
    public const int MaxChapterEntries = 500;
    public const int MaxDecorElements = 40;

    private static readonly IReadOnlySet<string> DecorTypes =
        new HashSet<string>(StringComparer.Ordinal) { "photo", "sticker" };

    /// <summary>
    /// Photo ids the client may use come from the caller: <paramref name="readableImageIds"/> holds the image
    /// attachments of trips the user can read, so the cover and decor photos are checked against that one set.
    /// </summary>
    public static JournalBookValidationResult Validate(string? documentJson, IReadOnlySet<Guid> readableImageIds)
    {
        if (string.IsNullOrWhiteSpace(documentJson))
        {
            return Fail("Book document JSON is required.");
        }

        if (documentJson.Contains('\0'))
        {
            return Fail("Book document JSON contains invalid characters.");
        }

        if (Encoding.UTF8.GetByteCount(documentJson) > MaxDocumentUtf8Bytes)
        {
            return Fail($"Book document exceeds the maximum size of {MaxDocumentUtf8Bytes} bytes.");
        }

        var doc = JournalBookDocumentJson.TryDeserialize(documentJson);
        if (doc is null)
        {
            return Fail("Book document JSON is malformed.");
        }

        if (doc.Version != CurrentVersion)
        {
            return Fail($"Unsupported book document version {doc.Version}. Expected {CurrentVersion}.");
        }

        if (doc.Cover is null || doc.Bookplate is null || doc.Contents is null)
        {
            return Fail("Book document needs cover, bookplate and contents.");
        }

        var error = ValidateCover(doc.Cover, readableImageIds)
            ?? ValidateBookplate(doc.Bookplate)
            ?? ValidateContents(doc.Contents, readableImageIds);
        return error is null ? new JournalBookValidationResult(true, null, doc) : Fail(error);
    }

    /// <summary>Every photo attachment id a document references; empty for anything unparseable.</summary>
    public static IReadOnlyList<Guid> ReferencedPhotoIds(string? documentJson)
    {
        var doc = JournalBookDocumentJson.TryDeserialize(documentJson);
        if (doc is null)
        {
            return [];
        }

        var ids = new HashSet<Guid>();
        if (doc.Cover?.PhotoAttachmentId is { } coverPhoto)
        {
            ids.Add(coverPhoto);
        }

        foreach (var element in doc.Contents?.Decor ?? [])
        {
            if (element is { Type: "photo" } && Guid.TryParse(element.AttachmentId, out var id))
            {
                ids.Add(id);
            }
        }

        return [.. ids];
    }

    private static string? ValidateCover(JournalBookCoverDoc cover, IReadOnlySet<Guid> readableImageIds)
    {
        if (!JournalCatalog.Linens.Contains(cover.Linen ?? string.Empty))
        {
            return $"Unsupported cover linen '{cover.Linen}'.";
        }

        if (!JournalCatalog.Foils.Contains(cover.Foil ?? string.Empty))
        {
            return $"Unsupported cover foil '{cover.Foil}'.";
        }

        if (!JournalCatalog.Emblems.Contains(cover.Emblem ?? string.Empty))
        {
            return $"Unsupported cover emblem '{cover.Emblem}'.";
        }

        if (!JournalCatalog.Fronts.Contains(cover.Front ?? string.Empty))
        {
            return $"Unsupported cover front '{cover.Front}'.";
        }

        if (IsInvalidText(cover.Title, MaxTextLength))
        {
            return $"Cover title must be at most {MaxTextLength} characters.";
        }

        if (IsInvalidText(cover.NameLine, MaxTextLength))
        {
            return $"Cover name line must be at most {MaxTextLength} characters.";
        }

        if (cover.PhotoAttachmentId is { } photoId && !readableImageIds.Contains(photoId))
        {
            return "Cover photo must be an image attachment on a trip you can read.";
        }

        return null;
    }

    private static string? ValidateBookplate(JournalBookplateDoc bookplate) =>
        IsInvalidText(bookplate.NameOverride, MaxTextLength)
            ? $"Bookplate name must be at most {MaxTextLength} characters."
            : null;

    private static string? ValidateContents(JournalBookContentsDoc contents, IReadOnlySet<Guid> readableImageIds)
    {
        if (IsInvalidText(contents.Heading, MaxTextLength))
        {
            return $"Contents heading must be at most {MaxTextLength} characters.";
        }

        if (IsInvalidText(contents.Dedication, MaxDedicationLength))
        {
            return $"Dedication must be at most {MaxDedicationLength} characters.";
        }

        if (contents.Chapters is null || contents.Decor is null)
        {
            return "Contents needs chapters and decor.";
        }

        if (contents.Chapters.Count > MaxChapterEntries)
        {
            return $"Contents may list at most {MaxChapterEntries} chapters.";
        }

        foreach (var (tripId, entry) in contents.Chapters)
        {
            if (!Guid.TryParse(tripId, out _))
            {
                return "Contents chapters must be keyed by trip id.";
            }

            if (entry is null || IsInvalidText(entry.Title, MaxTextLength))
            {
                return $"Chapter title must be at most {MaxTextLength} characters.";
            }
        }

        if (contents.Decor.Count > MaxDecorElements)
        {
            return $"Contents may hold at most {MaxDecorElements} decor elements.";
        }

        var seenIds = new HashSet<string>(StringComparer.Ordinal);
        var context = new JournalValidationContext(
            readableImageIds,
            new HashSet<string>(),
            new Dictionary<string, string?>());
        foreach (var element in contents.Decor)
        {
            if (element is null)
            {
                return "Decor contains a null element.";
            }

            if (!DecorTypes.Contains(element.Type))
            {
                return $"Decor element '{element.Id}' must be a photo or sticker.";
            }

            var elementError = JournalDocumentValidator.ValidateElement(element, seenIds, context);
            if (elementError is not null)
            {
                return elementError;
            }
        }

        return null;
    }

    private static bool IsInvalidText(string? value, int maxLength) =>
        value is not null && (value.Length > maxLength || value.Contains('\0'));

    private static JournalBookValidationResult Fail(string error) => new(false, error, null);
}
