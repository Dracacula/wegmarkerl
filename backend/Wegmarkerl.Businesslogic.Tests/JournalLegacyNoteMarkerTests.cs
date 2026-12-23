using Wegmarkerl.Businesslogic.Rules;
using Xunit;

namespace Wegmarkerl.Businesslogic.Tests;

public sealed class JournalLegacyNoteMarkerTests
{
    private static JournalElementDoc Note(string id, string? text, bool? legacy = null)
    {
        var note = JournalBuilders.Note(id, text);
        note.LegacyNote = legacy;
        return note;
    }

    private static JournalDocument DocOf(params (string PageId, string Kind, JournalElementDoc[] Elements)[] pages) => new()
    {
        Pages = pages.Select(p => new JournalPageDoc { Id = p.PageId, Kind = p.Kind, Elements = [.. p.Elements] }).ToList()
    };

    [Fact]
    public void Reconcile_StoredMarkedElementMovedToAnotherPage_StaysMarkedWhileTextIsUnchanged()
    {
        var stored = DocOf(("a", JournalPageKinds.Opener, [Note("n1", "memory", true)]), ("b", JournalPageKinds.Custom, []));
        var incoming = DocOf(("a", JournalPageKinds.Opener, []), ("b", JournalPageKinds.Custom, [Note("n1", "memory")]));

        JournalLegacyNoteMarker.Reconcile(incoming, stored);

        Assert.True(incoming.Pages[1].Elements.Single().LegacyNote);
    }

    [Theory]
    [InlineData("memory!")]
    [InlineData("")]
    [InlineData(null)]
    public void Reconcile_ChangedText_ClearsMarkerEvenIfClientSentIt(string? newText)
    {
        var stored = DocOf(("a", JournalPageKinds.Opener, [Note("n1", "memory", true)]));
        var incoming = DocOf(("a", JournalPageKinds.Opener, [Note("n1", newText, true)]));

        JournalLegacyNoteMarker.Reconcile(incoming, stored);

        Assert.Null(incoming.Pages[0].Elements.Single().LegacyNote);
    }

    [Fact]
    public void Reconcile_NewElementId_KeepsWhatTheClientSent()
    {
        var incoming = DocOf(("a", JournalPageKinds.Opener, [Note("fresh1", "x", true), Note("fresh2", "y")]));

        JournalLegacyNoteMarker.Reconcile(incoming, DocOf());

        Assert.True(incoming.Pages[0].Elements[0].LegacyNote);
        Assert.Null(incoming.Pages[0].Elements[1].LegacyNote);
    }

    [Fact]
    public void Reconcile_NoStoredDocument_KeepsWhatTheClientSent()
    {
        var incoming = DocOf(("a", JournalPageKinds.Opener, [Note("n1", "x", true)]));

        JournalLegacyNoteMarker.Reconcile(incoming, null);

        Assert.True(incoming.Pages[0].Elements.Single().LegacyNote);
    }

    [Fact]
    public void ShareView_DropsMarkedElements_AndOnlyTheCustomPagesTheyEmptied()
    {
        var doc = DocOf(
            ("opener", JournalPageKinds.Opener, [Note("o", "opener memory", true), Note("keep", "mine")]),
            ("spill", JournalPageKinds.Custom, [Note("s", "spill memory", true)]),
            ("blank", JournalPageKinds.Custom, []),
            ("mixed", JournalPageKinds.Custom, [Note("m1", "more memory", true), Note("m2", "own")]));

        var view = JournalShareDocument.Build(doc, [], [], new DateOnly(2026, 9, 1));

        Assert.Equal(["opener", "blank", "mixed"], view.Document.Pages.Select(p => p.Id).ToArray());
        Assert.Equal(["keep"], view.Document.Pages[0].Elements.Select(e => e.Id).ToArray());
        Assert.Equal(["m2"], view.Document.Pages[2].Elements.Select(e => e.Id).ToArray());
    }

    [Fact]
    public void LeaveOut_EmptiesEveryMarkedNoteAndKeepsTheRest()
    {
        var doc = DocOf(
            ("a", JournalPageKinds.Opener, [Note("n1", "first part", true), Note("n2", "written in the book")]),
            ("b", JournalPageKinds.Custom, [Note("n3", "second part", true), Note("n4", null, true)]));

        var removed = JournalLegacyNoteMarker.LeaveOut(doc);

        Assert.Equal(["first part", "second part"], removed);
        var notes = doc.Pages.SelectMany(p => p.Elements).ToList();
        Assert.Equal(["", "written in the book", "", ""], notes.Select(n => n.Text ?? string.Empty));
        Assert.All(notes, n => Assert.Null(n.LegacyNote));
    }

    [Theory]
    [InlineData(null, "one|two", "one\n\ntwo")]
    [InlineData("one\r\nand two", "one\nand|two", "one\r\nand two")]
    [InlineData("own words", "old words", "own words\n\nold words")]
    [InlineData("same", "same|same", "same")]
    public void KeepIn_HoldsEveryRemovedTextOnce(string? stored, string removed, string expected) =>
        Assert.Equal(expected, JournalLegacyNoteMarker.KeepIn(stored, removed.Split('|')));
}
