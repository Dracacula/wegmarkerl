using Wegmarkerl.Businesslogic.Helpers;
using Wegmarkerl.Businesslogic.Rules;
using Xunit;

namespace Wegmarkerl.Businesslogic.Tests;

public sealed class JournalDocumentImportTests
{
    private static readonly Guid OldDay = Guid.NewGuid();
    private static readonly Guid NewDay = Guid.NewGuid();
    private static readonly Guid LostDay = Guid.NewGuid();
    private static readonly Guid OldImage = Guid.NewGuid();
    private static readonly Guid NewImage = Guid.NewGuid();
    private static readonly Guid LostImage = Guid.NewGuid();

    private static (JournalDocument Document, List<(string, JournalImportDrop)> Drops) Import(JournalDocument source)
    {
        var drops = new List<(string, JournalImportDrop)>();
        var json = JournalDocumentImport.Remap(
            JournalDocumentJson.Serialize(source),
            new Dictionary<Guid, Guid> { [OldDay] = NewDay },
            new Dictionary<Guid, Guid> { [OldImage] = NewImage },
            new HashSet<Guid> { NewImage },
            (id, reason) => drops.Add((id, reason)));
        return (JournalDocumentJson.TryDeserialize(json)!, drops);
    }

    private static JournalElementDoc Element(string id, string type) => new() { Id = id, Type = type, X = 10, Y = 10, W = 20, H = 20 };

    [Fact]
    public void RemapsDaysAndImagesAndDropsWhatWasNotImported()
    {
        var photo = Element("photo", JournalElementTypes.Photo);
        photo.AttachmentId = OldImage.ToString();
        photo.Frame = "clean";
        var lostPhoto = Element("lost-photo", JournalElementTypes.Photo);
        lostPhoto.AttachmentId = LostImage.ToString();
        lostPhoto.Frame = "clean";
        var strip = Element("strip", JournalElementTypes.PhotoStrip);
        strip.AttachmentIds = [LostImage.ToString()];
        var lostStops = Element("lost-stops", JournalElementTypes.Stops);
        lostStops.Scope = "day";
        lostStops.DayId = LostDay.ToString();

        var (document, drops) = Import(new JournalDocument
        {
            GeneratedDayKeys = [JournalAutoFillRules.IntroKey, OldDay.ToString(), LostDay.ToString()],
            Pages =
            [
                new JournalPageDoc
                {
                    Id = "p", Kind = JournalPageKinds.Day, DayId = LostDay.ToString(), Elements = [photo, lostPhoto, strip, lostStops]
                }
            ]
        });

        Assert.Equal([JournalAutoFillRules.IntroKey, NewDay.ToString()], document.GeneratedDayKeys);
        var page = document.Pages[0];
        Assert.Equal(JournalPageKinds.Custom, page.Kind);
        Assert.Null(page.DayId);
        Assert.Equal(["photo", "strip"], page.Elements.Select(e => e.Id));
        Assert.Equal(NewImage.ToString(), page.Elements[0].AttachmentId);
        Assert.Empty(page.Elements[1].AttachmentIds!);
        Assert.Equal([("lost-photo", JournalImportDrop.PhotoNotImported), ("lost-stops", JournalImportDrop.DayNotImported)], drops);
    }

    [Theory]
    [InlineData("{", "Invalid trip archive: malformed journal chapter document.")]
    [InlineData("null", "Invalid trip archive: incomplete journal chapter document.")]
    public void RejectsUnreadableDocuments(string json, string message)
    {
        var error = Assert.Throws<ValidationException>(() => JournalDocumentImport.Remap(
            json, new Dictionary<Guid, Guid>(), new Dictionary<Guid, Guid>(), new HashSet<Guid>(), (_, _) => { }));

        Assert.Equal(message, error.Message);
    }
}
