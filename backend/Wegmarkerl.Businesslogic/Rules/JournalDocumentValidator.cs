using System.Text.Json;
using Wegmarkerl.Businesslogic.Helpers;

namespace Wegmarkerl.Businesslogic.Rules;

public sealed record JournalDocumentValidationResult(
    bool IsValid,
    string? Error,
    JournalDocument? Document);

public static class JournalDocumentValidator
{
    public const int CurrentSchemaVersion = 2;
    public const int MaxDocumentUtf8Bytes = 512 * 1024;
    public const int MaxPages = 120;
    public const int MaxElementsPerPage = 40;
    public const int MaxGeneratedDayKeys = 500;
    public const int MaxRetiredStamps = 200;
    public const int MaxRetiredPages = 200;
    public const int MaxIdLength = 64;
    public const int MaxNoteTextLength = 4000;
    public const int MaxNoteTitleLength = 120;
    public const int MaxCaptionLength = 240;
    public const double MinFontScale = 0.65;
    public const double MaxFontScale = 1.85;
    public const double MinElementSize = 2.0;
    public const double MaxElementWidth = 196.0;
    public const double MaxElementHeight = 110.0;
    public const double MinVisibleFraction = 0.12;
    public const double MinRotation = -180.0;
    public const double MaxRotation = 180.0;
    public const int MinZIndex = 0;
    public const int MaxZIndex = 10_000;

    private const double BoundsEpsilon = 1e-6;

    public static readonly IReadOnlySet<string> AllowedStickerIds = new HashSet<string>(StringComparer.Ordinal)
    {
        "washi-tape",
        "torn-tape",
        "striped-tape",
        "dotted-tape",
        "photo-corner",
        "brass-pin",
        "paperclip",
        "compass-rose",
        "postmark",
        "train-ticket",
        "sea-shell",
        "mountain-peaks",
        "pine-tree",
        "sunburst",
        "coffee-cup",
        "vintage-camera",
        "luggage-tag",
        "hand-arrow",
        "flag-pin"
    };

    public static readonly IReadOnlySet<string> AllowedNoteVariants = new HashSet<string>(StringComparer.Ordinal)
    {
        "lined",
        "lined-untitled",
        "unlined",
        "sticky",
        "grid",
        "index-card",
        "torn-paper"
    };

    public static readonly IReadOnlySet<string> AllowedStickyColors = new HashSet<string>(StringComparer.Ordinal)
    {
        "yellow",
        "sage",
        "rose",
        "sky",
        "cream",
        "kraft"
    };

    public static readonly IReadOnlySet<string> AllowedNoteFontFamilies = new HashSet<string>(StringComparer.Ordinal)
    {
        "serif",
        "sans",
        "handwritten"
    };

    public static readonly IReadOnlySet<string> AllowedStampStyles = new HashSet<string>(StringComparer.Ordinal)
    {
        "visa",
        "round",
        "rectangle",
        "oval",
        "diamond",
        "wax-seal"
    };

    public static readonly IReadOnlySet<string> AllowedInkColors = new HashSet<string>(StringComparer.Ordinal)
    {
        "terracotta",
        "forest",
        "navy",
        "brass",
        "charcoal"
    };

    public static readonly IReadOnlySet<string> AllowedStickerColorVariants = new HashSet<string>(StringComparer.Ordinal)
    {
        "ink",
        "terracotta",
        "brass",
        "forest",
        "kraft"
    };

    public static readonly IReadOnlySet<string> AllowedPhotoFrames = new HashSet<string>(StringComparer.Ordinal)
    {
        "polaroid",
        "taped",
        "clean",
        "deckle"
    };

    public static readonly IReadOnlySet<string> AllowedMapStyles = new HashSet<string>(StringComparer.Ordinal)
    {
        "taped",
        "clean",
        "framed"
    };

    public static readonly IReadOnlySet<string> AllowedGalleryLayouts = new HashSet<string>(StringComparer.Ordinal)
    {
        "grid",
        "collage",
        "filmstrip"
    };

    public static readonly IReadOnlySet<string> AllowedStopsLayouts = new HashSet<string>(StringComparer.Ordinal)
    {
        "list",
        "timeline"
    };

    public static readonly IReadOnlySet<string> AllowedStatsStyles = new HashSet<string>(StringComparer.Ordinal)
    {
        "ledger",
        "editorial"
    };

    public static readonly IReadOnlySet<string> AllowedQuoteStyles = new HashSet<string>(StringComparer.Ordinal)
    {
        "serif",
        "minimal",
        "ribbon"
    };

    public static readonly IReadOnlySet<string> AllowedTicketModes = new HashSet<string>(StringComparer.Ordinal)
    {
        "train",
        "flight",
        "ferry",
        "bus",
        "drive"
    };

    public static readonly IReadOnlySet<string> AllowedWeatherConditions = new HashSet<string>(StringComparer.Ordinal)
    {
        "sunny",
        "partly-cloudy",
        "cloudy",
        "rain",
        "snow",
        "storm",
        "windy",
        "clear-night"
    };

    public static readonly IReadOnlySet<string> AllowedLocationPinStyles = new HashSet<string>(StringComparer.Ordinal)
    {
        "badge",
        "ledger",
        "stamp"
    };

    public static readonly IReadOnlySet<string> AllowedDividerStyles = new HashSet<string>(StringComparer.Ordinal)
    {
        "ribbon",
        "compass",
        "minimal",
        "botanical"
    };

    public static readonly IReadOnlySet<string> AllowedPhotoStripStyles = new HashSet<string>(StringComparer.Ordinal)
    {
        "classic",
        "warm",
        "dark"
    };

    public static JournalDocument ValidateOrThrow(
        string? documentJson,
        IReadOnlySet<Guid> tripImageAttachmentIds,
        IReadOnlySet<string> unlockedCountryCodes,
        IReadOnlyDictionary<string, string?> existingStamps)
    {
        var result = Validate(documentJson, tripImageAttachmentIds, unlockedCountryCodes, existingStamps);
        if (!result.IsValid || result.Document is null)
        {
            throw new ValidationException(result.Error ?? "Invalid journal document.");
        }

        return result.Document;
    }

    public static JournalDocumentValidationResult Validate(
        string? documentJson,
        IReadOnlySet<Guid> tripImageAttachmentIds,
        IReadOnlySet<string> unlockedCountryCodes,
        IReadOnlyDictionary<string, string?> existingStamps)
    {
        var envelopeError = JournalDocumentEnvelope.Check(documentJson, "Journal", MaxDocumentUtf8Bytes);
        if (envelopeError is not null)
        {
            return Fail(envelopeError);
        }

        JournalDocument? doc;
        try
        {
            doc = JsonSerializer.Deserialize<JournalDocument>(documentJson!, JournalDocumentJson.SerializerOptions);
        }
        catch (JsonException)
        {
            return Fail("Journal document JSON is malformed.");
        }

        if (doc is null)
        {
            return Fail("Journal document JSON is required.");
        }

        if (doc.Version is not (1 or CurrentSchemaVersion))
        {
            return Fail($"Unsupported journal document version {doc.Version}. Expected {CurrentSchemaVersion}.");
        }

        doc = JournalDocumentUpgrade.ToCurrent(doc);

        var context = new JournalValidationContext(tripImageAttachmentIds, unlockedCountryCodes, existingStamps);
        var error = ValidateChapterFields(doc) ?? ValidatePages(doc.Pages, context);
        return error is null ? new JournalDocumentValidationResult(true, null, doc) : Fail(error);
    }

    private static string? ValidateChapterFields(JournalDocument doc)
    {
        if (doc.FillMode is null || !JournalFillModes.All.Contains(doc.FillMode))
        {
            return $"Unknown fillMode '{doc.FillMode}'.";
        }

        if (doc.RemovedDayKeys is null)
        {
            return "removedDayKeys is required.";
        }

        if (doc.RemovedDayKeys.Count > MaxGeneratedDayKeys)
        {
            return $"removedDayKeys exceeds the maximum of {MaxGeneratedDayKeys} entries.";
        }

        if (doc.RemovedDayKeys.Any(key => !Guid.TryParse(key, out _)))
        {
            return "removedDayKeys contains an invalid day id.";
        }

        if (doc.GeneratedDayKeys is null)
        {
            return "generatedDayKeys is required.";
        }

        if (doc.GeneratedDayKeys.Count > MaxGeneratedDayKeys)
        {
            return $"generatedDayKeys exceeds the maximum of {MaxGeneratedDayKeys} entries.";
        }

        if (doc.GeneratedDayKeys.Any(key => string.IsNullOrWhiteSpace(key) || JournalText.IsInvalid(key, MaxIdLength)))
        {
            return "generatedDayKeys contains an invalid key.";
        }

        if (doc.Pages is null)
        {
            return "pages is required.";
        }

        return doc.Pages.Count > MaxPages ? $"Journal chapter may contain at most {MaxPages} pages." : null;
    }

    private static string? ValidatePages(List<JournalPageDoc> pages, JournalValidationContext context)
    {
        var pageIds = new HashSet<string>(StringComparer.Ordinal);
        var elementIds = new HashSet<string>(StringComparer.Ordinal);

        for (var p = 0; p < pages.Count; p++)
        {
            var page = pages[p];
            if (page is null)
            {
                return $"Page at index {p} is null.";
            }

            if (string.IsNullOrWhiteSpace(page.Id) || JournalText.IsInvalid(page.Id, MaxIdLength))
            {
                return $"Page at index {p} has an invalid id.";
            }

            if (!pageIds.Add(page.Id))
            {
                return $"Duplicate page id '{page.Id}'.";
            }

            var error = ValidatePageFields(page) ?? ValidatePageElements(page, elementIds, context);
            if (error is not null)
            {
                return error;
            }
        }

        return null;
    }

    private static string? ValidatePageFields(JournalPageDoc page)
    {
        if (page.RetiredDay?.Date is { } retiredOn && !JournalDates.TryParse(retiredOn, out _))
        {
            return $"Page '{page.Id}' has an invalid retired day date.";
        }

        if (page.Kind is null || !JournalPageKinds.All.Contains(page.Kind))
        {
            return $"Page '{page.Id}' has an unknown kind '{page.Kind}'.";
        }

        if (page.ArrangedBy is null || !JournalArrangedBy.All.Contains(page.ArrangedBy))
        {
            return $"Page '{page.Id}' has an unknown arrangedBy '{page.ArrangedBy}'.";
        }

        if (JournalText.IsInvalid(page.LayoutId, MaxIdLength))
        {
            return $"Page '{page.Id}' has an invalid layoutId.";
        }

        if (page.DayId is not null && !Guid.TryParse(page.DayId, out _))
        {
            return $"Page '{page.Id}' has an invalid dayId.";
        }

        return page.DayNumber is <= 0 ? $"Page '{page.Id}' has an invalid dayNumber." : null;
    }

    private static string? ValidatePageElements(JournalPageDoc page, HashSet<string> elementIds, JournalValidationContext context)
    {
        if (page.Elements is null)
        {
            return $"Page '{page.Id}' must include an elements array.";
        }

        if (page.Elements.Count > MaxElementsPerPage)
        {
            return $"Page '{page.Id}' exceeds the maximum of {MaxElementsPerPage} elements.";
        }

        for (var e = 0; e < page.Elements.Count; e++)
        {
            var element = page.Elements[e];
            if (element is null)
            {
                return $"Page '{page.Id}' contains a null element at index {e}.";
            }

            var elementError = ValidateElement(element, elementIds, context);
            if (elementError is not null)
            {
                return elementError;
            }
        }

        return null;
    }

    internal static string? ValidateElement(
        JournalElementDoc element,
        HashSet<string> seenElementIds,
        JournalValidationContext context)
    {
        if (string.IsNullOrWhiteSpace(element.Id) || JournalText.IsInvalid(element.Id, MaxIdLength))
        {
            return "Element has an invalid id.";
        }

        if (!seenElementIds.Add(element.Id))
        {
            return $"Duplicate element id '{element.Id}'.";
        }

        if (JournalText.IsInvalid(element.SlotId, MaxIdLength))
        {
            return $"Element '{element.Id}' has an invalid slotId.";
        }

        var geometryError = ValidateGeometry(element);
        if (geometryError is not null)
        {
            return geometryError;
        }

        if (element.Type is null || !JournalElementRuleRegistry.Rules.TryGetValue(element.Type, out var rule))
        {
            return $"Element '{element.Id}' has an unknown type '{element.Type}'.";
        }

        if (rule.OnePerDay)
        {
            var dayKey = Guid.TryParse(element.DayId, out var dayId) ? dayId.ToString() : element.DayId;
            if (!context.SeenDayScoped.Add((element.Type, dayKey)))
            {
                return $"A journal chapter may contain at most 1 {element.Type} element per day and 1 without a day.";
            }
        }

        return rule.Validate(element, context);
    }

    private static string? ValidateGeometry(JournalElementDoc element)
    {
        if (!double.IsFinite(element.X) || !double.IsFinite(element.Y) ||
            !double.IsFinite(element.W) || !double.IsFinite(element.H))
        {
            return $"Element '{element.Id}' has non-finite geometry.";
        }

        if (element.W < MinElementSize || element.W > MaxElementWidth ||
            element.H < MinElementSize || element.H > MaxElementHeight)
        {
            return $"Element '{element.Id}' width must be between {MinElementSize} and {MaxElementWidth}, and height between {MinElementSize} and {MaxElementHeight}.";
        }

        var visibleW = Math.Min(element.X + element.W, 100.0) - Math.Max(element.X, 0.0);
        var visibleH = Math.Min(element.Y + element.H, 100.0) - Math.Max(element.Y, 0.0);
        var requiredVisibleW = Math.Min(element.W, 100.0) * MinVisibleFraction - BoundsEpsilon;
        var requiredVisibleH = Math.Min(element.H, 100.0) * MinVisibleFraction - BoundsEpsilon;

        if (visibleW < requiredVisibleW || visibleH < requiredVisibleH)
        {
            return $"Element '{element.Id}' is positioned outside reachable page bounds.";
        }

        if (!double.IsFinite(element.Rotation) || element.Rotation < MinRotation || element.Rotation > MaxRotation)
        {
            return $"Element '{element.Id}' rotation must be between {MinRotation} and {MaxRotation}.";
        }

        return element.ZIndex < MinZIndex || element.ZIndex > MaxZIndex
            ? $"Element '{element.Id}' zIndex must be between {MinZIndex} and {MaxZIndex}."
            : null;
    }

    private static JournalDocumentValidationResult Fail(string error) =>
        new(false, error, null);
}
