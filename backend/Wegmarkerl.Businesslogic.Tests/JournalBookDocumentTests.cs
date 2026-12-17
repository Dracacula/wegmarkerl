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

    private static JournalElementDoc Photo(string id, Guid attachmentId) =>
        new() { Id = id, Type = "photo", X = 10, Y = 10, W = 30, H = 30, ZIndex = 2, AttachmentId = attachmentId.ToString(), Frame = "polaroid" };

    [Fact]
    public void BookDoc_Default_IsValid()
    {
        var doc = JournalBookDocument.CreateDefault();

        var result = Check(doc);

        Assert.True(result.IsValid, result.Error);
        Assert.Equal(1, doc.Version);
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
}
