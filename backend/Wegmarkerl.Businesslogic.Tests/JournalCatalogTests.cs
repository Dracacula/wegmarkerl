using System.Text.Json;
using System.Text.RegularExpressions;
using Wegmarkerl.Businesslogic.Rules;
using Xunit;

namespace Wegmarkerl.Businesslogic.Tests;

public sealed class JournalCatalogTests
{
    private static readonly string[] ExpectedLayoutIds =
    [
        "blank.v1", "photo-note.v1", "big-photo.v1", "two-photos.v1", "photo-grid.v1",
        "map-stops.v1", "diary.v1", "ticket-note.v1", "day-mix.v1", "opener.v1", "contents.v1"
    ];

    [Fact]
    public void Catalog_LoadsAllLayoutsWithUniqueIdsAndSlotsInsidePage()
    {
        Assert.Equal(ExpectedLayoutIds.Order(), JournalCatalog.Layouts.Keys.Order());

        foreach (var layout in JournalCatalog.Layouts.Values)
        {
            Assert.Equal(layout.Slots.Count, layout.Slots.Select(s => s.Id).Distinct().Count());
            foreach (var slot in layout.Slots)
            {
                Assert.True(slot.W > 0 && slot.H > 0, $"{layout.Id}/{slot.Id} has an empty rect");
                Assert.True(slot.X >= 0 && slot.Y >= 0, $"{layout.Id}/{slot.Id} starts outside the page");
                Assert.True(slot.X + slot.W <= 100 && slot.Y + slot.H <= 100, $"{layout.Id}/{slot.Id} ends outside the page");
                Assert.NotEmpty(slot.Accepts);
            }
        }

        Assert.All(["opener.v1", "contents.v1"], id => Assert.True(JournalCatalog.Layouts[id].Internal));
        Assert.All(ExpectedLayoutIds.Except(["opener.v1", "contents.v1"]), id => Assert.False(JournalCatalog.Layouts[id].Internal));
    }

    [Fact]
    public void DayMix_HasAWeatherSlotThatOverlapsNoOtherSlot()
    {
        var layout = JournalCatalog.FindLayout("day-mix.v1")!;

        var weather = Assert.Single(layout.Slots, s => s.Accepts.Contains("weather"));
        Assert.Equal("w1", weather.Id);
        Assert.Equal(["weather"], weather.Accepts);
        foreach (var other in layout.Slots.Where(s => s.Id != weather.Id))
        {
            var overlaps = weather.X < other.X + other.W && other.X < weather.X + weather.W
                && weather.Y < other.Y + other.H && other.Y < weather.Y + weather.H;
            Assert.False(overlaps, $"w1 overlaps {other.Id}");
        }
    }

    [Fact]
    public void WeatherIsOnlyAcceptedByDayMix()
    {
        Assert.Equal(
            ["day-mix.v1"],
            JournalCatalog.Layouts.Values.Where(l => l.Slots.Any(s => s.Accepts.Contains("weather"))).Select(l => l.Id));
    }

    [Fact]
    public void Catalog_LayoutIdsAreVersioned()
    {
        Assert.All(JournalCatalog.Layouts.Keys, id => Assert.Matches(@"^[a-z-]+\.v\d+$", id));
    }

    [Fact]
    public void Catalog_CoverOptionsMatchTheDesign()
    {
        Assert.Equal(["charcoal", "forest", "navy", "oxblood", "sand"], JournalCatalog.Linens.Order());
        Assert.Equal(["blind", "brass", "silver"], JournalCatalog.Foils.Order());
        Assert.Equal(["compass", "mountains", "none", "plane", "wave"], JournalCatalog.Emblems.Order());
        Assert.Equal(["label", "photo", "plain"], JournalCatalog.Fronts.Order());
    }

    [Fact]
    public void Catalog_StickyOptionsMatchTheDesign()
    {
        Assert.Equal(["folded", "lined", "pinned", "plain", "taped", "torn"], JournalCatalog.StickyDesigns.Order());
        Assert.Equal(80, JournalCatalog.Markers.StickyTitleMax);
        Assert.Equal(0.5, JournalCatalog.Markers.SpineOverhangFraction);
        Assert.Equal(0.45, JournalCatalog.Markers.MaxOverhangFraction);
    }

    [Fact]
    public void FindLayout_UnknownId_ReturnsNull()
    {
        Assert.Null(JournalCatalog.FindLayout("nope.v9"));
        Assert.Null(JournalCatalog.FindLayout(null));
        Assert.Null(JournalCatalog.FindLayout(""));
        Assert.Equal("diary.v1", JournalCatalog.FindLayout("diary.v1")?.Id);
    }

    [Theory]
    [MemberData(nameof(AssignmentFixtureNames))]
    public void AssignElementsToSlots_MatchesSharedFixtures(string name)
    {
        var fixture = LoadAssignmentFixtures().Single(f => f.Name == name);
        var layout = JournalCatalog.FindLayout(fixture.LayoutId);
        Assert.NotNull(layout);

        var assigned = JournalCatalog.AssignElementsToSlots(layout, fixture.Elements);

        Assert.Equal(fixture.Expected.OrderBy(p => p.Key), assigned.OrderBy(p => p.Key));
    }

    [Theory]
    [MemberData(nameof(AutopilotFixtureNames))]
    public void ChooseAutopilotLayout_MatchesSharedFixtures(string name)
    {
        var fixture = LoadAutopilotFixtures().Single(f => f.Name == name);

        var layoutId = JournalCatalog.ChooseAutopilotLayout(fixture.PhotoCount, fixture.HasStops, fixture.HasTicket);

        Assert.Equal(fixture.Expected, layoutId);
        Assert.False(JournalCatalog.FindLayout(layoutId)!.Internal);
    }

    [Fact]
    public void ChooseAutopilotLayout_TicketWithTwoPhotos_IsNotTicketNote()
    {
        Assert.Equal("ticket-note.v1", JournalCatalog.ChooseAutopilotLayout(1, hasStops: true, hasTicket: true));
        Assert.NotEqual("ticket-note.v1", JournalCatalog.ChooseAutopilotLayout(2, hasStops: false, hasTicket: true));
    }

    [Fact]
    public void Fixtures_CoverTheRequiredCases()
    {
        Assert.True(LoadAssignmentFixtures().Count >= 6);
        Assert.True(LoadAutopilotFixtures().Count >= 6);
    }

    public static TheoryData<string> AssignmentFixtureNames() => Names(LoadAssignmentFixtures().Select(f => f.Name));

    public static TheoryData<string> AutopilotFixtureNames() => Names(LoadAutopilotFixtures().Select(f => f.Name));

    private static TheoryData<string> Names(IEnumerable<string> names)
    {
        var data = new TheoryData<string>();
        foreach (var name in names)
        {
            data.Add(name);
        }

        return data;
    }

    private static List<AssignmentFixture> LoadAssignmentFixtures() =>
        Load<AssignmentFixture>("layout-assignment.fixtures.json");

    private static List<AutopilotFixture> LoadAutopilotFixtures() =>
        Load<AutopilotFixture>("autopilot.fixtures.json");

    private static List<T> Load<T>(string file)
    {
        var path = Path.Combine(AppContext.BaseDirectory, "Fixtures", "journal", file);
        return JsonSerializer.Deserialize<List<T>>(File.ReadAllText(path), JournalDocumentJson.SerializerOptions)!;
    }

    private sealed record AssignmentFixture(
        string Name,
        string LayoutId,
        List<JournalElementDoc> Elements,
        Dictionary<string, string> Expected);

    private sealed record AutopilotFixture(string Name, int PhotoCount, bool HasStops, bool HasTicket, string Expected);
}
