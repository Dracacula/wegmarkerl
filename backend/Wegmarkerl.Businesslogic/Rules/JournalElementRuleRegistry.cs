namespace Wegmarkerl.Businesslogic.Rules;

public enum ElementUniquenessScope
{
    None,
    /// <summary>At most one element per dayId, and at most one without a dayId (the chapter-wide one).</summary>
    PerDay,
    PerCountry
}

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
    ElementUniquenessScope Uniqueness,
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
            new("map", ElementUniquenessScope.PerDay, ValidateMap),
            new("stamp", ElementUniquenessScope.PerCountry, ValidateStamp),
            new("stops", ElementUniquenessScope.None, ValidateStops),
            new("gallery", ElementUniquenessScope.None, ValidateGallery),
            new("photo", ElementUniquenessScope.None, ValidatePhoto),
            new("note", ElementUniquenessScope.None, ValidateNote),
            new("sticker", ElementUniquenessScope.None, ValidateSticker),
            new("stats", ElementUniquenessScope.None, ValidateStats),
            new("quote", ElementUniquenessScope.None, ValidateQuote),
            new("ticket", ElementUniquenessScope.None, ValidateTicket),
            new("weather", ElementUniquenessScope.None, ValidateWeather),
            new("checklist", ElementUniquenessScope.None, ValidateChecklist),
            new("location-pin", ElementUniquenessScope.None, ValidateLocationPin),
            new("divider", ElementUniquenessScope.None, ValidateDivider),
            new("photo-strip", ElementUniquenessScope.None, ValidatePhotoStrip)
        };

        return list.ToDictionary(rule => rule.Type, StringComparer.Ordinal);
    }

    private static string? ValidateMap(JournalElementDoc element, JournalValidationContext context)
    {
        if (element.DayId is not null && !Guid.TryParse(element.DayId, out _))
        {
            return $"Map element '{element.Id}' has an invalid dayId.";
        }
        if (element.Style is not null && !JournalDocumentValidator.AllowedMapStyles.Contains(element.Style))
        {
            return $"Map element '{element.Id}' has an invalid style '{element.Style}'.";
        }
        return null;
    }

    private static string? ValidateStamp(JournalElementDoc element, JournalValidationContext context)
    {
        string countryKey = LegacyStampKey;
        if (element.CountryCode is not null)
        {
            var code = element.CountryCode.Trim();
            if (code.Length != 2 || !char.IsAsciiLetter(code[0]) || !char.IsAsciiLetter(code[1]))
            {
                return $"Stamp element '{element.Id}' has an invalid countryCode.";
            }
            countryKey = code.ToUpperInvariant();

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

        if (element.StampStyle is not null && !JournalDocumentValidator.AllowedStampStyles.Contains(element.StampStyle))
        {
            return $"Stamp element '{element.Id}' has an invalid stampStyle '{element.StampStyle}'.";
        }

        if (element.InkColor is not null && !JournalDocumentValidator.AllowedInkColors.Contains(element.InkColor))
        {
            return $"Stamp element '{element.Id}' has an invalid inkColor '{element.InkColor}'.";
        }

        return null;
    }

    private static bool IsGrandfatheredStamp(string id, string? upperCountryCode, JournalValidationContext context) =>
        context.ExistingStamps.TryGetValue(id, out var stored) &&
        string.Equals(stored, upperCountryCode, StringComparison.OrdinalIgnoreCase);

    private static string? ValidateStops(JournalElementDoc element, JournalValidationContext _)
    {
        var scopedError = ValidateScoped(element);
        if (scopedError is not null) return scopedError;
        if (element.Layout is not null && !JournalDocumentValidator.AllowedStopsLayouts.Contains(element.Layout))
        {
            return $"Stops element '{element.Id}' has an invalid layout '{element.Layout}'.";
        }
        return null;
    }

    private static string? ValidateGallery(JournalElementDoc element, JournalValidationContext _)
    {
        var scopedError = ValidateScoped(element);
        if (scopedError is not null) return scopedError;
        if (element.Layout is not null && !JournalDocumentValidator.AllowedGalleryLayouts.Contains(element.Layout))
        {
            return $"Gallery element '{element.Id}' has an invalid layout '{element.Layout}'.";
        }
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
        if (element.Variant is not null && !JournalDocumentValidator.AllowedNoteVariants.Contains(element.Variant))
        {
            return $"Note element '{element.Id}' has an invalid variant '{element.Variant}'.";
        }
        if (element.StickyColor is not null && !JournalDocumentValidator.AllowedStickyColors.Contains(element.StickyColor))
        {
            return $"Note element '{element.Id}' has an invalid stickyColor '{element.StickyColor}'.";
        }
        if (element.StickyDesign is not null && !JournalCatalog.StickyDesigns.Contains(element.StickyDesign))
        {
            return $"Note element '{element.Id}' has an invalid stickyDesign '{element.StickyDesign}'.";
        }
        if (element.FontFamily is not null && !JournalDocumentValidator.AllowedNoteFontFamilies.Contains(element.FontFamily))
        {
            return $"Note element '{element.Id}' has an invalid fontFamily '{element.FontFamily}'.";
        }
        return null;
    }

    private static string? ValidateSticker(JournalElementDoc element, JournalValidationContext _)
    {
        if (string.IsNullOrWhiteSpace(element.StickerId) || !JournalDocumentValidator.AllowedStickerIds.Contains(element.StickerId))
        {
            return $"Sticker element '{element.Id}' has an unsupported stickerId '{element.StickerId}'.";
        }
        if (element.ColorVariant is not null && !JournalDocumentValidator.AllowedStickerColorVariants.Contains(element.ColorVariant))
        {
            return $"Sticker element '{element.Id}' has an invalid colorVariant '{element.ColorVariant}'.";
        }
        return null;
    }

    private static string? ValidateStats(JournalElementDoc element, JournalValidationContext _)
    {
        if (element.Style is not null && !JournalDocumentValidator.AllowedStatsStyles.Contains(element.Style))
        {
            return $"Stats element '{element.Id}' has an invalid style '{element.Style}'.";
        }
        if (element.DistanceUnit is not null && element.DistanceUnit is not ("km" or "mi"))
        {
            return $"Stats element '{element.Id}' has an invalid distanceUnit '{element.DistanceUnit}'.";
        }
        if (JournalText.IsInvalid(element.Title, 80) || JournalText.IsInvalid(element.HighlightLabel, 80))
        {
            return $"Stats element '{element.Id}' contains an overlong or invalid field.";
        }
        return null;
    }

    private static string? ValidateQuote(JournalElementDoc element, JournalValidationContext _)
    {
        if (JournalText.IsInvalid(element.Text, 420) || JournalText.IsInvalid(element.Attribution, 90))
        {
            return $"Quote element '{element.Id}' contains an overlong or invalid field.";
        }
        if (element.Style is not null && !JournalDocumentValidator.AllowedQuoteStyles.Contains(element.Style))
        {
            return $"Quote element '{element.Id}' has an invalid style '{element.Style}'.";
        }
        return null;
    }

    private static string? ValidateTicket(JournalElementDoc element, JournalValidationContext _)
    {
        if (element.Mode is not null && !JournalDocumentValidator.AllowedTicketModes.Contains(element.Mode))
        {
            return $"Ticket element '{element.Id}' has an invalid mode '{element.Mode}'.";
        }
        if (JournalText.IsInvalid(element.OriginCode, 12) ||
            JournalText.IsInvalid(element.DestinationCode, 12) ||
            JournalText.IsInvalid(element.FromCode, 12) ||
            JournalText.IsInvalid(element.ToCode, 12) ||
            JournalText.IsInvalid(element.OriginLabel, JournalFieldLimits.LabelLength) ||
            JournalText.IsInvalid(element.DestinationLabel, JournalFieldLimits.LabelLength) ||
            JournalText.IsInvalid(element.FromLabel, JournalFieldLimits.LabelLength) ||
            JournalText.IsInvalid(element.ToLabel, JournalFieldLimits.LabelLength) ||
            JournalText.IsInvalid(element.Carrier, JournalFieldLimits.LabelLength) ||
            JournalText.IsInvalid(element.LineNumber, JournalFieldLimits.LineLength) ||
            JournalText.IsInvalid(element.LineRef, JournalFieldLimits.LineLength) ||
            JournalText.IsInvalid(element.DateLabel, 40) ||
            JournalText.IsInvalid(element.TimeLabel, JournalFieldLimits.TimeLength) ||
            JournalText.IsInvalid(element.BookingRef, 32))
        {
            return $"Ticket element '{element.Id}' contains an overlong or invalid field.";
        }
        return null;
    }

    private static string? ValidateWeather(JournalElementDoc element, JournalValidationContext _)
    {
        if (element.Condition is not null && !JournalDocumentValidator.AllowedWeatherConditions.Contains(element.Condition))
        {
            return $"Weather element '{element.Id}' has an invalid condition '{element.Condition}'.";
        }
        if (element.TempHighC is { } high && (!double.IsFinite(high) || high < JournalFieldLimits.MinTempC || high > JournalFieldLimits.MaxTempC))
        {
            return $"Weather element '{element.Id}' tempHighC must be between {JournalFieldLimits.MinTempC} and {JournalFieldLimits.MaxTempC}.";
        }
        if (element.TempLowC is { } low && (!double.IsFinite(low) || low < JournalFieldLimits.MinTempC || low > JournalFieldLimits.MaxTempC))
        {
            return $"Weather element '{element.Id}' tempLowC must be between {JournalFieldLimits.MinTempC} and {JournalFieldLimits.MaxTempC}.";
        }
        if (element.Unit is not null && element.Unit is not ("C" or "F"))
        {
            return $"Weather element '{element.Id}' has an invalid unit '{element.Unit}'.";
        }
        if (JournalText.IsInvalid(element.LocationLabel, JournalFieldLimits.LabelLength) || JournalText.IsInvalid(element.DateLabel, 40) || JournalText.IsInvalid(element.Caption, 80))
        {
            return $"Weather element '{element.Id}' contains an overlong or invalid field.";
        }
        return null;
    }

    private static string? ValidateChecklist(JournalElementDoc element, JournalValidationContext _)
    {
        if (JournalText.IsInvalid(element.Title, 80))
        {
            return $"Checklist element '{element.Id}' title is invalid.";
        }
        if (element.Tint is not null && !JournalDocumentValidator.AllowedStickyColors.Contains(element.Tint))
        {
            return $"Checklist element '{element.Id}' has an invalid tint '{element.Tint}'.";
        }
        if (element.Items is not null)
        {
            if (element.Items.Count > MaxChecklistItems)
            {
                return $"Checklist element '{element.Id}' exceeds {MaxChecklistItems} items.";
            }
            foreach (var item in element.Items)
            {
                if (item is null || JournalText.IsInvalid(item.Text, MaxChecklistItemLength))
                {
                    return $"Checklist element '{element.Id}' contains an invalid item.";
                }
            }
        }
        return null;
    }

    private static string? ValidateLocationPin(JournalElementDoc element, JournalValidationContext _)
    {
        if (JournalText.IsInvalid(element.Label, JournalFieldLimits.LabelLength) || JournalText.IsInvalid(element.Coordinates, JournalFieldLimits.LabelLength) || JournalText.IsInvalid(element.ElevationLabel, 32))
        {
            return $"Location pin element '{element.Id}' contains an overlong or invalid field.";
        }
        if (element.Style is not null && !JournalDocumentValidator.AllowedLocationPinStyles.Contains(element.Style))
        {
            return $"Location pin element '{element.Id}' has an invalid style '{element.Style}'.";
        }
        return null;
    }

    private static string? ValidateDivider(JournalElementDoc element, JournalValidationContext _)
    {
        if (JournalText.IsInvalid(element.Label, 80))
        {
            return $"Divider element '{element.Id}' label is invalid.";
        }
        if (element.Style is not null && !JournalDocumentValidator.AllowedDividerStyles.Contains(element.Style))
        {
            return $"Divider element '{element.Id}' has an invalid style '{element.Style}'.";
        }
        if (element.InkColor is not null && !JournalDocumentValidator.AllowedInkColors.Contains(element.InkColor))
        {
            return $"Divider element '{element.Id}' has an invalid inkColor '{element.InkColor}'.";
        }
        return null;
    }

    private static string? ValidatePhotoStrip(JournalElementDoc element, JournalValidationContext context)
    {
        if (element.StripStyle is not null && !JournalDocumentValidator.AllowedPhotoStripStyles.Contains(element.StripStyle))
        {
            return $"Photo strip element '{element.Id}' has an invalid stripStyle '{element.StripStyle}'.";
        }
        if (JournalText.IsInvalid(element.Caption, JournalDocumentValidator.MaxCaptionLength))
        {
            return $"Photo strip element '{element.Id}' caption is invalid.";
        }
        if (element.AttachmentIds is not null)
        {
            if (element.AttachmentIds.Count > 3)
            {
                return $"Photo strip element '{element.Id}' may contain at most 3 photos.";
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
