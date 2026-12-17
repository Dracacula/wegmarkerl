using Wegmarkerl.Businesslogic.Rules;
using Xunit;

namespace Wegmarkerl.Businesslogic.Tests;

public sealed class JournalDocumentValidatorTests
{
    private static JournalDocumentV1 CreateValidDocument(Guid? tripImageId = null)
    {
        var dayId = Guid.NewGuid().ToString();
        var elements = new List<JournalElementDoc>
        {
            new() { Id = "el-map", Type = "map", X = 8, Y = 12, W = 84, H = 52, Rotation = 0, ZIndex = 1, Style = "taped" },
            new() { Id = "el-stamp", Type = "stamp", X = 56, Y = 56, W = 34, H = 18, Rotation = -2, ZIndex = 2, CountryCode = "AT" },
            new() { Id = "el-stops", Type = "stops", X = 8, Y = 16, W = 50, H = 32, Rotation = 0, ZIndex = 3, Scope = "day", DayId = dayId, DayNumber = 1 },
            new() { Id = "el-gallery", Type = "gallery", X = 60, Y = 16, W = 32, H = 28, Rotation = 0, ZIndex = 4, Scope = "all" },
            new() { Id = "el-note", Type = "note", X = 8, Y = 52, W = 84, H = 28, Rotation = 0, ZIndex = 5, Title = "Notes", Text = "Warm afternoon by the lake.", FontScale = 1.0 },
            new() { Id = "el-sticker", Type = "sticker", X = 70, Y = 8, W = 18, H = 10, Rotation = 15, ZIndex = 6, StickerId = "washi-tape", ColorVariant = "kraft" }
        };

        if (tripImageId.HasValue)
        {
            elements.Add(new JournalElementDoc
            {
                Id = "el-photo",
                Type = "photo",
                X = 10,
                Y = 20,
                W = 35,
                H = 30,
                Rotation = -4,
                ZIndex = 7,
                AttachmentId = tripImageId.Value.ToString(),
                Caption = "Harbour at dusk",
                Frame = "polaroid"
            });
        }

        return new JournalDocumentV1
        {
            Version = 1,
            GeneratedDayKeys = ["intro", dayId],
            Pages =
            [
                new JournalPageDoc
                {
                    Id = "page-1",
                    DayId = dayId,
                    DayNumber = 1,
                    Elements = elements
                }
            ]
        };
    }

    [Fact]
    public void Validate_AcceptsCompleteValidDocumentWithAllElementTypesAndAllStickers()
    {
        var imageId = Guid.NewGuid();
        var doc = CreateValidDocument(imageId);

        var idx = 0;
        foreach (var stickerId in JournalDocumentValidator.AllowedStickerIds)
        {
            doc.Pages[0].Elements.Add(new JournalElementDoc
            {
                Id = $"stk-{idx++}",
                Type = "sticker",
                X = 10,
                Y = 10,
                W = 12,
                H = 12,
                Rotation = 0,
                ZIndex = 10 + idx,
                StickerId = stickerId,
                ColorVariant = "ink"
            });
        }

        var result = JournalDocumentValidator.Validate(
            JournalDocumentJson.Serialize(doc),
            new HashSet<Guid> { imageId });

        Assert.True(result.IsValid, result.Error);
        Assert.NotNull(result.Document);
    }

    [Fact]
    public void Validate_RejectsMalformedEmptyOversizedOrWrongVersion()
    {
        var emptySet = new HashSet<Guid>();

        Assert.False(JournalDocumentValidator.Validate(null, emptySet).IsValid);
        Assert.False(JournalDocumentValidator.Validate("   ", emptySet).IsValid);
        Assert.False(JournalDocumentValidator.Validate("{not-json", emptySet).IsValid);

        var wrongVersion = CreateValidDocument();
        wrongVersion.Version = 2;
        Assert.False(JournalDocumentValidator.Validate(JournalDocumentJson.Serialize(wrongVersion), emptySet).IsValid);

        // Oversized (> 512 KB) payload.
        var huge = "{\"version\":1,\"generatedDayKeys\":[],\"pages\":[],\"pad\":\"" + new string('a', 525_000) + "\"}";
        Assert.False(JournalDocumentValidator.Validate(huge, emptySet).IsValid);
    }

    [Fact]
    public void Validate_AllowsOneMapPerChapterAndOneStampPerCountry()
    {
        var docWithTwoMaps = CreateValidDocument();
        docWithTwoMaps.Pages.Add(new JournalPageDoc
        {
            Id = "page-2",
            Elements =
            [
                new JournalElementDoc { Id = "el-map-2", Type = "map", X = 10, Y = 10, W = 50, H = 40, Rotation = 0, ZIndex = 1 }
            ]
        });

        var mapRes = JournalDocumentValidator.Validate(JournalDocumentJson.Serialize(docWithTwoMaps), new HashSet<Guid>());
        Assert.False(mapRes.IsValid);
        Assert.Contains("map", mapRes.Error!, StringComparison.OrdinalIgnoreCase);

        var docWithTwoStamps = CreateValidDocument();
        docWithTwoStamps.Pages[0].Elements.Add(new JournalElementDoc
        {
            Id = "el-stamp-2",
            Type = "stamp",
            X = 10,
            Y = 10,
            W = 20,
            H = 15,
            Rotation = 0,
            ZIndex = 9,
            CountryCode = "at"
        });

        var stampRes = JournalDocumentValidator.Validate(JournalDocumentJson.Serialize(docWithTwoStamps), new HashSet<Guid>());
        Assert.False(stampRes.IsValid);
        Assert.Contains("stamp", stampRes.Error!, StringComparison.OrdinalIgnoreCase);

        var docWithTwoCountries = CreateValidDocument();
        docWithTwoCountries.Pages[0].Elements.Add(new JournalElementDoc
        {
            Id = "el-stamp-it",
            Type = "stamp",
            X = 10,
            Y = 10,
            W = 20,
            H = 15,
            Rotation = 0,
            ZIndex = 9,
            CountryCode = "IT"
        });

        Assert.True(JournalDocumentValidator.Validate(JournalDocumentJson.Serialize(docWithTwoCountries), new HashSet<Guid>()).IsValid);
    }

    [Fact]
    public void Validate_EnforcesPageAndElementCaps()
    {
        var tooManyPages = new JournalDocumentV1
        {
            Version = 1,
            GeneratedDayKeys = [],
            Pages = Enumerable.Range(0, JournalDocumentValidator.MaxPages + 1)
                .Select(i => new JournalPageDoc { Id = $"p-{i}", Elements = [] })
                .ToList()
        };
        Assert.False(JournalDocumentValidator.Validate(JournalDocumentJson.Serialize(tooManyPages), new HashSet<Guid>()).IsValid);

        var tooManyElements = new JournalDocumentV1
        {
            Version = 1,
            GeneratedDayKeys = [],
            Pages =
            [
                new JournalPageDoc
                {
                    Id = "p-0",
                    Elements = Enumerable.Range(0, JournalDocumentValidator.MaxElementsPerPage + 1)
                        .Select(i => new JournalElementDoc
                        {
                            Id = $"e-{i}",
                            Type = "sticker",
                            X = 10,
                            Y = 10,
                            W = 10,
                            H = 10,
                            Rotation = 0,
                            ZIndex = i,
                            StickerId = "sunburst"
                        })
                        .ToList()
                }
            ]
        };
        Assert.False(JournalDocumentValidator.Validate(JournalDocumentJson.Serialize(tooManyElements), new HashSet<Guid>()).IsValid);
    }

    [Fact]
    public void Validate_EnforcesReachablePageBoundsAndAllowsSlightEdgeOverlap()
    {
        var doc = CreateValidDocument();
        // Slightly overhanging top/left edge (w=20, x=-10 -> 50% visible >= 12% required).
        doc.Pages[0].Elements[5].X = -10;
        doc.Pages[0].Elements[5].Y = -2;
        doc.Pages[0].Elements[5].W = 20;
        doc.Pages[0].Elements[5].H = 10;
        Assert.True(JournalDocumentValidator.Validate(JournalDocumentJson.Serialize(doc), new HashSet<Guid>()).IsValid);

        // Completely off-page (x=99, w=20 -> only 5% visible < 12% required).
        doc.Pages[0].Elements[5].X = 99;
        Assert.False(JournalDocumentValidator.Validate(JournalDocumentJson.Serialize(doc), new HashSet<Guid>()).IsValid);

        // Rotation out of range.
        doc.Pages[0].Elements[5].X = 10;
        doc.Pages[0].Elements[5].Rotation = 181;
        Assert.False(JournalDocumentValidator.Validate(JournalDocumentJson.Serialize(doc), new HashSet<Guid>()).IsValid);
    }

    [Fact]
    public void Validate_EnforcesFontScaleNoteLengthStickerIdAndTripOwnedImageAttachments()
    {
        var allowedImageId = Guid.NewGuid();
        var foreignImageId = Guid.NewGuid();

        // Foreign attachmentId rejected.
        var foreignPhotoDoc = CreateValidDocument(foreignImageId);
        var foreignRes = JournalDocumentValidator.Validate(
            JournalDocumentJson.Serialize(foreignPhotoDoc),
            new HashSet<Guid> { allowedImageId });
        Assert.False(foreignRes.IsValid);
        Assert.Contains("attachment", foreignRes.Error!, StringComparison.OrdinalIgnoreCase);

        // FontScale out of bounds [0.65, 1.85].
        var badScaleLow = CreateValidDocument();
        badScaleLow.Pages[0].Elements.Single(e => e.Type == "note").FontScale = 0.64;
        Assert.False(JournalDocumentValidator.Validate(JournalDocumentJson.Serialize(badScaleLow), new HashSet<Guid>()).IsValid);

        var badScaleHigh = CreateValidDocument();
        badScaleHigh.Pages[0].Elements.Single(e => e.Type == "note").FontScale = 1.86;
        Assert.False(JournalDocumentValidator.Validate(JournalDocumentJson.Serialize(badScaleHigh), new HashSet<Guid>()).IsValid);

        // Note text > 4,000 chars.
        var longNote = CreateValidDocument();
        longNote.Pages[0].Elements.Single(e => e.Type == "note").Text = new string('x', 4001);
        Assert.False(JournalDocumentValidator.Validate(JournalDocumentJson.Serialize(longNote), new HashSet<Guid>()).IsValid);

        // Unsupported stickerId.
        var badSticker = CreateValidDocument();
        badSticker.Pages[0].Elements.Single(e => e.Type == "sticker").StickerId = "not-a-real-sticker";
        Assert.False(JournalDocumentValidator.Validate(JournalDocumentJson.Serialize(badSticker), new HashSet<Guid>()).IsValid);

        // Unknown element type.
        var unknownType = CreateValidDocument();
        unknownType.Pages[0].Elements.Add(new JournalElementDoc
        {
            Id = "el-bad",
            Type = "script",
            X = 10,
            Y = 10,
            W = 20,
            H = 20,
            Rotation = 0,
            ZIndex = 9
        });
        Assert.False(JournalDocumentValidator.Validate(JournalDocumentJson.Serialize(unknownType), new HashSet<Guid>()).IsValid);
    }

    [Fact]
    public void Validate_SupportsSpreadWideElements_NoteVariants_StickyColors_StopsLines_PhotoCaptionAndLock()
    {
        var imgId = Guid.NewGuid();
        var doc = CreateValidDocument(imgId);
        // Spread-crossing wide panoramic photo on left page extending onto right page.
        var photo = doc.Pages[0].Elements.Single(e => e.Type == "photo");
        photo.X = 60;
        photo.W = 120;
        photo.ShowCaption = false;
        photo.Locked = true;

        var stops = doc.Pages[0].Elements.Single(e => e.Type == "stops");
        stops.ShowConnectingLines = false;

        var note = doc.Pages[0].Elements.Single(e => e.Type == "note");
        note.Variant = "sticky";
        note.StickyColor = "sage";
        note.Locked = false;

        var ok = JournalDocumentValidator.Validate(JournalDocumentJson.Serialize(doc), new HashSet<Guid> { imgId });
        Assert.True(ok.IsValid, ok.Error);

        // Reject invalid note variant.
        note.Variant = "neon";
        Assert.False(JournalDocumentValidator.Validate(JournalDocumentJson.Serialize(doc), new HashSet<Guid> { imgId }).IsValid);

        // Reject invalid sticky color.
        note.Variant = "sticky";
        note.StickyColor = "purple";
        Assert.False(JournalDocumentValidator.Validate(JournalDocumentJson.Serialize(doc), new HashSet<Guid> { imgId }).IsValid);

        // Reject width > 196.
        note.StickyColor = "sky";
        photo.W = 200;
        Assert.False(JournalDocumentValidator.Validate(JournalDocumentJson.Serialize(doc), new HashSet<Guid> { imgId }).IsValid);
    }

    [Fact]
    public void Validate_SupportsKeepsakeWidgets_StatsQuoteTicketWeather_AndRejectsInvalidValues()
    {
        var doc = new JournalDocumentV1
        {
            Version = 1,
            GeneratedDayKeys = ["intro"],
            Pages =
            [
                new JournalPageDoc
                {
                    Id = "p-keepsake",
                    Elements =
                    [
                        new JournalElementDoc
                        {
                            Id = "el-stats",
                            Type = "stats",
                            X = 7,
                            Y = 60,
                            W = 86,
                            H = 24,
                            Rotation = 0,
                            ZIndex = 1,
                            Style = "ledger",
                            DistanceUnit = "km",
                            HighlightLabel = "Alpine Crossing"
                        },
                        new JournalElementDoc
                        {
                            Id = "el-quote",
                            Type = "quote",
                            X = 51,
                            Y = 44,
                            W = 42,
                            H = 19,
                            Rotation = 0,
                            ZIndex = 2,
                            Style = "serif",
                            Text = "Every mountain path opens a new horizon.",
                            Attribution = "Day 2"
                        },
                        new JournalElementDoc
                        {
                            Id = "el-ticket",
                            Type = "ticket",
                            X = 7,
                            Y = 12,
                            W = 86,
                            H = 22,
                            Rotation = 0,
                            ZIndex = 3,
                            Mode = "train",
                            OriginCode = "VIE",
                            OriginLabel = "Vienna",
                            DestinationCode = "INN",
                            DestinationLabel = "Innsbruck",
                            Carrier = "OEBB",
                            LineNumber = "RJX 162"
                        },
                        new JournalElementDoc
                        {
                            Id = "el-weather",
                            Type = "weather",
                            X = 7,
                            Y = 44,
                            W = 41,
                            H = 19,
                            Rotation = 0,
                            ZIndex = 4,
                            Condition = "partly-cloudy",
                            TempHighC = 21.5,
                            TempLowC = 11.0,
                            Unit = "C",
                            LocationLabel = "Innsbruck"
                        }
                    ]
                }
            ]
        };

        var valid = JournalDocumentValidator.Validate(JournalDocumentJson.Serialize(doc), new HashSet<Guid>());
        Assert.True(valid.IsValid, valid.Error);

        // Invalid weather condition rejected.
        doc.Pages[0].Elements[3].Condition = "volcano";
        Assert.False(JournalDocumentValidator.Validate(JournalDocumentJson.Serialize(doc), new HashSet<Guid>()).IsValid);

        // Invalid ticket mode rejected.
        doc.Pages[0].Elements[3].Condition = "sunny";
        doc.Pages[0].Elements[2].Mode = "rocket";
        Assert.False(JournalDocumentValidator.Validate(JournalDocumentJson.Serialize(doc), new HashSet<Guid>()).IsValid);
    }
}
