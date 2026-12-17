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
    JournalDocument Document,
    bool Changed);

/// <summary>
/// Pure, idempotent daily auto-fill rules for Travel Journal scrapbook chapters.
/// Populates the Rich Keepsake Trip Intro spread once ('intro') and each eligible trip day once (by TripDay.Id),
/// never re-adding deleted elements or overwriting user geometry.
/// </summary>
public static class JournalAutoFillRules
{
    public const string IntroKey = "intro";

    // Conservative ruled-note capacity constants derived from 480x640 page geometry at fontScale = 1.0:
    // 2.75cqw font (~13.2px) at w = 86% (~412px) fits ~48 chars/line; ruled line pitch = 4.54cqw (~3.36% height).
    private const int CharsPerNoteLine = 48;
    private const double LineHeightPercent = 3.36;
    private const double NoteHeaderOverheadPercent = 5.0;
    private const double IntroNoteY = 66.0;
    private const double IntroNoteDefaultH = 24.0;
    private const double NoteBottomMarginPercent = 94.0;
    private const double ContinuationNoteY = 10.0;
    private const double ContinuationNoteMaxH = 84.0;

    public static JournalAutoFillResult EnsureAutoFilled(
        JournalDocument? existingDocument,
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

            // Page 1 (Left): Taped Map + optional Passport Stamp + Journey Stats ledger.
            var leftElements = new List<JournalElementDoc>
            {
                new()
                {
                    Id = Guid.NewGuid().ToString(),
                    Type = "map",
                    X = 7,
                    Y = 12,
                    W = 86,
                    H = 43,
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
                    X = 61,
                    Y = 42,
                    W = 31,
                    H = 15,
                    Rotation = -2,
                    ZIndex = 2,
                    CountryCode = null
                });
            }

            leftElements.Add(new JournalElementDoc
            {
                Id = Guid.NewGuid().ToString(),
                Type = "stats",
                X = 7,
                Y = 60,
                W = 86,
                H = 24,
                Rotation = 0,
                ZIndex = 3,
                Style = "ledger",
                DistanceUnit = "km"
            });

            doc.Pages.Add(new JournalPageDoc
            {
                Id = Guid.NewGuid().ToString(),
                DayId = firstDayIdStr,
                DayNumber = firstDay?.DayNumber,
                Kind = PageKindFor(firstDayIdStr),
                Elements = leftElements
            });

            // Page 2 (Right): Stops + optional Gallery + Weather Log + Quote Card + starter Note (with legacy spill).
            var includeIntroGallery = firstDayHasPhotos || (isTripOver && context.HasAnyPhotos);
            var rightElements = new List<JournalElementDoc>
            {
                new()
                {
                    Id = Guid.NewGuid().ToString(),
                    Type = "stops",
                    X = 7,
                    Y = 12,
                    W = includeIntroGallery ? 46 : 86,
                    H = 29,
                    Rotation = 0,
                    ZIndex = 1,
                    Scope = isMultiDay && firstDay is not null ? "day" : "all",
                    DayId = isMultiDay ? firstDayIdStr : null,
                    DayNumber = isMultiDay ? firstDay?.DayNumber : null
                }
            };

            if (includeIntroGallery)
            {
                var galleryScopeDay = isMultiDay && firstDay is not null && firstDayHasPhotos;
                rightElements.Add(new JournalElementDoc
                {
                    Id = Guid.NewGuid().ToString(),
                    Type = "gallery",
                    X = 56,
                    Y = 12,
                    W = 37,
                    H = 29,
                    Rotation = 0,
                    ZIndex = 2,
                    Scope = galleryScopeDay ? "day" : "all",
                    DayId = galleryScopeDay ? firstDayIdStr : null,
                    DayNumber = galleryScopeDay ? firstDay?.DayNumber : null
                });
            }

            rightElements.Add(new JournalElementDoc
            {
                Id = Guid.NewGuid().ToString(),
                Type = "weather",
                X = 7,
                Y = 44,
                W = 41,
                H = 19,
                Rotation = 0,
                ZIndex = 3,
                Condition = "partly-cloudy",
                Unit = "C",
                DateLabel = firstDay?.ResolvedDate?.ToString("yyyy-MM-dd")
            });

            rightElements.Add(new JournalElementDoc
            {
                Id = Guid.NewGuid().ToString(),
                Type = "quote",
                X = 51,
                Y = 44,
                W = 42,
                H = 19,
                Rotation = 0,
                ZIndex = 4,
                Style = "serif",
                Text = string.Empty
            });

            var legacyNote = context.LegacyNoteText ?? string.Empty;
            var introMaxH = NoteBottomMarginPercent - IntroNoteY; // 28%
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
                X = 7,
                Y = IntroNoteY,
                W = 86,
                H = desiredFirstH,
                Rotation = 0,
                ZIndex = 5,
                Text = firstChunk,
                FontScale = 1.0
            });

            doc.Pages.Add(new JournalPageDoc
            {
                Id = Guid.NewGuid().ToString(),
                DayId = firstDayIdStr,
                DayNumber = firstDay?.DayNumber,
                Kind = PageKindFor(firstDayIdStr),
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
                    Kind = PageKindFor(firstDayIdStr),
                    Elements =
                    [
                        new JournalElementDoc
                        {
                            Id = Guid.NewGuid().ToString(),
                            Type = "note",
                            X = 7,
                            Y = ContinuationNoteY,
                            W = 86,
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
                Kind = JournalPageKinds.Day,
                Elements =
                [
                    new JournalElementDoc
                    {
                        Id = Guid.NewGuid().ToString(),
                        Type = "stops",
                        X = 7,
                        Y = 12,
                        W = 47,
                        H = 32,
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
                        X = 57,
                        Y = 12,
                        W = 36,
                        H = 32,
                        Rotation = 0,
                        ZIndex = 2,
                        Scope = "day",
                        DayId = dayKey,
                        DayNumber = day.DayNumber
                    },
                    new JournalElementDoc
                    {
                        Id = Guid.NewGuid().ToString(),
                        Type = "weather",
                        X = 7,
                        Y = 47,
                        W = 41,
                        H = 18,
                        Rotation = 0,
                        ZIndex = 3,
                        Condition = "partly-cloudy",
                        Unit = "C",
                        DateLabel = day.ResolvedDate?.ToString("yyyy-MM-dd")
                    },
                    new JournalElementDoc
                    {
                        Id = Guid.NewGuid().ToString(),
                        Type = "quote",
                        X = 51,
                        Y = 47,
                        W = 42,
                        H = 18,
                        Rotation = 0,
                        ZIndex = 4,
                        Style = "minimal",
                        Text = string.Empty
                    },
                    new JournalElementDoc
                    {
                        Id = Guid.NewGuid().ToString(),
                        Type = "note",
                        X = 7,
                        Y = 68,
                        W = 86,
                        H = 22,
                        Rotation = 0,
                        ZIndex = 5,
                        Text = string.Empty,
                        FontScale = 1.0
                    }
                ]
            });

            doc.GeneratedDayKeys.Add(dayKey);
            generated.Add(dayKey);
        }

        return new JournalAutoFillResult(doc, changed);
    }

    public static string ExtractPrimaryNoteText(JournalDocument? doc)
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

    private static JournalDocument CloneOrInitialize(JournalDocument? existing)
    {
        if (existing is null)
        {
            return new JournalDocument
            {
                Version = JournalDocumentValidator.CurrentSchemaVersion,
                GeneratedDayKeys = [],
                Pages = []
            };
        }

        return new JournalDocument
        {
            Version = JournalDocumentValidator.CurrentSchemaVersion,
            FillMode = existing.FillMode,
            GeneratedDayKeys = [.. (existing.GeneratedDayKeys ?? [])],
            RemovedDayKeys = [.. (existing.RemovedDayKeys ?? [])],
            Pages = (existing.Pages ?? []).Select(p => new JournalPageDoc
            {
                Id = p.Id,
                DayId = p.DayId,
                DayNumber = p.DayNumber,
                Kind = p.Kind,
                LayoutId = p.LayoutId,
                ArrangedBy = p.ArrangedBy,
                ManuallyPositioned = p.ManuallyPositioned,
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
                    SlotId = e.SlotId,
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
                    ColorVariant = e.ColorVariant,
                    Locked = e.Locked,
                    ShowConnectingLines = e.ShowConnectingLines,
                    ShowCaption = e.ShowCaption,
                    Variant = e.Variant,
                    StickyColor = e.StickyColor,
                    DistanceUnit = e.DistanceUnit,
                    HighlightLabel = e.HighlightLabel,
                    Attribution = e.Attribution,
                    Mode = e.Mode,
                    OriginCode = e.OriginCode,
                    OriginLabel = e.OriginLabel,
                    DestinationCode = e.DestinationCode,
                    DestinationLabel = e.DestinationLabel,
                    Carrier = e.Carrier,
                    LineNumber = e.LineNumber,
                    DateLabel = e.DateLabel,
                    TimeLabel = e.TimeLabel,
                    BookingRef = e.BookingRef,
                    Condition = e.Condition,
                    TempHighC = e.TempHighC,
                    TempLowC = e.TempLowC,
                    Unit = e.Unit,
                    LocationLabel = e.LocationLabel
                }).ToList()
            }).ToList()
        };
    }

    private static string PageKindFor(string? dayId) =>
        dayId is null ? JournalPageKinds.Custom : JournalPageKinds.Day;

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
