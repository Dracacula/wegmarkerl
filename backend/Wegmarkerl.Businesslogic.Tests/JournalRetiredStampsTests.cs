using Wegmarkerl.Businesslogic.Rules;
using Xunit;

namespace Wegmarkerl.Businesslogic.Tests;

public sealed class JournalRetiredStampsTests
{
    private static JournalElementDoc Stamp(string id, string? country) =>
        new() { Id = id, Type = "stamp", CountryCode = country };

    private static JournalDocument Doc(params JournalElementDoc[] elements) =>
        new() { Pages = [new JournalPageDoc { Id = "p1", Elements = [.. elements] }] };

    private static JournalRetiredStamp Retired(string id, string? country) => new() { Id = id, CountryCode = country };

    [Fact]
    public void AStampThatLeftTheDocumentIsRetiredWithItsCountry()
    {
        var stored = Doc(Stamp("s-at", "AT"), Stamp("s-legacy", null));
        var next = Doc();

        JournalStampRules.CarryRetiredStamps(stored, next);

        Assert.Equal([("s-at", "AT"), ("s-legacy", (string?)null)], next.RetiredStamps!.Select(r => (r.Id, r.CountryCode)));
    }

    [Fact]
    public void AStampThatCameBackIsNoLongerRetired_AndTheRestStays()
    {
        var stored = Doc();
        stored.RetiredStamps = [Retired("s-at", "AT"), Retired("s-it", "IT")];
        var next = Doc(Stamp("s-at", "AT"));

        JournalStampRules.CarryRetiredStamps(stored, next);

        Assert.Equal(["s-it"], next.RetiredStamps!.Select(r => r.Id));
    }

    [Fact]
    public void WhatTheClientSentIsIgnored_TheStoredListIsCarriedForward()
    {
        var stored = Doc();
        stored.RetiredStamps = [Retired("s-at", "AT")];
        var next = Doc();
        next.RetiredStamps = [Retired("forged", "IT")];

        JournalStampRules.CarryRetiredStamps(stored, next);

        Assert.Equal(["s-at"], next.RetiredStamps!.Select(r => r.Id));
    }

    [Fact]
    public void WithoutAnyRetiredStamp_TheFieldStaysAbsent()
    {
        var next = Doc(Stamp("s-at", "AT"));
        next.RetiredStamps = [Retired("forged", "IT")];

        JournalStampRules.CarryRetiredStamps(Doc(Stamp("s-at", "AT")), next);
        Assert.Null(next.RetiredStamps);

        var first = Doc();
        JournalStampRules.CarryRetiredStamps(null, first);
        Assert.Null(first.RetiredStamps);
    }

    [Fact]
    public void TheListIsCapped_OldestEntriesGoFirst()
    {
        var max = JournalDocumentValidator.MaxRetiredStamps;
        var stored = Doc(Enumerable.Range(0, 3).Select(i => Stamp($"new-{i}", "AT")).ToArray());
        stored.RetiredStamps = Enumerable.Range(0, max - 1).Select(i => Retired($"old-{i}", "IT")).ToList();

        var next = Doc();
        JournalStampRules.CarryRetiredStamps(stored, next);

        var ids = next.RetiredStamps!.Select(r => r.Id).ToList();
        Assert.Equal(max, ids.Count);
        Assert.Equal(["new-0", "new-1", "new-2"], ids.TakeLast(3));
        Assert.DoesNotContain("old-0", ids);
        Assert.DoesNotContain("old-1", ids);
        Assert.Contains("old-2", ids);
    }

    [Fact]
    public void ExistingStamps_IncludesRetiredOnes_AndLetsAStoredStampWin()
    {
        var stored = Doc(Stamp("s-live", "AT"));
        stored.RetiredStamps = [Retired("s-gone", "IT"), Retired("s-legacy", null), Retired("s-live", "FR")];

        var existing = JournalStampRules.ExistingStamps(stored);

        Assert.Equal("IT", existing["s-gone"]);
        Assert.Null(existing["s-legacy"]);
        Assert.Equal("AT", existing["s-live"]);
    }
}
