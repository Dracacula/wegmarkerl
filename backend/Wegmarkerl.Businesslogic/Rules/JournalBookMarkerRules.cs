namespace Wegmarkerl.Businesslogic.Rules;

/// <summary>Limits and shape rules of the markers layer. Fields that do not belong to a kind must be null: they are rejected, never dropped.</summary>
public static class JournalBookMarkerRules
{
    private const double Epsilon = 1e-9;
    private const int MaxTabTextLength = 80;

    public static string? Validate(IReadOnlyList<JournalMarkerDoc> markers)
    {
        var limits = JournalCatalog.Markers;
        if (markers.Count > limits.Max)
        {
            return $"A book may hold at most {limits.Max} markers.";
        }

        var seen = new HashSet<string>(StringComparer.Ordinal);
        foreach (var marker in markers)
        {
            if (marker is null)
            {
                return "Markers contain a null entry.";
            }

            if (string.IsNullOrWhiteSpace(marker.Id) || marker.Id.Length > JournalDocumentValidator.MaxIdLength || marker.Id.Contains('\0'))
            {
                return "Marker id is required and at most 64 characters.";
            }

            if (!seen.Add(marker.Id))
            {
                return $"Duplicate marker id '{marker.Id}'.";
            }

            var error = ValidateMarker(marker, limits);
            if (error is not null)
            {
                return $"Marker '{marker.Id}': {error}";
            }
        }

        return null;
    }

    private static string? ValidateMarker(JournalMarkerDoc marker, JournalMarkerLimits limits)
    {
        if (!JournalCatalog.MarkerKinds.Contains(marker.Kind ?? string.Empty))
        {
            return $"unsupported kind '{marker.Kind}'.";
        }

        var anchorError = ValidateAnchor(marker);
        if (anchorError is not null)
        {
            return anchorError;
        }

        return marker.Kind == JournalMarkerKinds.Sticky ? ValidateSticky(marker, limits) : ValidateEdgeMarker(marker);
    }

    private static string? ValidateAnchor(JournalMarkerDoc marker)
    {
        var anchor = marker.Anchor;
        if (anchor is null)
        {
            return "an anchor is required.";
        }

        var hasChapter = anchor.ChapterTripId is not null;
        var hasFront = anchor.FrontMatter is not null;
        if (hasChapter == hasFront)
        {
            return "the anchor needs exactly one of a chapter or a front-matter leaf.";
        }

        if (hasFront)
        {
            if (anchor.PageId is not null)
            {
                return "a front-matter anchor has no page.";
            }

            return JournalCatalog.MarkerFrontMatter.Contains(anchor.FrontMatter!) ? null : $"unsupported front matter '{anchor.FrontMatter}'.";
        }

        if (!Guid.TryParse(anchor.ChapterTripId, out _))
        {
            return "the chapter anchor must be a trip id.";
        }

        if (anchor.PageId is not null
            && (anchor.PageId.Length == 0 || anchor.PageId.Length > JournalDocumentValidator.MaxIdLength || anchor.PageId.Contains('\0')))
        {
            return "the anchor page id must be 1 to 64 characters.";
        }

        return anchor.PageId is null && marker.Kind != JournalMarkerKinds.Tab ? "this kind needs a page." : null;
    }

    private static string? ValidateEdgeMarker(JournalMarkerDoc marker)
    {
        if (marker.X is not null || marker.Y is not null || marker.W is not null || marker.Rotation is not null || marker.Tint is not null)
        {
            return "position, size, rotation and tint belong to sticky notes only.";
        }

        if (marker.Design is not null || marker.Header is not null || marker.Title is not null)
        {
            return "design, header and title belong to sticky notes only.";
        }

        if (marker.Kind == JournalMarkerKinds.Ribbon && marker.Text is not null)
        {
            return "a ribbon has no text.";
        }

        if (marker.Text is not null && (marker.Text.Length > MaxTabTextLength || marker.Text.Contains('\0')))
        {
            return $"text must be at most {MaxTabTextLength} characters.";
        }

        if (!JournalCatalog.MarkerEdges.Contains(marker.Edge ?? string.Empty))
        {
            return $"unsupported edge '{marker.Edge}'.";
        }

        if (marker.Offset is not { } offset || !double.IsFinite(offset) || offset < 0 || offset > 100)
        {
            return "offset must be a number from 0 to 100.";
        }

        return JournalCatalog.TabColours.Contains(marker.Colour ?? string.Empty) ? null : $"unsupported colour '{marker.Colour}'.";
    }

    private static string? ValidateSticky(JournalMarkerDoc marker, JournalMarkerLimits limits)
    {
        if (marker.Edge is not null || marker.Offset is not null || marker.Colour is not null)
        {
            return "edge, offset and colour belong to ribbons and tabs only.";
        }

        if (marker.Text is null || marker.Text.Length > limits.StickyTextMax || marker.Text.Contains('\0'))
        {
            return $"text is required and at most {limits.StickyTextMax} characters.";
        }

        if (!JournalCatalog.StickyTints.Contains(marker.Tint ?? string.Empty))
        {
            return $"unsupported tint '{marker.Tint}'.";
        }

        if (marker.Design is not null && !JournalCatalog.StickyDesigns.Contains(marker.Design))
        {
            return $"unsupported design '{marker.Design}'.";
        }

        if (marker.Title is not null && (marker.Title.Length > limits.StickyTitleMax || marker.Title.Contains('\0')))
        {
            return $"title must be at most {limits.StickyTitleMax} characters.";
        }

        if (marker.X is not { } x || marker.Y is not { } y || marker.W is not { } w || marker.Rotation is not { } rotation
            || !double.IsFinite(x) || !double.IsFinite(y) || !double.IsFinite(w) || !double.IsFinite(rotation))
        {
            return "x, y, width and rotation must be finite numbers.";
        }

        if (w < limits.MinW || w > limits.MaxW)
        {
            return $"width must be from {limits.MinW} to {limits.MaxW}.";
        }

        if (rotation < limits.MinRotation || rotation > limits.MaxRotation)
        {
            return $"rotation must be from {limits.MinRotation} to {limits.MaxRotation}.";
        }

        // Stickies are square in stage pixels, so their height in page % follows from the stage aspect.
        var h = w * limits.StageW / limits.StageH;
        var overhangW = limits.SpineOverhangFraction * w + Epsilon;
        var overhangH = limits.MaxOverhangFraction * h + Epsilon;
        if (x < -overhangW || x + w > 100 + overhangW || y < -overhangH || y + h > 100 + overhangH)
        {
            return $"may overhang a page edge by at most {limits.SpineOverhangFraction:P0} of its width sideways and {limits.MaxOverhangFraction:P0} of its height.";
        }

        return null;
    }
}
