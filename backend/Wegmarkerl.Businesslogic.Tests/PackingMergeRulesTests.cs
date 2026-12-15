using Wegmarkerl.Businesslogic.Helpers;
using Wegmarkerl.Businesslogic.Rules;
using Wegmarkerl.Entities.Enums;
using Xunit;

namespace Wegmarkerl.Businesslogic.Tests;

public sealed class PackingMergeRulesTests
{
    private static PackingSource S(params (string Category, string[] Items)[] categories) =>
        new(categories.Select(c => new PackingSourceCategory(c.Category, c.Items)).ToList());

    [Theory]
    [InlineData("  Phone   charger ", "PHONE CHARGER")]
    [InlineData("straße", "STRAßE")]
    [InlineData("Rain\t\njacket", "RAIN JACKET")]
    public void Normalize_TrimsCollapsesAndUppercases(string input, string expected) =>
        Assert.Equal(expected, PackingNames.Normalize(input));

    [Theory]
    [InlineData("")]
    [InlineData("   ")]
    [InlineData("\t\r\n")]
    [InlineData(null)]
    public void Clean_RejectsEmpty(string? input) =>
        Assert.Throws<ValidationException>(() => PackingNames.Clean(input));

    [Fact]
    public void Clean_Rejects81Chars() =>
        Assert.Throws<ValidationException>(() => PackingNames.Clean(new string('a', 81)));

    [Fact]
    public void Clean_Accepts80CharsAndTrims() =>
        Assert.Equal(new string('a', 80), PackingNames.Clean(" " + new string('a', 80) + " "));

    [Fact]
    public void Clean_CollapsesInnerWhitespace() =>
        Assert.Equal("Rain jacket", PackingNames.Clean("  Rain   jacket\t "));

    [Fact]
    public void Merge_SameThingInTwoSources_AppearsOnceWithSourceCount2()
    {
        var sources = new[]
        {
            S(("Electronics", ["Phone charger"])),
            S(("Tech", ["phone  CHARGER"]))
        };

        var result = PackingMergeRules.Merge([], [], [], sources);

        var cat = Assert.Single(result);
        Assert.Equal("Electronics", cat.Name);
        var item = Assert.Single(cat.Items);
        Assert.Equal("Phone charger", item.Name);
        Assert.Equal(PackingCandidateState.New, item.State);
        Assert.Equal(2, item.SourceCount);
    }

    [Fact]
    public void Merge_DuplicateWithinSameSource_CountsSourceOnce()
    {
        var sources = new[]
        {
            S(("Electronics", ["Phone charger"]), ("Tech", ["phone charger"]))
        };

        var result = PackingMergeRules.Merge([], [], [], sources);

        var cat = Assert.Single(result);
        Assert.Equal("Electronics", cat.Name);
        var item = Assert.Single(cat.Items);
        Assert.Equal(1, item.SourceCount);
    }

    [Fact]
    public void Merge_ThingOnCurrentList_IsOnList()
    {
        var sources = new[]
        {
            S(("Documents", ["Passport"]))
        };

        var result = PackingMergeRules.Merge([], ["passport"], [], sources);

        var item = Assert.Single(Assert.Single(result).Items);
        Assert.Equal(PackingCandidateState.OnList, item.State);
    }

    [Fact]
    public void Merge_DismissedThing_IsDismissed()
    {
        var sources = new[]
        {
            S(("Toiletries", ["Sunscreen", "Toothbrush"]))
        };

        var result = PackingMergeRules.Merge(
            [],
            ["toothbrush"],
            ["SUNSCREEN", "TOOTHBRUSH"],
            sources);

        var items = Assert.Single(result).Items;
        Assert.Equal(2, items.Count);
        Assert.Equal(PackingCandidateState.Dismissed, items[0].State);
        Assert.Equal(PackingCandidateState.OnList, items[1].State);
    }

    [Fact]
    public void Merge_CategoryOrder_ExistingFirstThenNewestSourceOrder()
    {
        var sources = new[]
        {
            S(
                ("Toiletries", ["Soap"]),
                ("clothing", ["Jacket"]),
                ("Outdoors", ["Boots"]))
        };

        var result = PackingMergeRules.Merge(["Clothing"], [], [], sources);

        Assert.Equal(["Clothing", "Toiletries", "Outdoors"], result.Select(c => c.Name).ToArray());
    }

    [Fact]
    public void Merge_ItemsKeepOrderOfTheSourceThatDecidedThem()
    {
        var sources = new[]
        {
            S(("Clothing", ["Socks", "Jacket", "Hat"])),
            S(("Clothing", ["Gloves", "Hat", "Scarf", "Socks"]))
        };

        var result = PackingMergeRules.Merge([], [], [], sources);

        var items = Assert.Single(result).Items;
        Assert.Equal(["Socks", "Jacket", "Hat", "Gloves", "Scarf"], items.Select(i => i.Name).ToArray());
        Assert.Equal([2, 1, 2, 1, 1], items.Select(i => i.SourceCount).ToArray());
    }

    [Fact]
    public void Merge_NoSources_ReturnsEmpty()
    {
        var result = PackingMergeRules.Merge(["Clothing"], ["Socks"], ["HAT"], []);
        Assert.Empty(result);
    }

    [Fact]
    public void Merge_SourceEqualToCurrentList_HasNoNewCandidates()
    {
        var sources = new[]
        {
            S(("Clothing", ["Socks", "Jacket"]), ("Tech", ["Charger"]))
        };

        var result = PackingMergeRules.Merge(
            ["Clothing", "Tech"],
            ["socks", "JACKET", "charger"],
            [],
            sources);

        Assert.All(result.SelectMany(c => c.Items), i => Assert.Equal(PackingCandidateState.OnList, i.State));
    }
}
