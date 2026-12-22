using System.Text;
using System.Text.Json;

namespace Wegmarkerl.Businesslogic.Rules;

public sealed class JournalBookDocument
{
    public int Version { get; set; } = JournalBookDocumentValidator.CurrentVersion;
    public JournalBookCoverDoc Cover { get; set; } = new();
    public JournalBookplateDoc Bookplate { get; set; } = new();
    public JournalBookContentsDoc Contents { get; set; } = new();
    public List<JournalMarkerDoc> Markers { get; set; } = [];
    public JournalBookRibbonDoc? Ribbon { get; set; }

    /// <summary>Option defaults come from the shared catalog; text stays null so the client shows its localized default.</summary>
    public static JournalBookDocument CreateDefault() => new()
    {
        Cover = new JournalBookCoverDoc
        {
            Linen = JournalCatalog.DefaultLinen,
            Foil = JournalCatalog.DefaultFoil,
            Emblem = JournalCatalog.DefaultEmblem,
            Front = JournalCatalog.DefaultFront,
            LabelShape = JournalCatalog.DefaultLabelShape,
            LabelPaper = JournalCatalog.DefaultLabelPaper,
            WindowShape = JournalCatalog.DefaultWindowShape
        },
        Bookplate = new JournalBookplateDoc { Design = JournalCatalog.DefaultBookplateDesign },
        Contents = new JournalBookContentsDoc { Design = JournalCatalog.DefaultContentsDesign }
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
    public string LabelShape { get; set; } = string.Empty;
    public string LabelPaper { get; set; } = string.Empty;
    public string WindowShape { get; set; } = string.Empty;
    public Guid? PhotoAttachmentId { get; set; }

    /// <summary>How the photo sits in the cover window; null shows its centre.</summary>
    public JournalPhotoFitDoc? PhotoFit { get; set; }
}

public sealed class JournalBookplateDoc
{
    public string? NameOverride { get; set; }
    public string Design { get; set; } = string.Empty;
    public string? Note { get; set; }
    public List<JournalElementDoc> Decor { get; set; } = [];
}

public sealed class JournalBookContentsDoc
{
    public string? Heading { get; set; }
    public string? Dedication { get; set; }
    public string Design { get; set; } = string.Empty;

    /// <summary>Null lets the client choose: the current day's entry, or none above six chapters.</summary>
    public string? Days { get; set; }
    public Dictionary<string, JournalBookChapterEntryDoc> Chapters { get; set; } = [];
    public List<JournalElementDoc> Decor { get; set; } = [];
}

public sealed class JournalBookChapterEntryDoc
{
    public string? Title { get; set; }
    public bool? Hidden { get; set; }
    public string? Colour { get; set; }
    public string? Divider { get; set; }
}

public sealed class JournalMarkerDoc
{
    public string Id { get; set; } = string.Empty;
    public string Kind { get; set; } = string.Empty;
    public JournalMarkerAnchorDoc? Anchor { get; set; }
    public string? Edge { get; set; }
    public double? Offset { get; set; }
    public string? Colour { get; set; }
    public string? Text { get; set; }
    public double? X { get; set; }
    public double? Y { get; set; }
    public double? W { get; set; }
    public double? Rotation { get; set; }
    public string? Tint { get; set; }
    public string? Design { get; set; }
    public bool? Header { get; set; }
    public string? Title { get; set; }
}

/// <summary>The today ribbon: X is where it rests, percent of the page width from the spine, negative on the left page.</summary>
public sealed class JournalBookRibbonDoc
{
    public double? X { get; set; }
    public string? Colour { get; set; }
}

/// <summary>Exactly one of a chapter (with an optional page) or a front-matter leaf.</summary>
public sealed class JournalMarkerAnchorDoc
{
    public string? ChapterTripId { get; set; }
    public string? PageId { get; set; }
    public string? FrontMatter { get; set; }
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
            var raw = JsonSerializer.Deserialize<JournalBookDocument>(json, JournalDocumentJson.SerializerOptions);
            return raw is null ? null : JournalBookDocumentUpgrade.ToCurrent(raw);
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
    public const int CurrentVersion = 3;
    public const int LegacyVersion = 1;
    public const int MaxDocumentUtf8Bytes = 64 * 1024;
    public const int MaxTextLength = 80;
    public const int MaxDedicationLength = 160;
    public const int MaxChapterEntries = 500;
    public const int MaxDecorElements = 40;
    public const double MaxRibbonOffsetFromSpine = 100;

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
            return Fail($"Unsupported book document version {doc.Version}. Expected {LegacyVersion} or {CurrentVersion}.");
        }

        if (doc.Cover is null || doc.Bookplate is null || doc.Contents is null || doc.Markers is null)
        {
            return Fail("Book document needs cover, bookplate, contents and markers.");
        }

        var error = ValidateCover(doc.Cover, readableImageIds)
            ?? ValidateBookplate(doc.Bookplate, readableImageIds)
            ?? ValidateContents(doc.Contents, readableImageIds)
            ?? JournalBookMarkerRules.Validate(doc.Markers)
            ?? ValidateRibbon(doc.Ribbon);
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

        return JournalBookAttachmentReferences.PhotoIds(doc);
    }

    private static string? ValidateRibbon(JournalBookRibbonDoc? ribbon)
    {
        if (ribbon is null)
        {
            return null;
        }

        if (ribbon.X is null && ribbon.Colour is null)
        {
            return "Ribbon needs x or a colour.";
        }

        if (ribbon.X is { } x && !(double.IsFinite(x) && Math.Abs(x) <= MaxRibbonOffsetFromSpine))
        {
            return $"Ribbon x must be a number from -{MaxRibbonOffsetFromSpine} to {MaxRibbonOffsetFromSpine}.";
        }

        return ribbon.Colour is null || JournalCatalog.TabColours.Contains(ribbon.Colour)
            ? null
            : $"Unsupported ribbon colour '{ribbon.Colour}'.";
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

        if (!JournalCatalog.LabelShapes.Contains(cover.LabelShape ?? string.Empty))
        {
            return $"Unsupported cover label shape '{cover.LabelShape}'.";
        }

        if (!JournalCatalog.LabelPapers.Contains(cover.LabelPaper ?? string.Empty))
        {
            return $"Unsupported cover label paper '{cover.LabelPaper}'.";
        }

        if (!JournalCatalog.WindowShapes.Contains(cover.WindowShape ?? string.Empty))
        {
            return $"Unsupported cover window shape '{cover.WindowShape}'.";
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

        if (cover.PhotoFit is not null && !JournalPhotoFits.IsValid(cover.PhotoFit))
        {
            return "Cover photo fit is out of range.";
        }

        return null;
    }

    private static string? ValidateBookplate(JournalBookplateDoc bookplate, IReadOnlySet<Guid> readableImageIds)
    {
        if (!JournalCatalog.BookplateDesigns.Contains(bookplate.Design ?? string.Empty))
        {
            return $"Unsupported bookplate design '{bookplate.Design}'.";
        }

        if (IsInvalidText(bookplate.NameOverride, MaxTextLength))
        {
            return $"Bookplate name must be at most {MaxTextLength} characters.";
        }

        if (IsInvalidText(bookplate.Note, MaxTextLength))
        {
            return $"Bookplate note must be at most {MaxTextLength} characters.";
        }

        return bookplate.Decor is null
            ? "Bookplate needs decor."
            : ValidateDecor(bookplate.Decor, readableImageIds);
    }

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

        if (!JournalCatalog.ContentsDesigns.Contains(contents.Design ?? string.Empty))
        {
            return $"Unsupported contents design '{contents.Design}'.";
        }

        if (contents.Days is not null && !JournalCatalog.ContentsDays.Contains(contents.Days))
        {
            return $"Unsupported contents days setting '{contents.Days}'.";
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

            if (entry.Colour is not null && !JournalCatalog.TabColours.Contains(entry.Colour))
            {
                return $"Unsupported chapter tab colour '{entry.Colour}'.";
            }

            if (entry.Divider is not null && !JournalCatalog.Dividers.Contains(entry.Divider))
            {
                return $"Unsupported chapter divider '{entry.Divider}'.";
            }
        }

        return ValidateDecor(contents.Decor, readableImageIds);
    }

    private static string? ValidateDecor(List<JournalElementDoc> decor, IReadOnlySet<Guid> readableImageIds)
    {

        if (decor.Count > MaxDecorElements)
        {
            return $"Decor may hold at most {MaxDecorElements} decor elements.";
        }

        var seenIds = new HashSet<string>(StringComparer.Ordinal);
        var context = new JournalValidationContext(
            readableImageIds,
            new HashSet<string>(),
            new Dictionary<string, string?>());
        foreach (var element in decor)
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
