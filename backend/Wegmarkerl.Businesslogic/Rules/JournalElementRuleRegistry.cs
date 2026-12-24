namespace Wegmarkerl.Businesslogic.Rules;

public sealed class JournalValidationContext(
    IReadOnlySet<Guid> tripImageAttachmentIds,
    IReadOnlySet<string> unlockedCountryCodes,
    IReadOnlyDictionary<string, string?> existingStamps)
{
    public IReadOnlySet<Guid> TripImageAttachmentIds { get; } = tripImageAttachmentIds;
    public IReadOnlySet<string> UnlockedCountryCodes { get; } = unlockedCountryCodes;
    public IReadOnlyDictionary<string, string?> ExistingStamps { get; } = existingStamps;
    public HashSet<(string Type, string? DayId)> SeenDayScoped { get; } = [];
    public HashSet<string> SeenStampCountries { get; } = new(StringComparer.OrdinalIgnoreCase);
}

public sealed record JournalElementRuleDescriptor(
    string Type,
    bool OnePerDay,
    Func<JournalElementDoc, JournalValidationContext, string?> Validate);

public static class JournalElementRuleRegistry
{
    public const string LegacyStampKey = "__LEGACY__";
    public const int MaxChecklistItems = 12;
    public const int MaxChecklistItemLength = 120;

    public static readonly IReadOnlyDictionary<string, JournalElementRuleDescriptor> Rules =
        BuildDefaultRules();

    private static IReadOnlyDictionary<string, JournalElementRuleDescriptor> BuildDefaultRules()
    {
        var list = new JournalElementRuleDescriptor[]
        {
            new(JournalElementTypes.Map, OnePerDay: true, ValidateMap),
            new(JournalElementTypes.Stamp, OnePerDay: false, ValidateStamp),
            new(JournalElementTypes.Stops, OnePerDay: false, ValidateStops),
            new(JournalElementTypes.Gallery, OnePerDay: false, ValidateGallery),
            new(JournalElementTypes.Photo, OnePerDay: false, ValidatePhoto),
            new(JournalElementTypes.Note, OnePerDay: false, ValidateNote),
            new(JournalElementTypes.Sticker, OnePerDay: false, ValidateSticker),
            new(JournalElementTypes.Stats, OnePerDay: false, ValidateStats),
            new(JournalElementTypes.Quote, OnePerDay: false, ValidateQuote),
            new(JournalElementTypes.Ticket, OnePerDay: false, ValidateTicket),
            new(JournalElementTypes.Weather, OnePerDay: false, ValidateWeather),
            new(JournalElementTypes.Checklist, OnePerDay: false, ValidateChecklist),
            new(JournalElementTypes.LocationPin, OnePerDay: false, ValidateLocationPin),
            new(JournalElementTypes.Divider, OnePerDay: false, ValidateDivider),
            new(JournalElementTypes.PhotoStrip, OnePerDay: false, ValidatePhotoStrip)
        };

        return list.ToDictionary(rule => rule.Type, StringComparer.Ordinal);
    }

    // Optional fields restricted to a fixed set: absent is fine.
    private static string? UnknownValue(
        JournalElementDoc element,
        string label,
        string field,
        string? value,
        IReadOnlySet<string> allowed) =>
        value is null || allowed.Contains(value) ? null : $"{label} element '{element.Id}' has an invalid {field} '{value}'.";

    private static string? ValidateMap(JournalElementDoc element, JournalValidationContext context)
    {
        if (element.DayId is not null && !Guid.TryParse(element.DayId, out _))
        {
            return $"Map element '{element.Id}' has an invalid dayId.";
        }
        return UnknownValue(element, "Map", "style", element.Style, JournalDocumentValidator.AllowedMapStyles);
    }

    private static string? ValidateStamp(JournalElementDoc element, JournalValidationContext context)
    {
        string countryKey = LegacyStampKey;
        if (element.CountryCode is not null)
        {
            if (!CountryCode.TryParse(element.CountryCode, out var code))
            {
                return $"Stamp element '{element.Id}' has an invalid countryCode.";
            }
            countryKey = code;

            if (!IsGrandfatheredStamp(element.Id, countryKey, context) && !context.UnlockedCountryCodes.Contains(countryKey))
            {
                return $"Stamp element '{element.Id}' for country '{countryKey}' is not unlocked yet.";
            }
        }
        else if (!IsGrandfatheredStamp(element.Id, null, context))
        {
            return $"Stamp element '{element.Id}' requires a countryCode.";
        }

        if (!context.SeenStampCountries.Add(countryKey))
        {
            return $"Duplicate stamp for country '{countryKey}' in chapter.";
        }

        return UnknownValue(element, "Stamp", "stampStyle", element.StampStyle, JournalDocumentValidator.AllowedStampStyles)
            ?? UnknownValue(element, "Stamp", "inkColor", element.InkColor, JournalDocumentValidator.AllowedInkColors);
    }

    private static bool IsGrandfatheredStamp(string id, string? upperCountryCode, JournalValidationContext context) =>
        context.ExistingStamps.TryGetValue(id, out var stored) &&
        string.Equals(stored, upperCountryCode, StringComparison.OrdinalIgnoreCase);

    private static string? ValidateStops(JournalElementDoc element, JournalValidationContext _) =>
        ValidateScoped(element)
        ?? UnknownValue(element, "Stops", "layout", element.Layout, JournalDocumentValidator.AllowedStopsLayouts);

    private static string? ValidateGallery(JournalElementDoc element, JournalValidationContext _)
    {
        var error = ValidateScoped(element)
            ?? UnknownValue(element, "Gallery", "layout", element.Layout, JournalDocumentValidator.AllowedGalleryLayouts);
        if (error is not null) return error;
        if (element.Fits is { } fits &&
            (fits.Count > JournalPhotoFits.MaxPerGallery || fits.Any(f => !Guid.TryParse(f.Key, out Guid _) || !JournalPhotoFits.IsValid(f.Value))))
        {
            return $"Gallery element '{element.Id}' has invalid photo fits.";
        }
        return null;
    }

    private static string? ValidateScoped(JournalElementDoc element)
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

    private static string? ValidatePhoto(JournalElementDoc element, JournalValidationContext context)
    {
        if (string.IsNullOrWhiteSpace(element.AttachmentId) || !Guid.TryParse(element.AttachmentId, out var attId))
        {
            return $"Photo element '{element.Id}' has an invalid attachmentId.";
        }
        if (!context.TripImageAttachmentIds.Contains(attId))
        {
            return $"Photo element '{element.Id}' references an attachment that is not an image on this trip.";
        }
        if (string.IsNullOrWhiteSpace(element.Frame) || !JournalDocumentValidator.AllowedPhotoFrames.Contains(element.Frame))
        {
            return $"Photo element '{element.Id}' has an invalid frame '{element.Frame}'.";
        }
        if (element.Fit is not null && !JournalPhotoFits.IsValid(element.Fit))
        {
            return $"Photo element '{element.Id}' has an invalid fit.";
        }
        if (JournalText.IsInvalid(element.Caption, JournalDocumentValidator.MaxCaptionLength))
        {
            return $"Photo element '{element.Id}' caption exceeds {JournalDocumentValidator.MaxCaptionLength} characters or contains invalid characters.";
        }
        return null;
    }

    private static string? ValidateNote(JournalElementDoc element, JournalValidationContext _)
    {
        if (element.Text is null)
        {
            return $"Note element '{element.Id}' must include text.";
        }
        if (JournalText.IsInvalid(element.Text, JournalDocumentValidator.MaxNoteTextLength))
        {
            return $"Note element '{element.Id}' text exceeds {JournalDocumentValidator.MaxNoteTextLength} characters or contains invalid characters.";
        }
        if (JournalText.IsInvalid(element.Title, JournalDocumentValidator.MaxNoteTitleLength))
        {
            return $"Note element '{element.Id}' title exceeds {JournalDocumentValidator.MaxNoteTitleLength} characters or contains invalid characters.";
        }
        if (element.FontScale is not { } fontScale || !double.IsFinite(fontScale) ||
            fontScale < JournalDocumentValidator.MinFontScale || fontScale > JournalDocumentValidator.MaxFontScale)
        {
            return $"Note element '{element.Id}' fontScale must be between {JournalDocumentValidator.MinFontScale} and {JournalDocumentValidator.MaxFontScale}.";
        }
        return UnknownValue(element, "Note", "variant", element.Variant, JournalDocumentValidator.AllowedNoteVariants)
            ?? UnknownValue(element, "Note", "stickyColor", element.StickyColor, JournalDocumentValidator.AllowedStickyColors)
            ?? UnknownValue(element, "Note", "stickyDesign", element.StickyDesign, JournalCatalog.StickyDesigns)
            ?? UnknownValue(element, "Note", "fontFamily", element.FontFamily, JournalDocumentValidator.AllowedNoteFontFamilies);
    }

    private static string? ValidateSticker(JournalElementDoc element, JournalValidationContext _)
    {
        if (string.IsNullOrWhiteSpace(element.StickerId) || !JournalDocumentValidator.AllowedStickerIds.Contains(element.StickerId))
        {
            return $"Sticker element '{element.Id}' has an unsupported stickerId '{element.StickerId}'.";
        }
        return UnknownValue(element, "Sticker", "colorVariant", element.ColorVariant, JournalDocumentValidator.AllowedStickerColorVariants);
    }

    private static string? ValidateStats(JournalElementDoc element, JournalValidationContext _)
    {
        var styleError = UnknownValue(element, "Stats", "style", element.Style, JournalDocumentValidator.AllowedStatsStyles);
        if (styleError is not null) return styleError;
        if (element.DistanceUnit is not null && element.DistanceUnit is not ("km" or "mi"))
        {
            return $"Stats element '{element.Id}' has an invalid distanceUnit '{element.DistanceUnit}'.";
        }
        if (JournalText.IsInvalid(element.Title, JournalFieldLimits.TitleLength) || JournalText.IsInvalid(element.HighlightLabel, JournalFieldLimits.HighlightLabelLength))
        {
            return $"Stats element '{element.Id}' contains an overlong or invalid field.";
        }
        return null;
    }

    private static string? ValidateQuote(JournalElementDoc element, JournalValidationContext _)
    {
        if (JournalText.IsInvalid(element.Text, JournalFieldLimits.QuoteLength) || JournalText.IsInvalid(element.Attribution, JournalFieldLimits.AttributionLength))
        {
            return $"Quote element '{element.Id}' contains an overlong or invalid field.";
        }
        return UnknownValue(element, "Quote", "style", element.Style, JournalDocumentValidator.AllowedQuoteStyles);
    }

    private static string? ValidateTicket(JournalElementDoc element, JournalValidationContext _)
    {
        var modeError = UnknownValue(element, "Ticket", "mode", element.Mode, JournalDocumentValidator.AllowedTicketModes);
        if (modeError is not null) return modeError;
        if (element.DayId is not null && !Guid.TryParse(element.DayId, out Guid _))
        {
            return $"Ticket element '{element.Id}' has an invalid dayId '{element.DayId}'.";
        }

        if (JournalText.IsInvalid(element.OriginCode, JournalFieldLimits.CodeLength) ||
            JournalText.IsInvalid(element.DestinationCode, JournalFieldLimits.CodeLength) ||
            JournalText.IsInvalid(element.FromCode, JournalFieldLimits.CodeLength) ||
            JournalText.IsInvalid(element.ToCode, JournalFieldLimits.CodeLength) ||
            JournalText.IsInvalid(element.OriginLabel, JournalFieldLimits.LabelLength) ||
            JournalText.IsInvalid(element.DestinationLabel, JournalFieldLimits.LabelLength) ||
            JournalText.IsInvalid(element.FromLabel, JournalFieldLimits.LabelLength) ||
            JournalText.IsInvalid(element.ToLabel, JournalFieldLimits.LabelLength) ||
            JournalText.IsInvalid(element.Carrier, JournalFieldLimits.LabelLength) ||
            JournalText.IsInvalid(element.LineNumber, JournalFieldLimits.LineLength) ||
            JournalText.IsInvalid(element.LineRef, JournalFieldLimits.LineLength) ||
            JournalText.IsInvalid(element.DateLabel, JournalFieldLimits.DateLabelLength) ||
            JournalText.IsInvalid(element.TimeLabel, JournalFieldLimits.TimeLength) ||
            JournalText.IsInvalid(element.BookingRef, JournalFieldLimits.BookingRefLength))
        {
            return $"Ticket element '{element.Id}' contains an overlong or invalid field.";
        }
        return null;
    }

    private static string? ValidateWeather(JournalElementDoc element, JournalValidationContext _)
    {
        var error = UnknownValue(element, "Weather", "condition", element.Condition, JournalDocumentValidator.AllowedWeatherConditions)
            ?? TemperatureError(element, "tempHighC", element.TempHighC)
            ?? TemperatureError(element, "tempLowC", element.TempLowC);
        if (error is not null) return error;
        if (element.Unit is not null && element.Unit is not ("C" or "F"))
        {
            return $"Weather element '{element.Id}' has an invalid unit '{element.Unit}'.";
        }
        if (JournalText.IsInvalid(element.LocationLabel, JournalFieldLimits.LabelLength) || JournalText.IsInvalid(element.DateLabel, JournalFieldLimits.DateLabelLength) || JournalText.IsInvalid(element.Caption, JournalFieldLimits.WeatherCaptionLength))
        {
            return $"Weather element '{element.Id}' contains an overlong or invalid field.";
        }
        return null;
    }

    private static string? TemperatureError(JournalElementDoc element, string field, double? celsius) =>
        celsius is { } value && (!double.IsFinite(value) || value < JournalFieldLimits.MinTempC || value > JournalFieldLimits.MaxTempC)
            ? $"Weather element '{element.Id}' {field} must be between {JournalFieldLimits.MinTempC} and {JournalFieldLimits.MaxTempC}."
            : null;

    private static string? ValidateChecklist(JournalElementDoc element, JournalValidationContext _)
    {
        if (JournalText.IsInvalid(element.Title, JournalFieldLimits.TitleLength))
        {
            return $"Checklist element '{element.Id}' title is invalid.";
        }
        return UnknownValue(element, "Checklist", "tint", element.Tint, JournalDocumentValidator.AllowedStickyColors)
            ?? ValidateChecklistItems(element);
    }

    private static string? ValidateChecklistItems(JournalElementDoc element)
    {
        if (element.Items is null) return null;
        if (element.Items.Count > MaxChecklistItems)
        {
            return $"Checklist element '{element.Id}' exceeds {MaxChecklistItems} items.";
        }
        return element.Items.Any(item => item is null || JournalText.IsInvalid(item.Text, MaxChecklistItemLength))
            ? $"Checklist element '{element.Id}' contains an invalid item."
            : null;
    }

    private static string? ValidateLocationPin(JournalElementDoc element, JournalValidationContext _)
    {
        if (JournalText.IsInvalid(element.Label, JournalFieldLimits.LabelLength) || JournalText.IsInvalid(element.Coordinates, JournalFieldLimits.LabelLength) || JournalText.IsInvalid(element.ElevationLabel, JournalFieldLimits.ElevationLength))
        {
            return $"Location pin element '{element.Id}' contains an overlong or invalid field.";
        }
        return UnknownValue(element, "Location pin", "style", element.Style, JournalDocumentValidator.AllowedLocationPinStyles);
    }

    private static string? ValidateDivider(JournalElementDoc element, JournalValidationContext _)
    {
        if (JournalText.IsInvalid(element.Label, JournalFieldLimits.DividerLabelLength))
        {
            return $"Divider element '{element.Id}' label is invalid.";
        }
        return UnknownValue(element, "Divider", "style", element.Style, JournalDocumentValidator.AllowedDividerStyles)
            ?? UnknownValue(element, "Divider", "inkColor", element.InkColor, JournalDocumentValidator.AllowedInkColors);
    }

    private static string? ValidatePhotoStrip(JournalElementDoc element, JournalValidationContext context)
    {
        var styleError = UnknownValue(element, "Photo strip", "stripStyle", element.StripStyle, JournalDocumentValidator.AllowedPhotoStripStyles);
        if (styleError is not null) return styleError;
        if (JournalText.IsInvalid(element.Caption, JournalDocumentValidator.MaxCaptionLength))
        {
            return $"Photo strip element '{element.Id}' caption is invalid.";
        }
        if (element.AttachmentIds is not null)
        {
            if (element.AttachmentIds.Count > JournalFieldLimits.MaxStripPhotos)
            {
                return $"Photo strip element '{element.Id}' may contain at most {JournalFieldLimits.MaxStripPhotos} photos.";
            }
            foreach (var rawAttId in element.AttachmentIds)
            {
                if (string.IsNullOrWhiteSpace(rawAttId) || !Guid.TryParse(rawAttId, out var attId) || !context.TripImageAttachmentIds.Contains(attId))
                {
                    return $"Photo strip element '{element.Id}' references an invalid trip image.";
                }
            }
        }
        return null;
    }
}
