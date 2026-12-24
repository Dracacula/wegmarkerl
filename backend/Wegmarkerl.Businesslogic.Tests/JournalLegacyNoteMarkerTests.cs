using Wegmarkerl.Businesslogic.Rules;
using Xunit;

namespace Wegmarkerl.Businesslogic.Tests;

public sealed class JournalLegacyNoteMarkerTests
{
    private const string Private = JournalLegacyNoteMarks.Private;
    private const string Edited = JournalLegacyNoteMarks.Edited;

    private static JournalElementDoc Note(string id, string? text, string? mark = null)
    {
        var note = JournalBuilders.Note(id, text);
        note.LegacyNote = mark;
        return note;
    }

    private static JournalDocument DocOf(params (string PageId, string Kind, JournalElementDoc[] Elements)[] pages) => new()
    {
        Pages = pages.Select(p => new JournalPageDoc { Id = p.PageId, Kind = p.Kind, Elements = [.. p.Elements] }).ToList()
    };

    [Fact]
    public void Reconcile_StoredMarkedElementMovedToAnotherPage_StaysMarkedWhileTextIsUnchanged()
    {
        var stored = DocOf(("a", JournalPageKinds.Opener, [Note("n1", "memory", Private)]), ("b", JournalPageKinds.Custom, []));
        var incoming = DocOf(("a", JournalPageKinds.Opener, []), ("b", JournalPageKinds.Custom, [Note("n1", "memory")]));

        JournalLegacyNoteMarker.Reconcile(incoming, stored);

        Assert.Equal(Private, incoming.Pages[1].Elements.Single().LegacyNote);
    }

    [Theory]
    [InlineData("memory!", Edited)]
    [InlineData("", null)]
    [InlineData(null, null)]
    public void Reconcile_ChangedText_IsNoLongerPrivateEvenIfClientSaysSo(string? newText, string? expected)
    {
        var stored = DocOf(("a", JournalPageKinds.Opener, [Note("n1", "memory", Private)]));
        var incoming = DocOf(("a", JournalPageKinds.Opener, [Note("n1", newText, Private)]));

        JournalLegacyNoteMarker.Reconcile(incoming, stored);

        Assert.Equal(expected, incoming.Pages[0].Elements.Single().LegacyNote);
    }

    [Theory]
    [InlineData(Private, "memory!", Edited)]
    [InlineData(Edited, "memory again", Edited)]
    [InlineData(Edited, "  ", null)]
    [InlineData(Private, "", null)]
    public void Reconcile_RemembersAnEditedOldNoteUntilItIsEmptied(string mark, string newText, string? expected)
    {
        var stored = DocOf(("a", JournalPageKinds.Opener, [Note("n1", "memory", mark)]));
        var incoming = DocOf(("a", JournalPageKinds.Opener, [Note("n1", newText)]));

        JournalLegacyNoteMarker.Reconcile(incoming, stored);

        Assert.Equal(expected, incoming.Pages[0].Elements.Single().LegacyNote);
    }

    [Fact]
    public void Reconcile_UndoneEdit_IsTheUneditedOldNoteAgain()
    {
        var stored = DocOf(("a", JournalPageKinds.Opener, [Note("n1", "memory!", Edited)]));
        var incoming = DocOf(("a", JournalPageKinds.Opener, [Note("n1", "memory", Private)]));

        JournalLegacyNoteMarker.Reconcile(incoming, stored);

        Assert.Equal(Private, incoming.Pages[0].Elements.Single().LegacyNote);
    }

    [Fact]
    public void Reconcile_CopyOfAnEditedOldNote_KeepsItsMark()
    {
        var stored = DocOf(("a", JournalPageKinds.Opener, [Note("n1", "memory!", Edited)]));
        var incoming = DocOf(("a", JournalPageKinds.Opener, [Note("n1", "memory!", Edited), Note("copy", "memory!", Edited)]));

        JournalLegacyNoteMarker.Reconcile(incoming, stored);

        Assert.All(incoming.Pages[0].Elements, e => Assert.Equal(Edited, e.LegacyNote));
    }

    [Fact]
    public void Reconcile_NewElementId_KeepsWhatTheClientSent()
    {
        var incoming = DocOf(("a", JournalPageKinds.Opener, [Note("fresh1", "x", Private), Note("fresh2", "y")]));

        JournalLegacyNoteMarker.Reconcile(incoming, DocOf());

        Assert.Equal(Private, incoming.Pages[0].Elements[0].LegacyNote);
        Assert.Null(incoming.Pages[0].Elements[1].LegacyNote);
    }

    [Fact]
    public void Reconcile_NoStoredDocument_KeepsWhatTheClientSent()
    {
        var incoming = DocOf(("a", JournalPageKinds.Opener, [Note("n1", "x", Private)]));

        JournalLegacyNoteMarker.Reconcile(incoming, null);

        Assert.Equal(Private, incoming.Pages[0].Elements.Single().LegacyNote);
    }

    [Fact]
    public void ShareView_DropsMarkedElements_AndOnlyTheCustomPagesTheyEmptied()
    {
        var doc = DocOf(
            ("opener", JournalPageKinds.Opener, [Note("o", "opener memory", Private), Note("keep", "mine")]),
            ("spill", JournalPageKinds.Custom, [Note("s", "spill memory", Private)]),
            ("blank", JournalPageKinds.Custom, []),
            ("mixed", JournalPageKinds.Custom, [Note("m1", "more memory", Private), Note("m2", "own")]));

        var view = JournalShareDocument.Build(doc, [], [], new DateOnly(2026, 9, 1));

        Assert.Equal(["opener", "blank", "mixed"], view.Document.Pages.Select(p => p.Id).ToArray());
        Assert.Equal(["keep"], view.Document.Pages[0].Elements.Select(e => e.Id).ToArray());
        Assert.Equal(["m2"], view.Document.Pages[2].Elements.Select(e => e.Id).ToArray());
    }

    [Fact]
    public void ShareView_ShowsAnEditedOldNote_WithoutSayingThatItWasPrivate()
    {
        var doc = DocOf(("opener", JournalPageKinds.Opener, [Note("o", "rewritten", Edited)]));

        var shown = JournalShareDocument.Build(doc, [], [], new DateOnly(2026, 9, 1)).Document.Pages[0].Elements.Single();

        Assert.Equal(("rewritten", null), (shown.Text, shown.LegacyNote));
    }

    [Fact]
    public void LeaveOut_EmptiesEveryMarkedNoteAndKeepsTheRest()
    {
        var doc = DocOf(
            ("a", JournalPageKinds.Opener, [Note("n1", "first part", Private), Note("n2", "written in the book")]),
            ("b", JournalPageKinds.Custom, [Note("n3", "second part", Edited), Note("n4", null, Private)]));

        var removed = JournalLegacyNoteMarker.LeaveOut(doc);

        Assert.Equal(["first part", "second part"], removed);
        var notes = doc.Pages.SelectMany(p => p.Elements).ToList();
        Assert.Equal(["", "written in the book", "", ""], notes.Select(n => n.Text ?? string.Empty));
        Assert.All(notes, n => Assert.Null(n.LegacyNote));
    }

    [Theory]
    [InlineData("\"legacyNote\":\"private\"", Private)]
    [InlineData("\"legacyNote\":\"edited\"", Edited)]
    [InlineData("\"legacyNote\":true", Private)]
    [InlineData("\"legacyNoteEdited\":true", Edited)]
    [InlineData("\"legacyNote\":true,\"legacyNoteEdited\":true", Private)]
    [InlineData("\"legacyNoteEdited\":true,\"legacyNote\":true", Private)]
    [InlineData("\"legacyNote\":false,\"legacyNoteEdited\":false", null)]
    [InlineData("\"legacyNote\":null", null)]
    [InlineData("\"x\":1", null)]
    public void Read_TakesTheMarksOfRelease040_AndWritesOnlyTheOneField(string marks, string? expected)
    {
        var doc = JournalDocumentJson.TryDeserialize(ChapterWith(marks))!;

        Assert.Equal(expected, doc.Pages[0].Elements.Single().LegacyNote);
        var written = JournalDocumentJson.Serialize(doc);
        Assert.DoesNotContain("legacyNoteEdited", written, StringComparison.Ordinal);
        Assert.Equal(expected is not null, written.Contains($"\"legacyNote\":\"{expected}\"", StringComparison.Ordinal));
    }

    [Theory]
    [InlineData("\"legacyNote\":\"public\"")]
    [InlineData("\"legacyNote\":1")]
    [InlineData("\"legacyNote\":{}")]
    public void Validate_RefusesAMarkItDoesNotKnow_InsteadOfShowingTheNote(string marks) =>
        Assert.False(JournalDocumentValidator.Validate(
            ChapterWith(marks), new HashSet<Guid>(), new HashSet<string>(StringComparer.Ordinal), JournalStampRules.ExistingStamps(null)).IsValid);

    private static string ChapterWith(string marks) =>
        $$"""{"version":2,"fillMode":"autopilot","generatedDayKeys":[],"removedDayKeys":[],"pages":[{"id":"p","kind":"opener","arrangedBy":"user","elements":[{"id":"n","type":"note","text":"memory","x":10,"y":10,"w":50,"h":20,"rotation":0,"zIndex":1,"fontScale":1,{{marks}}}]}]}""";

    [Theory]
    [InlineData(null, "one|two", "one\n\ntwo")]
    [InlineData("one\r\nand two", "one\nand|two", "one\r\nand two")]
    [InlineData("own words", "old words", "own words\n\nold words")]
    [InlineData("same", "same|same", "same")]
    [InlineData("day one\nday two", "day one\nday 2", "day one\nday two\n\nday 2")]
    [InlineData("one\ntwo\nthree", "one\n\nthree", "one\ntwo\nthree")]
    public void KeepIn_HoldsEveryRemovedTextOnce(string? stored, string removed, string expected) =>
        Assert.Equal(expected, JournalLegacyNoteMarker.KeepIn(stored, removed.Split('|')));
}
