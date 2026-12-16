using Wegmarkerl.Entities.Enums;

namespace Wegmarkerl.Businesslogic.Rules;

public sealed record JournalAutoFillDayFact(
    Guid DayId,
    TripDayKind Kind,
    DateOnly? ResolvedDate,
    int? DayNumber,
    bool HasStops,
    bool HasPhotos);

public sealed record JournalAutoFillContext(
    Guid TripId,
    DateOnly? StartDate,
    DateOnly? EndDate,
    DateOnly Today,
    IReadOnlyList<JournalAutoFillDayFact> Days,
    bool HasUnlockedCountry,
    bool HasAnyPhotos,
    string? LegacyNoteText = null);

public sealed record JournalAutoFillResult(
    JournalDocumentV1 Document,
    bool Changed);

/// <summary>
/// Pure, idempotent daily auto-fill rules for Travel Journal scrapbook chapters.
/// Populates the Trip Intro spread once ('intro') and each eligible trip day once (by TripDay.Id),
/// never re-adding deleted elements or overwriting user geometry.
/// </summary>
public static class JournalAutoFillRules
{
    public const string IntroKey = "intro";

    // Conservative ruled-note capacity constants derived from 492x664 page geometry at fontScale = 1.0:
    // 2.75cqw font (~13.5px) at w = 84% (~413px) fits ~48 chars/line; ruled line pitch = 4.54cqw (~3.36% height).
    private const int CharsPerNoteLine = 48;
    private const double LineHeightPercent = 3.36;
    private const double NoteHeaderOverheadPercent = 5.0;
    private const double IntroNoteY = 52.0;
    private const double IntroNoteDefaultH = 28.0;
    private const double NoteBottomMarginPercent = 94.0;
    private const double ContinuationNoteY = 10.0;
    private const double ContinuationNoteMaxH = 84.0;

    public static JournalAutoFillResult EnsureAutoFilled(
        JournalDocumentV1? existingDocument,
        JournalAutoFillContext context)
    {
        var doc = CloneOrInitialize(existingDocument);
        var generated = new HashSet<string>(doc.GeneratedDayKeys, StringComparer.Ordinal);
        var changed = existingDocument is null;

        var isTripOver = AtlasRules.IsTripOver(context.StartDate, context.EndDate, context.Today);
        var eligibleDays = SelectEligibleDays(context.Days, isTripOver, context.Today);
        var allDayKindCount = context.Days.Count(d => d.Kind == TripDayKind.Day);
        var firstDay = eligibleDays.FirstOrDefault();

        // Outbound photos fold into Day 1; Return photos fold into the final day.
        var outboundHasPhotos = context.Days.Any(d => d.Kind == TripDayKind.Outbound && d.HasPhotos);
        var firstDayHasPhotos = (firstDay?.HasPhotos ?? false) || outboundHasPhotos;

        if (!generated.Contains(IntroKey))
        {
            changed = true;
            var isMultiDay = allDayKindCount > 1 || eligibleDays.Count > 1;
            var firstDayIdStr = firstDay?.DayId.ToString();

            // Page 1 (Left): Map + optional Passport Stamp (if >= 1 unlocked country) + open bottom paper.
            var leftElements = new List<JournalElementDoc>
            {
                new()
                {
                    Id = Guid.NewGuid().ToString(),
                    Type = "map",
                    X = 8,
                    Y = 12,
                    W = 84,
                    H = 52,
                    Rotation = 0,
                    ZIndex = 1,
                    Style = "taped"
                }
            };

            if (context.HasUnlockedCountry)
            {
                leftElements.Add(new JournalElementDoc
                {
                    Id = Guid.NewGuid().ToString(),
                    Type = "stamp",
                    X = 56,
                    Y = 56,
                    W = 34,
                    H = 18,
                    Rotation = -2,
                    ZIndex = 2,
                    CountryCode = null
                });
            }

            doc.Pages.Add(new JournalPageDoc
            {
                Id = Guid.NewGuid().ToString(),
                DayId = firstDayIdStr,
                DayNumber = firstDay?.DayNumber,
                Elements = leftElements
            });

            // Page 2 (Right): Stops + optional Day 1 / past-trip Gallery + starter Note (with legacy spill).
            var rightElements = new List<JournalElementDoc>
            {
                new()
                {
                    Id = Guid.NewGuid().ToString(),
                    Type = "stops",
                    X = 8,
                    Y = 16,
                    W = 50,
                    H = 32,
                    Rotation = 0,
                    ZIndex = 1,
                    Scope = isMultiDay && firstDay is not null ? "day" : "all",
                    DayId = isMultiDay ? firstDayIdStr : null,
                    DayNumber = isMultiDay ? firstDay?.DayNumber : null
                }
            };

            var includeIntroGallery = firstDayHasPhotos || (isTripOver && context.HasAnyPhotos);
            if (includeIntroGallery)
            {
                var galleryScopeDay = isMultiDay && firstDay is not null && firstDayHasPhotos;
                rightElements.Add(new JournalElementDoc
                {
                    Id = Guid.NewGuid().ToString(),
                    Type = "gallery",
                    X = 60,
                    Y = 16,
                    W = 32,
                    H = 28,
                    Rotation = 0,
                    ZIndex = 2,
                    Scope = galleryScopeDay ? "day" : "all",
                    DayId = galleryScopeDay ? firstDayIdStr : null,
                    DayNumber = galleryScopeDay ? firstDay?.DayNumber : null
                });
            }

            var legacyNote = context.LegacyNoteText ?? string.Empty;
            var introMaxH = NoteBottomMarginPercent - IntroNoteY; // 42%
            var introMaxLines = Math.Max(1, (int)Math.Floor((introMaxH - NoteHeaderOverheadPercent) / LineHeightPercent));
            var continuationMaxLines = Math.Max(1, (int)Math.Floor((ContinuationNoteMaxH - NoteHeaderOverheadPercent) / LineHeightPercent));

            var (firstChunk, remainder) = SplitNoteChunk(legacyNote, introMaxLines);
            var firstLines = CountWrappedLines(firstChunk);
            var desiredFirstH = Math.Max(
                IntroNoteDefaultH,
                Math.Min(introMaxH, Math.Round(NoteHeaderOverheadPercent + firstLines * LineHeightPercent, 2)));

            rightElements.Add(new JournalElementDoc
            {
                Id = Guid.NewGuid().ToString(),
                Type = "note",
                X = 8,
                Y = IntroNoteY,
                W = 84,
                H = desiredFirstH,
                Rotation = 0,
                ZIndex = 3,
                Text = firstChunk,
                FontScale = 1.0
            });

            doc.Pages.Add(new JournalPageDoc
            {
                Id = Guid.NewGuid().ToString(),
                DayId = firstDayIdStr,
                DayNumber = firstDay?.DayNumber,
                Elements = rightElements
            });

            // Spill any remaining legacy note text onto continuation pages so 2,000-char notes never clip.
            while (!string.IsNullOrEmpty(remainder) && doc.Pages.Count < JournalDocumentValidator.MaxPages)
            {
                var (chunk, nextRemainder) = SplitNoteChunk(remainder, continuationMaxLines);
                var lines = CountWrappedLines(chunk);
                var noteH = Math.Max(
                    IntroNoteDefaultH,
                    Math.Min(ContinuationNoteMaxH, Math.Round(NoteHeaderOverheadPercent + lines * LineHeightPercent, 2)));

                doc.Pages.Add(new JournalPageDoc
                {
                    Id = Guid.NewGuid().ToString(),
                    DayId = firstDayIdStr,
                    DayNumber = firstDay?.DayNumber,
                    Elements =
                    [
                        new JournalElementDoc
                        {
                            Id = Guid.NewGuid().ToString(),
                            Type = "note",
                            X = 8,
                            Y = ContinuationNoteY,
                            W = 84,
                            H = noteH,
                            Rotation = 0,
                            ZIndex = 1,
                            Text = chunk,
                            FontScale = 1.0
                        }
                    ]
                });

                remainder = nextRemainder;
            }

            doc.GeneratedDayKeys.Add(IntroKey);
            generated.Add(IntroKey);

            if (firstDay is not null && generated.Add(firstDayIdStr!))
            {
                doc.GeneratedDayKeys.Add(firstDayIdStr!);
            }
        }

        // Subsequent days (Day 2, Day 3, ... plus eligible distinct-date Transit days).
        foreach (var day in eligibleDays)
        {
            var dayKey = day.DayId.ToString();
            if (generated.Contains(dayKey))
            {
                continue;
            }

            if (doc.Pages.Count >= JournalDocumentValidator.MaxPages)
            {
                break;
            }

            changed = true;
            doc.Pages.Add(new JournalPageDoc
            {
                Id = Guid.NewGuid().ToString(),
                DayId = dayKey,
                DayNumber = day.DayNumber,
                Elements =
                [
                    new JournalElementDoc
                    {
                        Id = Guid.NewGuid().ToString(),
                        Type = "stops",
                        X = 8,
                        Y = 10,
                        W = 84,
                        H = 28,
                        Rotation = 0,
                        ZIndex = 1,
                        Scope = "day",
                        DayId = dayKey,
                        DayNumber = day.DayNumber
                    },
                    new JournalElementDoc
                    {
                        Id = Guid.NewGuid().ToString(),
                        Type = "gallery",
                        X = 8,
                        Y = 42,
                        W = 84,
                        H = 26,
                        Rotation = 0,
                        ZIndex = 2,
                        Scope = "day",
                        DayId = dayKey,
                        DayNumber = day.DayNumber
                    }
                ]
            });

            doc.GeneratedDayKeys.Add(dayKey);
            generated.Add(dayKey);
        }

        return new JournalAutoFillResult(doc, changed);
    }

    public static string ExtractPrimaryNoteText(JournalDocumentV1? doc)
    {
        if (doc?.Pages is null)
        {
            return string.Empty;
        }

        foreach (var page in doc.Pages)
        {
            if (page.Elements is null)
            {
                continue;
            }

            foreach (var element in page.Elements)
            {
                if (element.Type == "note" && element.Text is not null)
                {
                    return element.Text;
                }
            }
        }

        return string.Empty;
    }

    private static List<JournalAutoFillDayFact> SelectEligibleDays(
        IReadOnlyList<JournalAutoFillDayFact> days,
        bool isTripOver,
        DateOnly today)
    {
        var dayKindDates = new HashSet<DateOnly>();
        foreach (var day in days)
        {
            if (day.Kind == TripDayKind.Day && day.ResolvedDate.HasValue)
            {
                dayKindDates.Add(day.ResolvedDate.Value);
            }
        }

        var result = new List<JournalAutoFillDayFact>();
        foreach (var day in days)
        {
            var isStarted = isTripOver || (day.ResolvedDate.HasValue && day.ResolvedDate.Value <= today);
            if (!isStarted)
            {
                continue;
            }

            if (day.Kind == TripDayKind.Day)
            {
                result.Add(day);
            }
            else if (day.Kind == TripDayKind.Transit &&
                     (day.HasStops || day.HasPhotos) &&
                     day.ResolvedDate.HasValue &&
                     !dayKindDates.Contains(day.ResolvedDate.Value))
            {
                result.Add(day);
            }
        }

        return result;
    }

    private static JournalDocumentV1 CloneOrInitialize(JournalDocumentV1? existing)
    {
        if (existing is null)
        {
            return new JournalDocumentV1
            {
                Version = JournalDocumentValidator.CurrentSchemaVersion,
                GeneratedDayKeys = [],
                Pages = []
            };
        }

        return new JournalDocumentV1
        {
            Version = existing.Version == 0 ? JournalDocumentValidator.CurrentSchemaVersion : existing.Version,
            GeneratedDayKeys = [.. (existing.GeneratedDayKeys ?? [])],
            Pages = (existing.Pages ?? []).Select(p => new JournalPageDoc
            {
                Id = p.Id,
                DayId = p.DayId,
                DayNumber = p.DayNumber,
                Elements = (p.Elements ?? []).Select(e => new JournalElementDoc
                {
                    Id = e.Id,
                    Type = e.Type,
                    X = e.X,
                    Y = e.Y,
                    W = e.W,
                    H = e.H,
                    Rotation = e.Rotation,
                    ZIndex = e.ZIndex,
                    Style = e.Style,
                    CountryCode = e.CountryCode,
                    Scope = e.Scope,
                    DayId = e.DayId,
                    DayNumber = e.DayNumber,
                    AttachmentId = e.AttachmentId,
                    Caption = e.Caption,
                    Frame = e.Frame,
                    Title = e.Title,
                    Text = e.Text,
                    FontScale = e.FontScale,
                    StickerId = e.StickerId,
                    ColorVariant = e.ColorVariant
                }).ToList()
            }).ToList()
        };
    }

    private static int CountWrappedLines(string text)
    {
        if (string.IsNullOrEmpty(text))
        {
            return 1;
        }

        var normalized = text.Replace("\r\n", "\n");
        var paragraphs = normalized.Split('\n');
        var total = 0;
        foreach (var para in paragraphs)
        {
            total += Math.Max(1, (int)Math.Ceiling(para.Length / (double)CharsPerNoteLine));
        }
        return total;
    }

    private static (string Chunk, string Remainder) SplitNoteChunk(string text, int maxLines)
    {
        if (string.IsNullOrEmpty(text))
        {
            return (string.Empty, string.Empty);
        }

        var normalized = text.Replace("\r\n", "\n");
        if (CountWrappedLines(normalized) <= maxLines)
        {
            return (normalized, string.Empty);
        }

        var linesUsed = 0;
        var col = 0;
        var splitIndex = 0;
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
                    splitIndex = i;
                    var rem = normalized[(i + 1)..];
                    return (normalized[..splitIndex], rem);
                }
                lastWhitespaceIndex = i;
                continue;
            }

            if (char.IsWhiteSpace(ch))
            {
                lastWhitespaceIndex = i;
            }

            col++;
            if (col >= CharsPerNoteLine)
            {
                linesUsed++;
                col = 0;
                if (linesUsed >= maxLines)
                {
                    if (lastWhitespaceIndex > 0 && i - lastWhitespaceIndex < CharsPerNoteLine)
                    {
                        splitIndex = lastWhitespaceIndex;
                        return (normalized[..splitIndex].TrimEnd(), normalized[(splitIndex + 1)..].TrimStart());
                    }

                    splitIndex = i + 1;
                    return (normalized[..splitIndex], normalized[splitIndex..]);
                }
            }
        }

        return (normalized, string.Empty);
    }
}
