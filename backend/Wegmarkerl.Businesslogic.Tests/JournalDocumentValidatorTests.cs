using Wegmarkerl.Businesslogic.Rules;
using Xunit;

namespace Wegmarkerl.Businesslogic.Tests;

public sealed class JournalDocumentValidatorTests
{
    [Theory]
    [InlineData("visa", true)]
    [InlineData("round", true)]
    [InlineData("rectangle", true)]
    [InlineData("oval", true)]
    [InlineData("diamond", true)]
    [InlineData("wax-seal", true)]
    [InlineData("triangle", false)]
    public void StampStyle_IsAcceptedOnlyForKnownDesigns(string stampStyle, bool valid)
    {
        var doc = CreateValidDocument();
        doc.Pages[0].Elements.Single(e => e.Type == "stamp").StampStyle = stampStyle;

        var result = Check(JournalDocumentJson.Serialize(doc), new HashSet<Guid>());

        Assert.Equal(valid, result.IsValid);
        if (!valid) Assert.Contains("stampStyle", result.Error!, StringComparison.OrdinalIgnoreCase);
    }

    [Theory]
    [InlineData(0.5, 0.5, 1, true)]
    [InlineData(0, 1, 3, true)]
    [InlineData(-0.01, 0.5, 1, false)]
    [InlineData(0.5, 1.01, 1, false)]
    [InlineData(0.5, 0.5, 0.99, false)]
    [InlineData(0.5, 0.5, 3.01, false)]
    public void PhotoFit_IsAcceptedOnlyInsideItsLimits(double x, double y, double zoom, bool valid)
    {
        var imgId = Guid.NewGuid();
        var fit = new JournalPhotoFitDoc { X = x, Y = y, Zoom = zoom };

        var single = CreateValidDocument(imgId);
        single.Pages[0].Elements.Single(e => e.Type == "photo").Fit = fit;
        Assert.Equal(valid, Check(JournalDocumentJson.Serialize(single), new HashSet<Guid> { imgId }).IsValid);

        var gallery = CreateValidDocument();
        gallery.Pages[0].Elements.Single(e => e.Type == "gallery").Fits = new() { [imgId.ToString()] = fit };
        Assert.Equal(valid, Check(JournalDocumentJson.Serialize(gallery), new HashSet<Guid>()).IsValid);
    }

    [Fact]
    public void GalleryFits_NeedAttachmentIdsAndStayBounded()
    {
        var doc = CreateValidDocument();
        var gallery = doc.Pages[0].Elements.Single(e => e.Type == "gallery");
        var fit = new JournalPhotoFitDoc { X = 0.5, Y = 0.5, Zoom = 2 };

        gallery.Fits = new() { ["not-an-id"] = fit };
        Assert.False(Check(JournalDocumentJson.Serialize(doc), new HashSet<Guid>()).IsValid);

        gallery.Fits = Enumerable.Range(0, JournalPhotoFits.MaxPerGallery).ToDictionary(_ => Guid.NewGuid().ToString(), _ => fit);
        Assert.True(Check(JournalDocumentJson.Serialize(doc), new HashSet<Guid>()).IsValid);

        gallery.Fits[Guid.NewGuid().ToString()] = fit;
        Assert.False(Check(JournalDocumentJson.Serialize(doc), new HashSet<Guid>()).IsValid);
    }

    [Fact]
    public void PhotoFit_SurvivesTheServersOwnCopy()
    {
        var imgId = Guid.NewGuid();
        var doc = CreateValidDocument(imgId);
        doc.Pages[0].Elements.Single(e => e.Type == "photo").Fit = new JournalPhotoFitDoc { X = 0.2, Y = 0.8, Zoom = 1.5 };

        var fit = JournalDocumentJson.Clone(doc).Pages[0].Elements.Single(e => e.Type == "photo").Fit!;

        Assert.Equal((0.2, 0.8, 1.5), (fit.X, fit.Y, fit.Zoom));
    }

    private static JournalDocument CreateValidDocument(Guid? tripImageId = null)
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

        return new JournalDocument
        {
            Version = 2,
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

    private static readonly IReadOnlySet<string> DefaultUnlocked =
        new HashSet<string>(StringComparer.Ordinal) { "AT", "IT" };

    private static JournalDocumentValidationResult Check(
        string? json,
        IReadOnlySet<Guid> imageIds,
        IReadOnlySet<string>? unlocked = null,
        IReadOnlyDictionary<string, string?>? existingStamps = null) =>
        JournalDocumentValidator.Validate(
            json,
            imageIds,
            unlocked ?? DefaultUnlocked,
            existingStamps ?? new Dictionary<string, string?>());

    private static string Json(JournalDocument doc) => JournalDocumentJson.Serialize(doc);

    private static JournalDocument EmptyDocument(int pages = 0) => new()
    {
        Pages = Enumerable.Range(0, pages).Select(i => new JournalPageDoc { Id = $"p-{i}" }).ToList()
    };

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

        var result = Check(
            JournalDocumentJson.Serialize(doc),
            new HashSet<Guid> { imageId });

        Assert.True(result.IsValid, result.Error);
        Assert.NotNull(result.Document);
    }

    [Fact]
    public void Validate_RejectsMalformedEmptyOversizedOrWrongVersion()
    {
        var emptySet = new HashSet<Guid>();

        Assert.False(Check(null, emptySet).IsValid);
        Assert.False(Check("   ", emptySet).IsValid);
        Assert.False(Check("{not-json", emptySet).IsValid);

        var wrongVersion = CreateValidDocument();
        wrongVersion.Version = 3;
        Assert.False(Check(JournalDocumentJson.Serialize(wrongVersion), emptySet).IsValid);

        // Oversized (> 512 KB) payload.
        var huge = "{\"version\":2,\"generatedDayKeys\":[],\"pages\":[],\"pad\":\"" + new string('a', 525_000) + "\"}";
        Assert.False(Check(huge, emptySet).IsValid);
    }

    [Fact]
    public void Validate_AllowsOneChapterMapAndOneMapPerDay_ButRejectsTwoForTheSameDay()
    {
        var dayA = Guid.NewGuid().ToString();
        var dayB = Guid.NewGuid().ToString();
        JournalElementDoc Map(string id, string? dayId) =>
            new() { Id = id, Type = "map", X = 10, Y = 10, W = 50, H = 40, Rotation = 0, ZIndex = 1, DayId = dayId };

        var ok = CreateValidDocument();
        ok.Pages.Add(new JournalPageDoc { Id = "page-a", Elements = [Map("map-a", dayA)] });
        ok.Pages.Add(new JournalPageDoc { Id = "page-b", Elements = [Map("map-b", dayB)] });
        Assert.True(Check(JournalDocumentJson.Serialize(ok), new HashSet<Guid>()).IsValid);

        var sameDay = CreateValidDocument();
        sameDay.Pages.Add(new JournalPageDoc { Id = "page-a", Elements = [Map("map-a", dayA)] });
        sameDay.Pages.Add(new JournalPageDoc { Id = "page-a2", Elements = [Map("map-a2", dayA.ToUpperInvariant())] });
        var rejected = Check(JournalDocumentJson.Serialize(sameDay), new HashSet<Guid>());
        Assert.False(rejected.IsValid);
        Assert.Contains("map", rejected.Error!, StringComparison.OrdinalIgnoreCase);

        var badDay = CreateValidDocument();
        badDay.Pages.Add(new JournalPageDoc { Id = "page-x", Elements = [Map("map-x", "not-a-guid")] });
        Assert.False(Check(JournalDocumentJson.Serialize(badDay), new HashSet<Guid>()).IsValid);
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

        var mapRes = Check(JournalDocumentJson.Serialize(docWithTwoMaps), new HashSet<Guid>());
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

        var stampRes = Check(JournalDocumentJson.Serialize(docWithTwoStamps), new HashSet<Guid>());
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

        Assert.True(Check(JournalDocumentJson.Serialize(docWithTwoCountries), new HashSet<Guid>()).IsValid);
    }

    [Fact]
    public void Validate_EnforcesPageAndElementCaps()
    {
        var tooManyPages = new JournalDocument
        {
            Version = 2,
            GeneratedDayKeys = [],
            Pages = Enumerable.Range(0, JournalDocumentValidator.MaxPages + 1)
                .Select(i => new JournalPageDoc { Id = $"p-{i}", Elements = [] })
                .ToList()
        };
        Assert.False(Check(JournalDocumentJson.Serialize(tooManyPages), new HashSet<Guid>()).IsValid);

        var tooManyElements = new JournalDocument
        {
            Version = 2,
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
        Assert.False(Check(JournalDocumentJson.Serialize(tooManyElements), new HashSet<Guid>()).IsValid);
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
        Assert.True(Check(JournalDocumentJson.Serialize(doc), new HashSet<Guid>()).IsValid);

        // Completely off-page (x=99, w=20 -> only 5% visible < 12% required).
        doc.Pages[0].Elements[5].X = 99;
        Assert.False(Check(JournalDocumentJson.Serialize(doc), new HashSet<Guid>()).IsValid);

        // Rotation out of range.
        doc.Pages[0].Elements[5].X = 10;
        doc.Pages[0].Elements[5].Rotation = 181;
        Assert.False(Check(JournalDocumentJson.Serialize(doc), new HashSet<Guid>()).IsValid);
    }

    [Fact]
    public void Validate_EnforcesFontScaleNoteLengthStickerIdAndTripOwnedImageAttachments()
    {
        var allowedImageId = Guid.NewGuid();
        var foreignImageId = Guid.NewGuid();

        // Foreign attachmentId rejected.
        var foreignPhotoDoc = CreateValidDocument(foreignImageId);
        var foreignRes = Check(
            JournalDocumentJson.Serialize(foreignPhotoDoc),
            new HashSet<Guid> { allowedImageId });
        Assert.False(foreignRes.IsValid);
        Assert.Contains("attachment", foreignRes.Error!, StringComparison.OrdinalIgnoreCase);

        // FontScale out of bounds [0.65, 1.85].
        var badScaleLow = CreateValidDocument();
        badScaleLow.Pages[0].Elements.Single(e => e.Type == "note").FontScale = 0.64;
        Assert.False(Check(JournalDocumentJson.Serialize(badScaleLow), new HashSet<Guid>()).IsValid);

        var badScaleHigh = CreateValidDocument();
        badScaleHigh.Pages[0].Elements.Single(e => e.Type == "note").FontScale = 1.86;
        Assert.False(Check(JournalDocumentJson.Serialize(badScaleHigh), new HashSet<Guid>()).IsValid);

        // Note text > 4,000 chars.
        var longNote = CreateValidDocument();
        longNote.Pages[0].Elements.Single(e => e.Type == "note").Text = new string('x', 4001);
        Assert.False(Check(JournalDocumentJson.Serialize(longNote), new HashSet<Guid>()).IsValid);

        // Unsupported stickerId.
        var badSticker = CreateValidDocument();
        badSticker.Pages[0].Elements.Single(e => e.Type == "sticker").StickerId = "not-a-real-sticker";
        Assert.False(Check(JournalDocumentJson.Serialize(badSticker), new HashSet<Guid>()).IsValid);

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
        Assert.False(Check(JournalDocumentJson.Serialize(unknownType), new HashSet<Guid>()).IsValid);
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

        var ok = Check(JournalDocumentJson.Serialize(doc), new HashSet<Guid> { imgId });
        Assert.True(ok.IsValid, ok.Error);

        // Reject invalid note variant.
        note.Variant = "neon";
        Assert.False(Check(JournalDocumentJson.Serialize(doc), new HashSet<Guid> { imgId }).IsValid);

        // Reject invalid sticky color.
        note.Variant = "sticky";
        note.StickyColor = "purple";
        Assert.False(Check(JournalDocumentJson.Serialize(doc), new HashSet<Guid> { imgId }).IsValid);

        // Reject width > 196.
        note.StickyColor = "sky";
        photo.W = 200;
        Assert.False(Check(JournalDocumentJson.Serialize(doc), new HashSet<Guid> { imgId }).IsValid);
    }

    [Fact]
    public void Validate_NoteStickyDesign_AcceptsCatalogIds_RejectsOthers_AndStaysAbsentWhenUnset()
    {
        var imgId = Guid.NewGuid();
        var images = new HashSet<Guid> { imgId };
        var doc = CreateValidDocument(imgId);
        var note = doc.Pages[0].Elements.Single(e => e.Type == "note");
        note.Variant = "sticky";

        var without = JournalDocumentJson.Serialize(doc);
        var unchanged = Check(without, images);
        Assert.True(unchanged.IsValid, unchanged.Error);
        Assert.DoesNotContain("stickyDesign", JournalDocumentJson.Serialize(unchanged.Document!));

        note.StickyDesign = "pinned";
        var ok = Check(JournalDocumentJson.Serialize(doc), images);
        Assert.True(ok.IsValid, ok.Error);
        Assert.Equal("pinned", ok.Document!.Pages[0].Elements.Single(e => e.Type == "note").StickyDesign);

        note.StickyDesign = "glitter";
        Assert.False(Check(JournalDocumentJson.Serialize(doc), images).IsValid);
    }

    [Fact]
    public void Validate_SupportsKeepsakeWidgets_StatsQuoteTicketWeather_AndRejectsInvalidValues()
    {
        var doc = new JournalDocument
        {
            Version = 2,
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

        var valid = Check(JournalDocumentJson.Serialize(doc), new HashSet<Guid>());
        Assert.True(valid.IsValid, valid.Error);

        // Invalid weather condition rejected.
        doc.Pages[0].Elements[3].Condition = "volcano";
        Assert.False(Check(JournalDocumentJson.Serialize(doc), new HashSet<Guid>()).IsValid);

        // Invalid ticket mode rejected.
        doc.Pages[0].Elements[3].Condition = "sunny";
        doc.Pages[0].Elements[2].Mode = "rocket";
        Assert.False(Check(JournalDocumentJson.Serialize(doc), new HashSet<Guid>()).IsValid);
    }

    private static JournalElementDoc Note(string id, string? text = "hello") => new()
    {
        Id = id, Type = "note", X = 8, Y = 8, W = 50, H = 20, Rotation = 0, ZIndex = 1, Text = text, FontScale = 1.0
    };

    private static JournalElementDoc Stamp(string id, string? country) => new()
    {
        Id = id, Type = "stamp", X = 8, Y = 8, W = 30, H = 18, Rotation = 0, ZIndex = 1, CountryCode = country
    };

    private static JournalDocument DocWith(params JournalElementDoc[] elements) => new()
    {
        Pages = [new JournalPageDoc { Id = "p-0", Elements = [.. elements] }]
    };

    [Fact]
    public void Validate_AcceptsUpTo120Pages_Rejects121()
    {
        Assert.Equal(120, JournalDocumentValidator.MaxPages);
        Assert.True(Check(Json(EmptyDocument(120)), new HashSet<Guid>()).IsValid);
        Assert.False(Check(Json(EmptyDocument(121)), new HashSet<Guid>()).IsValid);
    }

    [Fact]
    public void Validate_RejectsUnknownFillMode()
    {
        foreach (var mode in JournalFillModes.All)
        {
            var ok = EmptyDocument();
            ok.FillMode = mode;
            Assert.True(Check(Json(ok), new HashSet<Guid>()).IsValid, mode);
        }

        var bad = EmptyDocument();
        bad.FillMode = "turbo";
        Assert.False(Check(Json(bad), new HashSet<Guid>()).IsValid);
    }

    [Fact]
    public void Validate_RejectsUnknownKindOrArrangedBy()
    {
        var badKind = EmptyDocument(1);
        badKind.Pages[0].Kind = "cover";
        Assert.False(Check(Json(badKind), new HashSet<Guid>()).IsValid);

        var badArranged = EmptyDocument(1);
        badArranged.Pages[0].ArrangedBy = "robot";
        Assert.False(Check(Json(badArranged), new HashSet<Guid>()).IsValid);

        var good = EmptyDocument(3);
        good.Pages[0].Kind = JournalPageKinds.Opener;
        good.Pages[1].Kind = JournalPageKinds.Day;
        good.Pages[1].ArrangedBy = JournalArrangedBy.User;
        good.Pages[1].ManuallyPositioned = true;
        Assert.True(Check(Json(good), new HashSet<Guid>()).IsValid);
    }

    [Fact]
    public void Validate_UnknownLayoutIdOrSlotId_IsAccepted()
    {
        var doc = DocWith(Note("n-1"));
        doc.Pages[0].LayoutId = "layout-that-does-not-exist";
        doc.Pages[0].Elements[0].SlotId = "slot-that-does-not-exist";

        var result = Check(Json(doc), new HashSet<Guid>());

        Assert.True(result.IsValid, result.Error);
        Assert.Equal("layout-that-does-not-exist", result.Document!.Pages[0].LayoutId);
        Assert.Equal("slot-that-does-not-exist", result.Document.Pages[0].Elements[0].SlotId);
    }

    [Fact]
    public void Validate_RemovedDayKeys_CappedAt500AndMustBeGuids()
    {
        var atCap = EmptyDocument();
        atCap.RemovedDayKeys = Enumerable.Range(0, 500).Select(_ => Guid.NewGuid().ToString()).ToList();
        Assert.True(Check(Json(atCap), new HashSet<Guid>()).IsValid);

        var overCap = EmptyDocument();
        overCap.RemovedDayKeys = Enumerable.Range(0, 501).Select(_ => Guid.NewGuid().ToString()).ToList();
        Assert.False(Check(Json(overCap), new HashSet<Guid>()).IsValid);

        var notGuid = EmptyDocument();
        notGuid.RemovedDayKeys = ["intro"];
        Assert.False(Check(Json(notGuid), new HashSet<Guid>()).IsValid);
    }

    [Fact]
    public void Validate_NoteTextUpTo4000Chars()
    {
        Assert.True(Check(Json(DocWith(Note("n-1", new string('x', 4000)))), new HashSet<Guid>()).IsValid);
        Assert.False(Check(Json(DocWith(Note("n-1", new string('x', 4001)))), new HashSet<Guid>()).IsValid);
    }

    [Fact]
    public void Validate_V1Document_IsUpgradedBeforeValidation()
    {
        var v1 = DocWith(Note("n-1"));
        v1.Version = 1;

        var result = Check(Json(v1), new HashSet<Guid>());

        Assert.True(result.IsValid, result.Error);
        Assert.Equal(2, result.Document!.Version);
        Assert.Equal(JournalArrangedBy.User, result.Document.Pages[0].ArrangedBy);
    }

    [Fact]
    public void Validate_NewStamp_RequiresUnlockedCountry()
    {
        var doc = DocWith(Stamp("s-1", "FR"));
        var locked = Check(Json(doc), new HashSet<Guid>(), unlocked: new HashSet<string> { "AT" });
        Assert.False(locked.IsValid);
        Assert.Contains("s-1", locked.Error!);
        Assert.Contains("FR", locked.Error!);

        var unlocked = Check(Json(doc), new HashSet<Guid>(), unlocked: new HashSet<string> { "AT", "FR" });
        Assert.True(unlocked.IsValid, unlocked.Error);

        var lowerCase = DocWith(Stamp("s-1", "fr"));
        Assert.True(Check(Json(lowerCase), new HashSet<Guid>(), unlocked: new HashSet<string> { "FR" }).IsValid);
    }

    [Fact]
    public void Validate_ExistingStamp_StaysValidWhenCountryNoLongerUnlocked()
    {
        var doc = DocWith(Stamp("s-1", "FR"));

        var result = Check(
            Json(doc),
            new HashSet<Guid>(),
            unlocked: new HashSet<string>(),
            existingStamps: new Dictionary<string, string?> { ["s-1"] = "FR" });

        Assert.True(result.IsValid, result.Error);

        var dup = DocWith(Stamp("s-1", "FR"), Stamp("s-2", "fr"));
        Assert.False(Check(
            Json(dup),
            new HashSet<Guid>(),
            unlocked: new HashSet<string> { "FR" },
            existingStamps: new Dictionary<string, string?> { ["s-1"] = "FR", ["s-2"] = "FR" }).IsValid);
    }

    [Fact]
    public void Validate_NewStampWithoutCountry_IsRejected()
    {
        var doc = DocWith(Stamp("s-1", null));

        Assert.False(Check(Json(doc), new HashSet<Guid>()).IsValid);
        Assert.True(Check(
            Json(doc),
            new HashSet<Guid>(),
            existingStamps: new Dictionary<string, string?> { ["s-1"] = null }).IsValid);
    }

    [Fact]
    public void Validate_ExistingStampIdWithChangedCountry_IsTreatedAsNew()
    {
        var stored = new Dictionary<string, string?> { ["s-1"] = "AT" };
        var locked = new HashSet<string> { "AT" };

        var toLocked = Check(Json(DocWith(Stamp("s-1", "IT"))), new HashSet<Guid>(), locked, stored);
        Assert.False(toLocked.IsValid);
        Assert.Contains("IT", toLocked.Error!);

        var toUnlocked = Check(Json(DocWith(Stamp("s-1", "IT"))), new HashSet<Guid>(), new HashSet<string> { "AT", "IT" }, stored);
        Assert.True(toUnlocked.IsValid, toUnlocked.Error);
    }

    [Fact]
    public void Validate_LegacyStampCannotGainLockedCountry()
    {
        var stored = new Dictionary<string, string?> { ["s-1"] = null };

        var gained = Check(Json(DocWith(Stamp("s-1", "IT"))), new HashSet<Guid>(), new HashSet<string>(), stored);
        Assert.False(gained.IsValid);

        Assert.True(Check(Json(DocWith(Stamp("s-1", null))), new HashSet<Guid>(), new HashSet<string>(), stored).IsValid);
    }
}
