namespace Wegmarkerl.Businesslogic.Rules;

/// <summary>
/// Splits a legacy single-note journal text into chunks that fit note slots of the 492 x 664 page stage.
/// The frontend's note typography is not shared with the backend, so the glyph and line metrics are deliberately conservative.
/// </summary>
internal static class JournalLegacyNoteSpill
{
    private const double StageWidthPx = 492;
    private const double StageHeightPx = 664;
    private const double GlyphWidthPx = 7.0;
    private const double LineHeightPx = 22.0;

    public static (int CharsPerLine, int MaxLines) CapacityOf(JournalLayoutSlot slot) =>
        (
            Math.Max(1, (int)Math.Floor(slot.W / 100 * StageWidthPx / GlyphWidthPx)),
            Math.Max(1, (int)Math.Floor(slot.H / 100 * StageHeightPx / LineHeightPx)));

    public static (string Chunk, string Remainder) SplitChunk(string text, int charsPerLine, int maxLines)
    {
        if (string.IsNullOrEmpty(text))
        {
            return (string.Empty, string.Empty);
        }

        var normalized = text.Replace("\r\n", "\n");
        if (CountWrappedLines(normalized, charsPerLine) <= maxLines)
        {
            return (normalized, string.Empty);
        }

        var linesUsed = 0;
        var col = 0;
        var lastWhitespaceIndex = -1;

        for (var i = 0; i < normalized.Length; i++)
        {
            var ch = normalized[i];
            if (ch == '\n')
            {
                linesUsed++;
                col = 0;
                if (linesUsed >= maxLines)
                {
                    return (normalized[..i], normalized[(i + 1)..]);
                }

                lastWhitespaceIndex = i;
                continue;
            }

            if (char.IsWhiteSpace(ch))
            {
                lastWhitespaceIndex = i;
            }

            col++;
            if (col >= charsPerLine)
            {
                linesUsed++;
                col = 0;
                if (linesUsed >= maxLines)
                {
                    if (lastWhitespaceIndex > 0 && i - lastWhitespaceIndex < charsPerLine)
                    {
                        return (normalized[..lastWhitespaceIndex].TrimEnd(), normalized[(lastWhitespaceIndex + 1)..].TrimStart());
                    }

                    return (normalized[..(i + 1)], normalized[(i + 1)..]);
                }
            }
        }

        return (normalized, string.Empty);
    }

    private static int CountWrappedLines(string text, int charsPerLine)
    {
        var total = 0;
        foreach (var paragraph in text.Split('\n'))
        {
            total += Math.Max(1, (int)Math.Ceiling(paragraph.Length / (double)charsPerLine));
        }

        return total;
    }
}
