using Wegmarkerl.Businesslogic.Rules;
using Xunit;

namespace Wegmarkerl.Businesslogic.Tests;

public sealed class JournalBookDocumentTests
{
    private static readonly IReadOnlySet<Guid> NoPhotos = new HashSet<Guid>();

    private static JournalBookValidationResult Check(JournalBookDocument doc, IReadOnlySet<Guid>? photos = null) =>
        JournalBookDocumentValidator.Validate(JournalBookDocumentJson.Serialize(doc), photos ?? NoPhotos);

    private static JournalElementDoc Sticker(string id) =>
        new() { Id = id, Type = "sticker", X = 10, Y = 10, W = 18, H = 10, ZIndex = 1, StickerId = "washi-tape" };

    private static JournalElementDoc Photo(string id, Guid attachmentId)
    {
        var photo = JournalBuilders.Photo(id, attachmentId).Placed(10, 10, 30, 30, 2);
        photo.Frame = "polaroid";
        return photo;
    }

    [Fact]
    public void BookDoc_Default_IsValid()
    {
        var doc = JournalBookDocument.CreateDefault();

        var result = Check(doc);

        Assert.True(result.IsValid, result.Error);
        Assert.Equal(3, doc.Version);
        Assert.Null(doc.Cover.Title);
        Assert.Null(doc.Cover.NameLine);
        Assert.Contains(doc.Cover.Linen, JournalCatalog.Linens);
        Assert.Contains(doc.Cover.Foil, JournalCatalog.Foils);
        Assert.Contains(doc.Cover.Emblem, JournalCatalog.Emblems);
        Assert.Contains(doc.Cover.Front, JournalCatalog.Fronts);
    }

    [Theory]
    [InlineData("linen")]
    [InlineData("foil")]
    [InlineData("emblem")]
    [InlineData("front")]
    public void BookDoc_RejectsUnknownLinenFoilEmblemFront(string field)
    {
        var doc = JournalBookDocument.CreateDefault();
        switch (field)
        {
            case "linen": doc.Cover.Linen = "neon-pink"; break;
            case "foil": doc.Cover.Foil = "gold"; break;
            case "emblem": doc.Cover.Emblem = "anchor"; break;
            default: doc.Cover.Front = "hologram"; break;
        }

        Assert.False(Check(doc).IsValid);
    }

    [Fact]
    public void BookDoc_EnforcesTextLimits()
    {
        var at = (Action<JournalBookDocument> set) =>
        {
            var doc = JournalBookDocument.CreateDefault();
            set(doc);
            return Check(doc);
        };

        Assert.True(at(d => d.Cover.Title = new string('t', 80)).IsValid);
        Assert.False(at(d => d.Cover.Title = new string('t', 81)).IsValid);
        Assert.True(at(d => d.Cover.NameLine = new string('n', 80)).IsValid);
        Assert.False(at(d => d.Cover.NameLine = new string('n', 81)).IsValid);
        Assert.True(at(d => d.Bookplate.NameOverride = new string('b', 80)).IsValid);
        Assert.False(at(d => d.Bookplate.NameOverride = new string('b', 81)).IsValid);
        Assert.True(at(d => d.Contents.Heading = new string('h', 80)).IsValid);
        Assert.False(at(d => d.Contents.Heading = new string('h', 81)).IsValid);
        Assert.True(at(d => d.Contents.Dedication = new string('d', 160)).IsValid);
        Assert.False(at(d => d.Contents.Dedication = new string('d', 161)).IsValid);
        Assert.True(at(d => d.Contents.Chapters[Guid.NewGuid().ToString()] = new JournalBookChapterEntryDoc { Title = new string('c', 80) }).IsValid);
        Assert.False(at(d => d.Contents.Chapters[Guid.NewGuid().ToString()] = new JournalBookChapterEntryDoc { Title = new string('c', 81) }).IsValid);
        Assert.False(at(d => d.Cover.Title = "bad\0title").IsValid);
    }

    [Fact]
    public void BookDoc_RejectsChapterKeysThatAreNotTripIds_AndMoreThan500Entries()
    {
        var badKey = JournalBookDocument.CreateDefault();
        badKey.Contents.Chapters["not-a-guid"] = new JournalBookChapterEntryDoc();
        Assert.False(Check(badKey).IsValid);

        var atLimit = JournalBookDocument.CreateDefault();
        for (var i = 0; i < 500; i++)
        {
            atLimit.Contents.Chapters[Guid.NewGuid().ToString()] = new JournalBookChapterEntryDoc { Hidden = true };
        }
        Assert.True(Check(atLimit).IsValid);

        atLimit.Contents.Chapters[Guid.NewGuid().ToString()] = new JournalBookChapterEntryDoc();
        Assert.False(Check(atLimit).IsValid);
    }

    [Fact]
    public void BookDoc_RejectsDecorTypeOtherThanPhotoOrSticker()
    {
        var doc = JournalBookDocument.CreateDefault();
        doc.Contents.Decor.Add(new JournalElementDoc
        {
            Id = "n1", Type = "note", X = 10, Y = 10, W = 30, H = 20, ZIndex = 1, Text = "hello", FontScale = 1.0
        });

        var result = Check(doc);

        Assert.False(result.IsValid);
        Assert.Contains("photo or sticker", result.Error);
    }

    [Fact]
    public void BookDoc_DecorGoesThroughElementRules()
    {
        var photoId = Guid.NewGuid();
        var ok = JournalBookDocument.CreateDefault();
        ok.Contents.Decor.Add(Sticker("s1"));
        ok.Contents.Decor.Add(Photo("p1", photoId));
        Assert.True(Check(ok, new HashSet<Guid> { photoId }).IsValid);

        var unreadablePhoto = Check(ok, NoPhotos);
        Assert.False(unreadablePhoto.IsValid);

        var badSticker = JournalBookDocument.CreateDefault();
        var s = Sticker("s2");
        s.StickerId = "not-a-sticker";
        badSticker.Contents.Decor.Add(s);
        Assert.False(Check(badSticker).IsValid);

        var duplicate = JournalBookDocument.CreateDefault();
        duplicate.Contents.Decor.Add(Sticker("dup"));
        duplicate.Contents.Decor.Add(Sticker("dup"));
        Assert.False(Check(duplicate).IsValid);
    }

    [Fact]
    public void BookDoc_RejectsMoreThan40Decor()
    {
        var doc = JournalBookDocument.CreateDefault();
        for (var i = 0; i < 40; i++)
        {
            doc.Contents.Decor.Add(Sticker($"s{i}"));
        }
        Assert.True(Check(doc).IsValid);

        doc.Contents.Decor.Add(Sticker("s40"));
        Assert.False(Check(doc).IsValid);
    }

    [Theory]
    [InlineData(0, 1, 1, true)]
    [InlineData(0.25, 0.75, 3, true)]
    [InlineData(-0.01, 0.5, 1, false)]
    [InlineData(0.5, 1.01, 1, false)]
    [InlineData(0.5, 0.5, 0.99, false)]
    [InlineData(0.5, 0.5, 3.01, false)]
    public void BookDoc_CoverPhotoFit_IsAcceptedOnlyInsideItsLimits(double x, double y, double zoom, bool valid)
    {
        var photoId = Guid.NewGuid();
        var doc = JournalBookDocument.CreateDefault();
        doc.Cover.PhotoAttachmentId = photoId;
        doc.Cover.PhotoFit = new JournalPhotoFitDoc { X = x, Y = y, Zoom = zoom };

        Assert.Equal(valid, Check(doc, new HashSet<Guid> { photoId }).IsValid);
    }

    [Fact]
    public void BookDoc_CoverPhotoFit_IsStoredAndAbsentByDefault()
    {
        var doc = JournalBookDocument.CreateDefault();
        Assert.DoesNotContain("photoFit", JournalBookDocumentJson.Serialize(doc));

        doc.Cover.PhotoFit = new JournalPhotoFitDoc { X = 0.2, Y = 0.8, Zoom = 1.5 };
        var fit = Check(doc).Document!.Cover.PhotoFit!;

        Assert.Equal((0.2, 0.8, 1.5), (fit.X, fit.Y, fit.Zoom));
    }

    [Fact]
    public void BookDoc_CoverPhoto_MustBeInReadableSet()
    {
        var photoId = Guid.NewGuid();
        var doc = JournalBookDocument.CreateDefault();
        doc.Cover.PhotoAttachmentId = photoId;

        Assert.True(Check(doc, new HashSet<Guid> { photoId }).IsValid);
        Assert.False(Check(doc, NoPhotos).IsValid);
    }

    [Fact]
    public void BookDoc_Over64Kb_Rejected()
    {
        var doc = JournalBookDocument.CreateDefault();
        for (var i = 0; i < 40; i++)
        {
            var sticker = Sticker($"s{i}");
            sticker.Caption = new string('x', 240);
            doc.Contents.Decor.Add(sticker);
        }
        for (var i = 0; i < 450; i++)
        {
            doc.Contents.Chapters[Guid.NewGuid().ToString()] = new JournalBookChapterEntryDoc { Title = new string('t', 80) };
        }
        var json = JournalBookDocumentJson.Serialize(doc);
        Assert.True(System.Text.Encoding.UTF8.GetByteCount(json) > JournalBookDocumentValidator.MaxDocumentUtf8Bytes);

        var result = JournalBookDocumentValidator.Validate(json, NoPhotos);

        Assert.False(result.IsValid);
        Assert.Contains("maximum size", result.Error);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("{not json")]
    [InlineData("{\"version\":2}")]
    [InlineData("{\"version\":4}")]
    public void BookDoc_EmptyMalformedOrUnsupportedVersion_Rejected(string? json) =>
        Assert.False(JournalBookDocumentValidator.Validate(json, NoPhotos).IsValid);

    [Fact]
    public void BookDoc_ReferencedPhotoIds_CollectsCoverAndDecorPhotos_AndToleratesGarbage()
    {
        var cover = Guid.NewGuid();
        var decor = Guid.NewGuid();
        var doc = JournalBookDocument.CreateDefault();
        doc.Cover.PhotoAttachmentId = cover;
        doc.Contents.Decor.Add(Photo("p1", decor));
        doc.Contents.Decor.Add(Sticker("s1"));

        var ids = JournalBookDocumentValidator.ReferencedPhotoIds(JournalBookDocumentJson.Serialize(doc));

        Assert.Equal(new[] { cover, decor }.OrderBy(g => g), ids.OrderBy(g => g));
        Assert.Empty(JournalBookDocumentValidator.ReferencedPhotoIds("{garbage"));
    }

    private const string V1Json = """
        {"version":1,"cover":{"title":"Alps","nameLine":"Ada","linen":"navy","foil":"silver","emblem":"wave","front":"label","photoAttachmentId":"11111111-1111-1111-1111-111111111111"},
         "bookplate":{"nameOverride":"Ada's"},
         "contents":{"heading":"H","dedication":"D","chapters":{"22222222-2222-2222-2222-222222222222":{"title":"T","hidden":true}},"decor":[{"id":"s1","type":"sticker","x":10,"y":10,"w":18,"h":10,"zIndex":1,"stickerId":"washi-tape"}]}}
        """;

    private static JournalBookDocument Marked(params JournalMarkerDoc[] markers)
    {
        var doc = JournalBookDocument.CreateDefault();
        doc.Markers.AddRange(markers);
        return doc;
    }

    private static JournalMarkerDoc Sticky(string id = "m1", double x = 20, double y = 20, double w = 20, double rotation = 0, string text = "hi") => new()
    {
        Id = id, Kind = "sticky", Anchor = new JournalMarkerAnchorDoc { ChapterTripId = Guid.NewGuid().ToString(), PageId = "pg1" },
        X = x, Y = y, W = w, Rotation = rotation, Tint = "butter", Text = text
    };

    private static JournalMarkerDoc Ribbon(string id = "r1") => new()
    {
        Id = id, Kind = "ribbon", Anchor = new JournalMarkerAnchorDoc { ChapterTripId = Guid.NewGuid().ToString(), PageId = "pg1" },
        Edge = "top", Offset = 40, Colour = "oxblood"
    };

    private static JournalMarkerDoc Tab(string id = "t1") => new()
    {
        Id = id, Kind = "tab", Anchor = new JournalMarkerAnchorDoc { ChapterTripId = Guid.NewGuid().ToString() },
        Edge = "right", Offset = 10, Colour = "brass", Text = "Day 1"
    };

    [Fact]
    public void Upgrade_V1_GivesV3WithDefaults_KeepsEveryV1Field_AndDoesNotMutateInput()
    {
        var raw = System.Text.Json.JsonSerializer.Deserialize<JournalBookDocument>(V1Json, JournalDocumentJson.SerializerOptions)!;
        var before = JournalBookDocumentJson.Serialize(raw);

        var doc = JournalBookDocumentUpgrade.ToCurrent(raw);

        Assert.Equal(before, JournalBookDocumentJson.Serialize(raw));
        Assert.Equal(1, raw.Version);
        Assert.Equal(3, doc.Version);
        Assert.Equal(("Alps", "Ada", "navy", "silver", "wave", "label"),
            (doc.Cover.Title, doc.Cover.NameLine, doc.Cover.Linen, doc.Cover.Foil, doc.Cover.Emblem, doc.Cover.Front));
        Assert.Equal(Guid.Parse("11111111-1111-1111-1111-111111111111"), doc.Cover.PhotoAttachmentId);
        Assert.Equal(JournalCatalog.DefaultLabelShape, doc.Cover.LabelShape);
        Assert.Equal(JournalCatalog.DefaultLabelPaper, doc.Cover.LabelPaper);
        Assert.Equal(JournalCatalog.DefaultWindowShape, doc.Cover.WindowShape);
        Assert.Equal("Ada's", doc.Bookplate.NameOverride);
        Assert.Equal(JournalCatalog.DefaultBookplateDesign, doc.Bookplate.Design);
        Assert.Null(doc.Bookplate.Note);
        Assert.Empty(doc.Bookplate.Decor);
        Assert.Equal(("H", "D"), (doc.Contents.Heading, doc.Contents.Dedication));
        Assert.Equal(JournalCatalog.DefaultContentsDesign, doc.Contents.Design);
        Assert.Null(doc.Contents.Days);
        var entry = Assert.Single(doc.Contents.Chapters).Value;
        Assert.Equal(("T", true, null, null), (entry.Title, entry.Hidden, entry.Colour, entry.Divider));
        Assert.Single(doc.Contents.Decor);
        Assert.Empty(doc.Markers);
    }

    [Fact]
    public void Defaults_AreTheFirstCatalogOptions()
    {
        var doc = JournalBookDocument.CreateDefault();

        Assert.Equal("plate", doc.Cover.LabelShape);
        Assert.Equal("ivory", doc.Cover.LabelPaper);
        Assert.Equal("rect", doc.Cover.WindowShape);
        Assert.Equal("ledger", doc.Contents.Design);
        Assert.Equal("ex-libris", doc.Bookplate.Design);
    }

    [Fact]
    public void Validate_V1Json_IsAcceptedAndComesBackAsV3()
    {
        var photo = Guid.Parse("11111111-1111-1111-1111-111111111111");

        var result = JournalBookDocumentValidator.Validate(V1Json, new HashSet<Guid> { photo });

        Assert.True(result.IsValid, result.Error);
        Assert.Equal(3, result.Document!.Version);
        Assert.Equal(photo, Assert.Single(JournalBookDocumentValidator.ReferencedPhotoIds(V1Json)));
    }

    [Fact]
    public void TryDeserialize_V1_YieldsV3_AndV2IsLeftForTheValidatorToReject()
    {
        Assert.Equal(3, JournalBookDocumentJson.TryDeserialize(V1Json)!.Version);
        Assert.False(JournalBookDocumentValidator.Validate(V1Json.Replace("\"version\":1", "\"version\":2"), NoPhotos).IsValid);
    }

    [Fact]
    public void V3_RoundTripsEveryNewField()
    {
        var doc = JournalBookDocument.CreateDefault();
        doc.Cover.LabelShape = "oval";
        doc.Cover.LabelPaper = "ochre";
        doc.Cover.WindowShape = "arch";
        doc.Bookplate.Design = "library-card";
        doc.Bookplate.Note = "If found, please return to Graz";
        doc.Bookplate.Decor.Add(Sticker("b1"));
        doc.Contents.Design = "index";
        doc.Contents.Days = "all";
        doc.Contents.Chapters[Guid.NewGuid().ToString()] = new JournalBookChapterEntryDoc { Colour = "brass", Divider = "flag" };
        doc.Markers.AddRange([Sticky(), Ribbon(), Tab()]);

        var result = Check(doc);

        Assert.True(result.IsValid, result.Error);
        Assert.Equal(JournalBookDocumentJson.Serialize(doc), JournalBookDocumentJson.Serialize(result.Document!));
    }

    [Theory]
    [InlineData("labelShape")]
    [InlineData("labelPaper")]
    [InlineData("windowShape")]
    [InlineData("bookplateDesign")]
    [InlineData("contentsDesign")]
    [InlineData("days")]
    [InlineData("colour")]
    [InlineData("divider")]
    public void V3_RejectsUnknownOptionIds(string field)
    {
        var doc = JournalBookDocument.CreateDefault();
        var entry = new JournalBookChapterEntryDoc();
        doc.Contents.Chapters[Guid.NewGuid().ToString()] = entry;
        switch (field)
        {
            case "labelShape": doc.Cover.LabelShape = "star"; break;
            case "labelPaper": doc.Cover.LabelPaper = "neon"; break;
            case "windowShape": doc.Cover.WindowShape = "hexagon"; break;
            case "bookplateDesign": doc.Bookplate.Design = "stamp"; break;
            case "contentsDesign": doc.Contents.Design = "scroll"; break;
            case "days": doc.Contents.Days = "some"; break;
            case "colour": entry.Colour = "pink"; break;
            default: entry.Divider = "ribbon"; break;
        }

        Assert.False(Check(doc).IsValid);
    }

    [Fact]
    public void V3_BookplateNoteAndDecorFollowTheTextAndDecorRules()
    {
        var at = (Action<JournalBookDocument> set) => { var d = JournalBookDocument.CreateDefault(); set(d); return Check(d); };
        var photo = Guid.NewGuid();

        Assert.True(at(d => d.Bookplate.Note = new string('n', 80)).IsValid);
        Assert.False(at(d => d.Bookplate.Note = new string('n', 81)).IsValid);
        Assert.False(at(d => d.Bookplate.Note = "bad\0note").IsValid);
        Assert.True(at(d => { for (var i = 0; i < 40; i++) d.Bookplate.Decor.Add(Sticker($"s{i}")); }).IsValid);
        Assert.False(at(d => { for (var i = 0; i < 41; i++) d.Bookplate.Decor.Add(Sticker($"s{i}")); }).IsValid);
        Assert.False(at(d => d.Bookplate.Decor.Add(new JournalElementDoc { Id = "n", Type = "note", Text = "x", FontScale = 1, W = 20, H = 10 })).IsValid);
        Assert.False(at(d => d.Bookplate.Decor.Add(Photo("p1", photo))).IsValid);
        Assert.True(Check(DocWithBookplatePhoto(photo), new HashSet<Guid> { photo }).IsValid);
    }

    private static JournalBookDocument DocWithBookplatePhoto(Guid photo)
    {
        var doc = JournalBookDocument.CreateDefault();
        doc.Bookplate.Decor.Add(Photo("p1", photo));
        return doc;
    }

    [Theory]
    [InlineData(12.0, null, true)]
    [InlineData(null, "navy", true)]
    [InlineData(-100.0, "brass", true)]
    [InlineData(null, null, false)]
    [InlineData(null, "pink", false)]
    [InlineData(null, "", false)]
    [InlineData(101.0, "navy", false)]
    public void Ribbon_TakesAPlaceAColourOrBoth(double? x, string? colour, bool valid)
    {
        var doc = JournalBookDocument.CreateDefault();
        doc.Ribbon = new JournalBookRibbonDoc { X = x, Colour = colour };
        Assert.Equal(valid, Check(doc).IsValid);
    }

    [Fact]
    public void Markers_AtMost60()
    {
        var sixty = Enumerable.Range(0, 60).Select(i => Ribbon($"r{i}")).ToArray();
        Assert.True(Check(Marked(sixty)).IsValid);
        Assert.False(Check(Marked([.. sixty, Ribbon("r60")])).IsValid);
    }

    [Fact]
    public void Markers_IdsMustBeUniqueAndValid()
    {
        Assert.False(Check(Marked(Ribbon("x"), Tab("x"))).IsValid);
        Assert.False(Check(Marked(Ribbon(""))).IsValid);
        Assert.False(Check(Marked(Ribbon(new string('i', 65)))).IsValid);
        Assert.True(Check(Marked(Ribbon(new string('i', 64)))).IsValid);
    }

    [Fact]
    public void Sticky_TextAtMost280_NoNul_AndRequired()
    {
        Assert.True(Check(Marked(Sticky(text: new string('t', 280)))).IsValid);
        Assert.False(Check(Marked(Sticky(text: new string('t', 281)))).IsValid);
        Assert.False(Check(Marked(Sticky(text: "a\0b"))).IsValid);
        var none = Sticky();
        none.Text = null;
        Assert.False(Check(Marked(none)).IsValid);
    }

    [Fact]
    public void Sticky_WidthAndRotationStayInTheCatalogRange()
    {
        var limits = JournalCatalog.Markers;
        Assert.True(Check(Marked(Sticky(w: limits.MinW, rotation: limits.MinRotation))).IsValid);
        Assert.True(Check(Marked(Sticky(w: limits.MaxW, x: 10, y: 10, rotation: limits.MaxRotation))).IsValid);
        Assert.False(Check(Marked(Sticky(w: limits.MinW - 1))).IsValid);
        Assert.False(Check(Marked(Sticky(w: limits.MaxW + 1))).IsValid);
        Assert.False(Check(Marked(Sticky(rotation: limits.MaxRotation + 1))).IsValid);
        Assert.False(Check(Marked(Sticky(rotation: limits.MinRotation - 1))).IsValid);
    }

    [Theory]
    [InlineData("left")]
    [InlineData("right")]
    [InlineData("top")]
    [InlineData("bottom")]
    public void Sticky_OverhangUpToHalfSideways_And45PercentUpAndDown_IsAccepted_BeyondIsRejected(string edge)
    {
        var w = 20.0;
        var side = edge is "left" or "right" ? 0.5 : 0.45;
        var h = w * JournalCatalog.Markers.StageW / JournalCatalog.Markers.StageH;
        JournalMarkerDoc At(double overhangFactor) => edge switch
        {
            "left" => Sticky(x: -side * w * overhangFactor, w: w),
            "right" => Sticky(x: 100 - w + side * w * overhangFactor, w: w),
            "top" => Sticky(y: -side * h * overhangFactor, w: w),
            _ => Sticky(y: 100 - h + side * h * overhangFactor, w: w)
        };

        Assert.True(Check(Marked(At(1))).IsValid);
        Assert.False(Check(Marked(At(1.05))).IsValid);
    }

    [Theory]
    [InlineData("NaN")]
    [InlineData("Infinity")]
    [InlineData("-Infinity")]
    public void Markers_RejectNonFiniteNumbers(string literal)
    {
        var json = JournalBookDocumentJson.Serialize(Marked(Sticky())).Replace("\"x\":20", $"\"x\":{literal}");
        Assert.Contains(literal, json);

        Assert.False(JournalBookDocumentValidator.Validate(json, NoPhotos).IsValid);
    }

    [Fact]
    public void Markers_RejectUnknownKindEdgeColourTintAndFrontMatter()
    {
        var kind = Ribbon(); kind.Kind = "stamp";
        var edge = Ribbon(); edge.Edge = "middle";
        var colour = Ribbon(); colour.Colour = "pink";
        var tint = Sticky(); tint.Tint = "red";
        var front = Ribbon(); front.Anchor = new JournalMarkerAnchorDoc { FrontMatter = "index" };
        foreach (var bad in new[] { kind, edge, colour, tint, front })
        {
            Assert.False(Check(Marked(bad)).IsValid, bad.Id);
        }
    }

    [Fact]
    public void Ribbon_OffsetIsPagePercent()
    {
        var at = (double offset) => { var r = Ribbon(); r.Offset = offset; return Check(Marked(r)).IsValid; };
        Assert.True(at(0));
        Assert.True(at(100));
        Assert.False(at(-0.1));
        Assert.False(at(100.1));
    }

    [Fact]
    public void Anchor_ExactlyOneOfChapterOrFrontMatter()
    {
        var both = Ribbon(); both.Anchor!.FrontMatter = "cover";
        var neither = Ribbon(); neither.Anchor = new JournalMarkerAnchorDoc();
        var missing = Ribbon(); missing.Anchor = null;
        var badTrip = Ribbon(); badTrip.Anchor!.ChapterTripId = "nope";
        var front = Ribbon(); front.Anchor = new JournalMarkerAnchorDoc { FrontMatter = "bookplate" };
        var frontWithPage = Ribbon(); frontWithPage.Anchor = new JournalMarkerAnchorDoc { FrontMatter = "cover", PageId = "pg" };
        var longPage = Ribbon(); longPage.Anchor!.PageId = new string('p', 65);

        Assert.True(Check(Marked(front)).IsValid);
        foreach (var bad in new[] { both, neither, missing, badTrip, frontWithPage, longPage })
        {
            Assert.False(Check(Marked(bad)).IsValid);
        }
    }

    [Fact]
    public void RibbonAndSticky_NeedAPageOrFrontMatter_ButATabMayAnchorToAChapter()
    {
        var pageless = new JournalMarkerAnchorDoc { ChapterTripId = Guid.NewGuid().ToString() };
        var ribbon = Ribbon(); ribbon.Anchor = pageless;
        var sticky = Sticky(); sticky.Anchor = pageless;

        Assert.False(Check(Marked(ribbon)).IsValid);
        Assert.False(Check(Marked(sticky)).IsValid);
        Assert.True(Check(Marked(Tab())).IsValid);
    }

    [Fact]
    public void Markers_RejectFieldsThatDoNotBelongToTheKind()
    {
        var ribbonText = Ribbon(); ribbonText.Text = "no";
        var ribbonX = Ribbon(); ribbonX.X = 1;
        var ribbonTint = Ribbon(); ribbonTint.Tint = "rose";
        var tabRotation = Tab(); tabRotation.Rotation = 3;
        var tabLongText = Tab(); tabLongText.Text = new string('t', 81);
        var stickyEdge = Sticky(); stickyEdge.Edge = "top";
        var stickyOffset = Sticky(); stickyOffset.Offset = 5;
        var stickyColour = Sticky(); stickyColour.Colour = "navy";

        foreach (var bad in new[] { ribbonText, ribbonX, ribbonTint, tabRotation, tabLongText, stickyEdge, stickyOffset, stickyColour })
        {
            Assert.False(Check(Marked(bad)).IsValid);
        }
        var tab80 = Tab(); tab80.Text = new string('t', 80);
        Assert.True(Check(Marked(tab80)).IsValid);
    }

    [Theory]
    [InlineData("plain")]
    [InlineData("taped")]
    [InlineData("lined")]
    [InlineData("folded")]
    [InlineData("pinned")]
    [InlineData("torn")]
    public void Sticky_AcceptsEveryDesignWithHeaderAndTitle_AndRoundTripsThem(string design)
    {
        var sticky = Sticky();
        sticky.Design = design;
        sticky.Header = true;
        sticky.Title = new string('t', 80);

        var result = Check(Marked(sticky));

        Assert.True(result.IsValid, result.Error);
        var stored = Assert.Single(result.Document!.Markers);
        Assert.Equal((design, true, sticky.Title), (stored.Design, stored.Header, stored.Title));
    }

    [Fact]
    public void Sticky_RejectsUnknownDesign_AndTitleTooLongOrWithNul()
    {
        var design = Sticky(); design.Design = "glitter";
        var empty = Sticky(); empty.Design = "";
        var longTitle = Sticky(); longTitle.Title = new string('t', 81);
        var nul = Sticky(); nul.Title = "a\0b";

        foreach (var bad in new[] { design, empty, nul, longTitle })
        {
            var json = JournalBookDocumentJson.Serialize(Marked(bad));
            Assert.False(JournalBookDocumentValidator.Validate(json, NoPhotos).IsValid, json);
        }
    }

    [Theory]
    [InlineData("design")]
    [InlineData("header")]
    [InlineData("title")]
    public void RibbonAndTab_RejectStickyOnlyFields(string field)
    {
        foreach (var marker in new[] { Ribbon(), Tab() })
        {
            if (field == "design") marker.Design = "plain";
            if (field == "header") marker.Header = false;
            if (field == "title") marker.Title = "x";

            Assert.False(Check(Marked(marker)).IsValid, $"{marker.Kind}/{field}");
        }
    }

    [Theory]
    [InlineData(-100, true)]
    [InlineData(0, true)]
    [InlineData(100, true)]
    [InlineData(-100.1, false)]
    [InlineData(100.1, false)]
    public void BookRibbon_XRunsFromMinus100To100(double x, bool valid)
    {
        var doc = JournalBookDocument.CreateDefault();
        doc.Ribbon = new JournalBookRibbonDoc { X = x };

        var result = Check(doc);

        Assert.Equal(valid, result.IsValid);
        if (valid)
        {
            Assert.Equal(x, result.Document!.Ribbon!.X);
        }
    }

    [Theory]
    [InlineData("{}", false)]
    [InlineData("{\"x\":null}", false)]
    [InlineData("{\"x\":1e999}", false)]
    [InlineData("null", true)]
    public void BookRibbon_NeedsAFiniteX_OrIsAbsent(string ribbon, bool valid)
    {
        var json = JournalBookDocumentJson.Serialize(JournalBookDocument.CreateDefault());
        json = json[..^1] + $",\"ribbon\":{ribbon}}}";

        Assert.Equal(valid, JournalBookDocumentValidator.Validate(json, NoPhotos).IsValid);
    }

    [Fact]
    public void Book_WithoutTheNewFields_RoundTripsUnchanged()
    {
        var doc = Marked(Sticky(), Ribbon(), Tab());
        var json = JournalBookDocumentJson.Serialize(doc);

        var result = JournalBookDocumentValidator.Validate(json, NoPhotos);

        Assert.True(result.IsValid, result.Error);
        Assert.Equal(json, JournalBookDocumentJson.Serialize(result.Document!));
        foreach (var name in new[] { "\"ribbon\":{", "\"design\":\"plain\"", "\"header\"", "\"title\":\"" })
        {
            Assert.DoesNotContain(name, JsonMarkers(json));
        }
    }

    private static string JsonMarkers(string json) => json[json.IndexOf("\"markers\"", StringComparison.Ordinal)..];

    [Fact]
    public void ReferencedPhotoIds_IncludesBookplateDecorPhotos()
    {
        var cover = Guid.NewGuid();
        var contents = Guid.NewGuid();
        var plate = Guid.NewGuid();
        var doc = JournalBookDocument.CreateDefault();
        doc.Cover.PhotoAttachmentId = cover;
        doc.Contents.Decor.Add(Photo("p1", contents));
        doc.Bookplate.Decor.Add(Photo("p2", plate));
        doc.Bookplate.Decor.Add(Sticker("s1"));

        var ids = JournalBookDocumentValidator.ReferencedPhotoIds(JournalBookDocumentJson.Serialize(doc));

        Assert.Equal(new[] { cover, contents, plate }.OrderBy(g => g), ids.OrderBy(g => g));
    }

    [Fact]
    public void RemovePhotos_ClearsCoverAndBothDecorLists_AndReportsWhetherAnythingChanged()
    {
        var gone = Guid.NewGuid();
        var kept = Guid.NewGuid();
        var doc = JournalBookDocument.CreateDefault();
        doc.Cover.PhotoAttachmentId = gone;
        doc.Cover.PhotoFit = new JournalPhotoFitDoc { X = 0.2, Y = 0.5, Zoom = 2 };
        doc.Contents.Decor.AddRange([Photo("p1", gone), Photo("p2", kept), Sticker("s1")]);
        doc.Bookplate.Decor.AddRange([Photo("p3", gone), Sticker("s2")]);

        Assert.True(JournalBookAttachmentReferences.RemovePhotos(doc, id => id == gone));

        Assert.Null(doc.Cover.PhotoAttachmentId);
        Assert.Null(doc.Cover.PhotoFit);
        Assert.Equal(["p2", "s1"], doc.Contents.Decor.Select(e => e.Id));
        Assert.Equal(["s2"], doc.Bookplate.Decor.Select(e => e.Id));
        Assert.False(JournalBookAttachmentReferences.RemovePhotos(doc, id => id == gone));
    }
}
