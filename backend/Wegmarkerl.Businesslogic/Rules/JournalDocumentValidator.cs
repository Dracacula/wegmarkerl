using System.Text;
using System.Text.Json;
using Wegmarkerl.Businesslogic.Helpers;

namespace Wegmarkerl.Businesslogic.Rules;

public sealed record JournalDocumentValidationResult(
    bool IsValid,
    string? Error,
    JournalDocumentV1? Document);

/// <summary>
/// Pure validator for version-1 scrapbook JournalChapter DocumentJson payloads.
/// Enforces schema, size, page/element caps, normalized geometry reachability,
/// fontScale bounds, sticker allowlist, and trip-owned Image attachment IDs.
/// </summary>
public static class JournalDocumentValidator
{
    public const int CurrentSchemaVersion = 1;
    public const int MaxDocumentUtf8Bytes = 512 * 1024;
    public const int MaxPages = 60;
    public const int MaxElementsPerPage = 40;
    public const int MaxGeneratedDayKeys = 500;
    public const int MaxIdLength = 64;
    public const int MaxNoteTextLength = 4000;
    public const int MaxNoteTitleLength = 120;
    public const int MaxCaptionLength = 200;
    public const double MinFontScale = 0.65;
    public const double MaxFontScale = 1.85;
    public const double MinElementSize = 2.0;
    public const double MaxElementSize = 110.0;
    public const double MaxElementWidth = 196.0;
    public const double MaxElementHeight = 110.0;
    public const double MinVisibleFraction = 0.12;
    public const double MinRotation = -180.0;
    public const double MaxRotation = 180.0;
    public const int MinZIndex = 0;
    public const int MaxZIndex = 10_000;
    public const int MaxCoverTitleLength = 80;
    public const int MaxCoverSubtitleLength = 80;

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
        "sticky"
    };

    public static readonly IReadOnlySet<string> AllowedStickyColors = new HashSet<string>(StringComparer.Ordinal)
    {
        "yellow",
        "sage",
        "rose",
        "sky"
    };

    public static readonly IReadOnlySet<string> AllowedCoverColors = new HashSet<string>(StringComparer.Ordinal)
    {
        "forest",
        "burgundy",
        "navy",
        "linen"
    };

    public static readonly IReadOnlySet<string> AllowedCoverEmblems = new HashSet<string>(StringComparer.Ordinal)
    {
        "compass",
        "globe",
        "anchor",
        "mountains",
        "sailboat"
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
        "clean"
    };

    public static readonly IReadOnlySet<string> AllowedMapStyles = new HashSet<string>(StringComparer.Ordinal)
    {
        "taped",
        "clean"
    };

    public static JournalDocumentV1 ValidateOrThrow(
        string? documentJson,
        IReadOnlySet<Guid> tripImageAttachmentIds)
    {
        var result = Validate(documentJson, tripImageAttachmentIds);
        if (!result.IsValid || result.Document is null)
        {
            throw new ValidationException(result.Error ?? "Invalid journal document.");
        }

        return result.Document;
    }

    public static JournalDocumentValidationResult Validate(
        string? documentJson,
        IReadOnlySet<Guid> tripImageAttachmentIds)
    {
        if (string.IsNullOrWhiteSpace(documentJson))
        {
            return Fail("Journal document JSON is required.");
        }

        if (documentJson.Contains('\0'))
        {
            return Fail("Journal document JSON contains invalid characters.");
        }

        if (Encoding.UTF8.GetByteCount(documentJson) > MaxDocumentUtf8Bytes)
        {
            return Fail($"Journal document exceeds the maximum size of {MaxDocumentUtf8Bytes} bytes.");
        }

        JournalDocumentV1? doc;
        try
        {
            doc = JsonSerializer.Deserialize<JournalDocumentV1>(documentJson, JournalDocumentJson.SerializerOptions);
        }
        catch (JsonException)
        {
            return Fail("Journal document JSON is malformed.");
        }

        if (doc is null)
        {
            return Fail("Journal document JSON is required.");
        }

        if (doc.Version != CurrentSchemaVersion)
        {
            return Fail($"Unsupported journal document version {doc.Version}. Expected {CurrentSchemaVersion}.");
        }

        if (doc.GeneratedDayKeys is null)
        {
            return Fail("generatedDayKeys is required.");
        }

        if (doc.GeneratedDayKeys.Count > MaxGeneratedDayKeys)
        {
            return Fail($"generatedDayKeys exceeds the maximum of {MaxGeneratedDayKeys} entries.");
        }

        foreach (var key in doc.GeneratedDayKeys)
        {
            if (string.IsNullOrWhiteSpace(key) || key.Length > MaxIdLength || key.Contains('\0'))
            {
                return Fail("generatedDayKeys contains an invalid key.");
            }
        }

        if (doc.Pages is null)
        {
            return Fail("pages is required.");
        }

        if (doc.Pages.Count > MaxPages)
        {
            return Fail($"Journal chapter may contain at most {MaxPages} pages.");
        }

        var pageIds = new HashSet<string>(StringComparer.Ordinal);
        var elementIds = new HashSet<string>(StringComparer.Ordinal);
        var mapCount = 0;
        var stampCount = 0;

        for (var p = 0; p < doc.Pages.Count; p++)
        {
            var page = doc.Pages[p];
            if (page is null)
            {
                return Fail($"Page at index {p} is null.");
            }

            if (string.IsNullOrWhiteSpace(page.Id) || page.Id.Length > MaxIdLength || page.Id.Contains('\0'))
            {
                return Fail($"Page at index {p} has an invalid id.");
            }

            if (!pageIds.Add(page.Id))
            {
                return Fail($"Duplicate page id '{page.Id}'.");
            }

            if (page.DayId is not null && !Guid.TryParse(page.DayId, out _))
            {
                return Fail($"Page '{page.Id}' has an invalid dayId.");
            }

            if (page.DayNumber is <= 0)
            {
                return Fail($"Page '{page.Id}' has an invalid dayNumber.");
            }

            if (page.Elements is null)
            {
                return Fail($"Page '{page.Id}' must include an elements array.");
            }

            if (page.Elements.Count > MaxElementsPerPage)
            {
                return Fail($"Page '{page.Id}' exceeds the maximum of {MaxElementsPerPage} elements.");
            }

            for (var e = 0; e < page.Elements.Count; e++)
            {
                var element = page.Elements[e];
                if (element is null)
                {
                    return Fail($"Page '{page.Id}' contains a null element at index {e}.");
                }

                var elementError = ValidateElement(element, elementIds, tripImageAttachmentIds, ref mapCount, ref stampCount);
                if (elementError is not null)
                {
                    return Fail(elementError);
                }
            }
        }

        if (mapCount > 1)
        {
            return Fail("A journal chapter may contain at most 1 map element.");
        }

        if (stampCount > 1)
        {
            return Fail("A journal chapter may contain at most 1 stamp element.");
        }

        return new JournalDocumentValidationResult(true, null, doc);
    }

    private static string? ValidateElement(
        JournalElementDoc element,
        HashSet<string> seenElementIds,
        IReadOnlySet<Guid> tripImageAttachmentIds,
        ref int mapCount,
        ref int stampCount)
    {
        if (string.IsNullOrWhiteSpace(element.Id) || element.Id.Length > MaxIdLength || element.Id.Contains('\0'))
        {
            return "Element has an invalid id.";
        }

        if (!seenElementIds.Add(element.Id))
        {
            return $"Duplicate element id '{element.Id}'.";
        }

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

        if (element.ZIndex < MinZIndex || element.ZIndex > MaxZIndex)
        {
            return $"Element '{element.Id}' zIndex must be between {MinZIndex} and {MaxZIndex}.";
        }

        switch (element.Type)
        {
            case "map":
                mapCount++;
                if (element.Style is not null && !AllowedMapStyles.Contains(element.Style))
                {
                    return $"Map element '{element.Id}' has an invalid style '{element.Style}'.";
                }
                return null;

            case "stamp":
                stampCount++;
                if (element.CountryCode is not null)
                {
                    var code = element.CountryCode.Trim();
                    if (code.Length != 2 || !char.IsAsciiLetter(code[0]) || !char.IsAsciiLetter(code[1]))
                    {
                        return $"Stamp element '{element.Id}' has an invalid countryCode.";
                    }
                }
                return null;

            case "stops":
            case "gallery":
                return ValidateScopedElement(element);

            case "photo":
                if (string.IsNullOrWhiteSpace(element.AttachmentId) || !Guid.TryParse(element.AttachmentId, out var attId))
                {
                    return $"Photo element '{element.Id}' has an invalid attachmentId.";
                }
                if (!tripImageAttachmentIds.Contains(attId))
                {
                    return $"Photo element '{element.Id}' references an attachment that is not an image on this trip.";
                }
                if (string.IsNullOrWhiteSpace(element.Frame) || !AllowedPhotoFrames.Contains(element.Frame))
                {
                    return $"Photo element '{element.Id}' has an invalid frame '{element.Frame}'.";
                }
                if (element.Caption is not null && (element.Caption.Length > MaxCaptionLength || element.Caption.Contains('\0')))
                {
                    return $"Photo element '{element.Id}' caption exceeds {MaxCaptionLength} characters or contains invalid characters.";
                }
                return null;

            case "note":
                if (element.Text is null)
                {
                    return $"Note element '{element.Id}' must include text.";
                }
                if (element.Text.Length > MaxNoteTextLength || element.Text.Contains('\0'))
                {
                    return $"Note element '{element.Id}' text exceeds {MaxNoteTextLength} characters or contains invalid characters.";
                }
                if (element.Title is not null && (element.Title.Length > MaxNoteTitleLength || element.Title.Contains('\0')))
                {
                    return $"Note element '{element.Id}' title exceeds {MaxNoteTitleLength} characters or contains invalid characters.";
                }
                if (element.FontScale is not { } fontScale || !double.IsFinite(fontScale) ||
                    fontScale < MinFontScale || fontScale > MaxFontScale)
                {
                    return $"Note element '{element.Id}' fontScale must be between {MinFontScale} and {MaxFontScale}.";
                }
                if (element.Variant is not null && !AllowedNoteVariants.Contains(element.Variant))
                {
                    return $"Note element '{element.Id}' has an invalid variant '{element.Variant}'.";
                }
                if (element.StickyColor is not null && !AllowedStickyColors.Contains(element.StickyColor))
                {
                    return $"Note element '{element.Id}' has an invalid stickyColor '{element.StickyColor}'.";
                }
                return null;

            case "sticker":
                if (string.IsNullOrWhiteSpace(element.StickerId) || !AllowedStickerIds.Contains(element.StickerId))
                {
                    return $"Sticker element '{element.Id}' has an unsupported stickerId '{element.StickerId}'.";
                }
                if (element.ColorVariant is not null && !AllowedStickerColorVariants.Contains(element.ColorVariant))
                {
                    return $"Sticker element '{element.Id}' has an invalid colorVariant '{element.ColorVariant}'.";
                }
                return null;

            default:
                return $"Element '{element.Id}' has an unknown type '{element.Type}'.";
        }
    }

    private static string? ValidateScopedElement(JournalElementDoc element)
    {
        if (element.Scope is not ("all" or "day"))
        {
            return $"Element '{element.Id}' has an invalid scope '{element.Scope}'.";
        }

        if (element.DayId is not null && !Guid.TryParse(element.DayId, out _))
        {
            return $"Element '{element.Id}' has an invalid dayId.";
        }

        if (element.DayNumber is <= 0)
        {
            return $"Element '{element.Id}' has an invalid dayNumber.";
        }

        if (element.Scope == "day" && element.DayId is null && element.DayNumber is null)
        {
            return $"Day-scoped element '{element.Id}' must specify dayId or dayNumber.";
        }

        return null;
    }

    private static JournalDocumentValidationResult Fail(string error) =>
        new(false, error, null);
}
