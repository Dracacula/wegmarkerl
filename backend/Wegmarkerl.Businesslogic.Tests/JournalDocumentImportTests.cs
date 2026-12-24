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

    [Fact]
    public void TicketsFollowTheirDay_AndStayWithoutOneWhenItWasNotImported()
    {
        var ticket = Element("ticket", JournalElementTypes.Ticket);
        ticket.DayId = OldDay.ToString();
        var lost = Element("lost", JournalElementTypes.Ticket);
        lost.DayId = LostDay.ToString();

        var (document, _) = Import(new JournalDocument { Pages = [new JournalPageDoc { Id = "p", Kind = JournalPageKinds.Custom, Elements = [ticket, lost] }] });

        Assert.Equal([("ticket", NewDay.ToString()), ("lost", null)], document.Pages[0].Elements.Select(e => (e.Id, e.DayId)));
    }

    [Fact]
    public void DropsTheServerOwnedRetiredLists()
    {
        var (document, _) = Import(new JournalDocument
        {
            RetiredStamps = [new JournalRetiredStamp { Id = "s", CountryCode = "IT" }],
            RetiredPages = [new JournalRetiredPage { Id = "p", Date = "2026-07-05" }]
        });

        Assert.Null(document.RetiredStamps);
        Assert.Null(document.RetiredPages);
    }

    [Fact]
    public void DayMapsFollowTheirDay_AndAMapOfAnUnknownDayNeverBlocksTheImport()
    {
        JournalElementDoc Map(string id, Guid? day)
        {
            var map = Element(id, JournalElementTypes.Map);
            map.DayId = day?.ToString();
            return map;
        }

        var (document, drops) = Import(new JournalDocument
        {
            Pages =
            [
                new JournalPageDoc { Id = "opener", Kind = JournalPageKinds.Opener, Elements = [Map("trip-map", null)] },
                new JournalPageDoc { Id = "day", Kind = JournalPageKinds.Day, DayId = OldDay.ToString(), Elements = [Map("day-map", OldDay)] },
                new JournalPageDoc { Id = "retired", Kind = JournalPageKinds.Custom, Elements = [Map("lost-map", LostDay)] }
            ]
        });

        var maps = document.Pages.SelectMany(p => p.Elements).ToDictionary(e => e.Id, e => e.DayId);
        Assert.Null(maps["trip-map"]);
        Assert.Equal(NewDay.ToString(), maps["day-map"]);
        Assert.Contains("lost-map", maps.Keys);
        Assert.Empty(drops);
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
