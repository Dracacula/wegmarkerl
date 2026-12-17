using Wegmarkerl.Businesslogic.Rules;
using Xunit;

namespace Wegmarkerl.Businesslogic.Tests;

public sealed class JournalDocumentUpgradeTests
{
    private static JournalElementDoc Note(string id) => new()
    {
        Id = id, Type = "note", X = 8, Y = 8, W = 50, H = 20, Rotation = 0, ZIndex = 1, Text = "hi"
    };

    private static JournalDocument V1(IEnumerable<string> generatedKeys, params JournalPageDoc[] pages) => new()
    {
        Version = 1,
        GeneratedDayKeys = [.. generatedKeys],
        Pages = [.. pages]
    };

    [Fact]
    public void Upgrade_V1_MarksAllPagesUserArrangedAndAutopilot()
    {
        var dayId = Guid.NewGuid().ToString();
        var raw = V1(
            ["intro", dayId],
            new JournalPageDoc { Id = "p-1", DayId = dayId, DayNumber = 1, Elements = [Note("n-1")] },
            new JournalPageDoc { Id = "p-2", Elements = [] });

        var doc = JournalDocumentUpgrade.ToCurrent(raw);

        Assert.Equal(2, doc.Version);
        Assert.Equal(JournalFillModes.Autopilot, doc.FillMode);
        Assert.Empty(doc.RemovedDayKeys);
        Assert.Equal(["intro", dayId], doc.GeneratedDayKeys);
        Assert.All(doc.Pages, p => Assert.Equal(JournalArrangedBy.User, p.ArrangedBy));
        Assert.Equal("n-1", doc.Pages[0].Elements.Single().Id);
        Assert.Equal(1, raw.Version);
        Assert.Equal(JournalArrangedBy.Auto, raw.Pages[0].ArrangedBy);
    }

    [Fact]
    public void Upgrade_V1_DerivesKindFromDayIdAndIntro()
    {
        var dayId = Guid.NewGuid().ToString();
        var withIntro = JournalDocumentUpgrade.ToCurrent(V1(
            ["intro", dayId],
            new JournalPageDoc { Id = "free-1" },
            new JournalPageDoc { Id = "day-1", DayId = dayId },
            new JournalPageDoc { Id = "free-2" }));

        Assert.Equal(
            [JournalPageKinds.Opener, JournalPageKinds.Day, JournalPageKinds.Custom],
            withIntro.Pages.Select(p => p.Kind));

        var withoutIntro = JournalDocumentUpgrade.ToCurrent(V1(
            [dayId],
            new JournalPageDoc { Id = "free-1" },
            new JournalPageDoc { Id = "day-1", DayId = dayId }));

        Assert.Equal([JournalPageKinds.Custom, JournalPageKinds.Day], withoutIntro.Pages.Select(p => p.Kind));
    }

    [Fact]
    public void Upgrade_V2_IsIdentity()
    {
        var raw = new JournalDocument
        {
            FillMode = JournalFillModes.Manual,
            Pages = [new JournalPageDoc { Id = "p-1", Kind = JournalPageKinds.Opener, ArrangedBy = JournalArrangedBy.Auto }]
        };

        var doc = JournalDocumentUpgrade.ToCurrent(raw);

        Assert.Same(raw, doc);
        Assert.Equal(JournalArrangedBy.Auto, doc.Pages[0].ArrangedBy);
    }

    [Fact]
    public void TryDeserialize_UpgradesStoredV1Json()
    {
        var json = "{\"version\":1,\"generatedDayKeys\":[\"intro\"],\"pages\":[{\"id\":\"p-1\",\"elements\":[]}]}";

        var doc = JournalDocumentJson.TryDeserialize(json);

        Assert.NotNull(doc);
        Assert.Equal(2, doc.Version);
        Assert.Equal(JournalPageKinds.Opener, doc.Pages[0].Kind);
        Assert.Equal(JournalArrangedBy.User, doc.Pages[0].ArrangedBy);
    }
}
