using Wegmarkerl.Businesslogic.Rules;
using Xunit;

namespace Wegmarkerl.Businesslogic.Tests;

public sealed class JournalAttachmentReferencesTests
{
    private static readonly Guid Gone = Guid.NewGuid();
    private static readonly Guid Kept = Guid.NewGuid();

    private static Dictionary<string, JournalPhotoFitDoc> Fits(params string[] keys) =>
        keys.ToDictionary(k => k, _ => new JournalPhotoFitDoc { X = 0.5, Y = 0.5, Zoom = 1 });

    private static JournalDocument Document(params JournalElementDoc[] elements) =>
        new() { Pages = [new JournalPageDoc { Id = "p", Kind = JournalPageKinds.Custom, Elements = [.. elements] }] };

    [Fact]
    public void ReferencedIdsCoverPhotosAndStripsButNotGalleryFits()
    {
        var document = Document(
            new JournalElementDoc { Id = "a", Type = "photo", AttachmentId = Gone.ToString() },
            new JournalElementDoc { Id = "b", Type = "photo-strip", AttachmentIds = [Kept.ToString(), "junk", Guid.Empty.ToString()] },
            new JournalElementDoc { Id = "c", Type = "gallery", Fits = Fits(Guid.NewGuid().ToString()) });

        Assert.Equal(new[] { Gone, Kept }.Order(), JournalAttachmentReferences.ReferencedIds(document).Order());
    }

    [Fact]
    public void RemoveDeletedDropsPhotosAndEmptiedStripsAndPrunesStripsAndFits()
    {
        var document = Document(
            new JournalElementDoc { Id = "photo-gone", Type = "photo", AttachmentId = Gone.ToString() },
            new JournalElementDoc { Id = "strip-gone", Type = "photo-strip", AttachmentIds = [Gone.ToString()] },
            new JournalElementDoc { Id = "strip", Type = "photo-strip", AttachmentIds = ["junk", Gone.ToString(), Kept.ToString().ToUpperInvariant()] },
            new JournalElementDoc { Id = "gallery", Type = "gallery", Fits = Fits(Gone.ToString()) });

        Assert.True(JournalAttachmentReferences.RemoveDeleted(document, new HashSet<Guid> { Gone }));

        var elements = document.Pages[0].Elements;
        Assert.Equal(["strip", "gallery"], elements.Select(e => e.Id));
        Assert.Equal(["junk", Kept.ToString().ToUpperInvariant()], elements[0].AttachmentIds);
        Assert.Null(elements[1].Fits);
    }

    [Fact]
    public void RemoveDeletedLeavesUnaffectedElementsAlone()
    {
        var emptyFits = Fits();
        var junkFits = Fits("junk");
        var document = Document(
            new JournalElementDoc { Id = "a", Type = "photo", AttachmentId = "junk" },
            new JournalElementDoc { Id = "b", Type = "photo" },
            new JournalElementDoc { Id = "c", Type = "photo-strip", AttachmentIds = [] },
            new JournalElementDoc { Id = "d", Type = "gallery", Fits = emptyFits },
            new JournalElementDoc { Id = "e", Type = "gallery", Fits = junkFits },
            new JournalElementDoc { Id = "f", Type = "note", Fits = Fits(Gone.ToString()) });

        Assert.False(JournalAttachmentReferences.RemoveDeleted(document, new HashSet<Guid> { Gone }));

        var elements = document.Pages[0].Elements;
        Assert.Equal(6, elements.Count);
        Assert.Same(emptyFits, elements[3].Fits);
        Assert.Same(junkFits, elements[4].Fits);
        Assert.Single(elements[5].Fits!);
    }
}
