using System.Collections.Frozen;
using System.Text.Json;

namespace Wegmarkerl.Businesslogic.Rules;

public sealed record JournalLayoutSlot(string Id, double X, double Y, double W, double H, IReadOnlyList<string> Accepts);

public sealed record JournalLayout(string Id, string Name, bool Internal, IReadOnlyList<JournalLayoutSlot> Slots);

/// <summary>
/// Layout registry loaded from the embedded <c>shared/journal/catalog.json</c>, which the frontend
/// imports too, so slots, cover options and the autopilot rule exist once.
/// </summary>
public static class JournalCatalog
{
    public const string EmbeddedResourceName = "Wegmarkerl.Businesslogic.Data.journal.catalog.json";

    private static readonly Lazy<CatalogData> Data = new(Load, LazyThreadSafetyMode.ExecutionAndPublication);

    public static IReadOnlyDictionary<string, JournalLayout> Layouts => Data.Value.Layouts;
    public static IReadOnlySet<string> Linens => Data.Value.Linens;
    public static IReadOnlySet<string> Foils => Data.Value.Foils;
    public static IReadOnlySet<string> Emblems => Data.Value.Emblems;
    public static IReadOnlySet<string> Fronts => Data.Value.Fronts;
    public static IReadOnlySet<string> LabelShapes => Data.Value.LabelShapes;
    public static IReadOnlySet<string> LabelPapers => Data.Value.LabelPapers;
    public static IReadOnlySet<string> WindowShapes => Data.Value.WindowShapes;
    public static IReadOnlySet<string> TabColours => Data.Value.TabColours;
    public static IReadOnlySet<string> Dividers => Data.Value.Dividers;
    public static IReadOnlySet<string> ContentsDesigns => Data.Value.ContentsDesigns;
    public static IReadOnlySet<string> ContentsDays => Data.Value.ContentsDays;
    public static IReadOnlySet<string> BookplateDesigns => Data.Value.BookplateDesigns;
    public static IReadOnlySet<string> MarkerKinds => Data.Value.MarkerKinds;
    public static IReadOnlySet<string> MarkerEdges => Data.Value.MarkerEdges;
    public static IReadOnlySet<string> MarkerFrontMatter => Data.Value.MarkerFrontMatter;
    public static IReadOnlySet<string> StickyTints => Data.Value.StickyTints;
    public static IReadOnlySet<string> StickyDesigns => Data.Value.StickyDesigns;
    public static JournalMarkerLimits Markers => Data.Value.MarkerLimits;

    /// <summary>The first listed option of each cover list is the default of a new book.</summary>
    public static string DefaultLinen => Data.Value.DefaultCover.Linen;
    public static string DefaultFoil => Data.Value.DefaultCover.Foil;
    public static string DefaultEmblem => Data.Value.DefaultCover.Emblem;
    public static string DefaultFront => Data.Value.DefaultCover.Front;
    public static string DefaultLabelShape => Data.Value.DefaultCover.LabelShape;
    public static string DefaultLabelPaper => Data.Value.DefaultCover.LabelPaper;
    public static string DefaultWindowShape => Data.Value.DefaultCover.WindowShape;
    public static string DefaultContentsDesign => Data.Value.DefaultContentsDesign;
    public static string DefaultBookplateDesign => Data.Value.DefaultBookplateDesign;

    public static JournalLayout? FindLayout(string? id) =>
        id is not null && Layouts.TryGetValue(id, out var layout) ? layout : null;

    public static string ChooseAutopilotLayout(int photoCount, bool hasStops, bool hasTicket)
    {
        foreach (var rule in Data.Value.Autopilot)
        {
            if (photoCount >= (rule.MinPhotos ?? 0)
                && (rule.MaxPhotos is null || photoCount <= rule.MaxPhotos)
                && (rule.HasStops is null || rule.HasStops == hasStops)
                && (rule.HasTicket is null || rule.HasTicket == hasTicket))
            {
                return rule.Layout;
            }
        }

        throw new InvalidOperationException("The autopilot rule in catalog.json must end with a rule that matches every input.");
    }

    /// <summary>Elements in reading order (y, x, zIndex); each slot, in slot order, takes the first unassigned element it accepts.</summary>
    public static IReadOnlyDictionary<string, string> AssignElementsToSlots(
        JournalLayout layout,
        IReadOnlyList<JournalElementDoc> elements)
    {
        var ordered = elements.OrderBy(e => e.Y).ThenBy(e => e.X).ThenBy(e => e.ZIndex).ToList();
        var taken = new bool[ordered.Count];
        var assignment = new Dictionary<string, string>();

        foreach (var slot in layout.Slots)
        {
            for (var i = 0; i < ordered.Count; i++)
            {
                if (!taken[i] && slot.Accepts.Contains(ordered[i].Type))
                {
                    taken[i] = true;
                    assignment[ordered[i].Id] = slot.Id;
                    break;
                }
            }
        }

        return assignment;
    }

    private static CatalogData Load()
    {
        using var stream = typeof(JournalCatalog).Assembly.GetManifestResourceStream(EmbeddedResourceName)
            ?? throw new InvalidOperationException($"Embedded resource {EmbeddedResourceName} is missing.");
        var file = JsonSerializer.Deserialize<CatalogFile>(stream, JournalDocumentJson.SerializerOptions)
            ?? throw new InvalidOperationException("catalog.json is empty.");

        var layouts = file.Layouts
            .Select(l => new JournalLayout(
                l.Id,
                l.Name,
                l.Internal,
                l.Slots.Select(s => new JournalLayoutSlot(s.Id, s.X, s.Y, s.W, s.H, s.Accepts)).ToList()))
            .ToFrozenDictionary(l => l.Id, StringComparer.Ordinal);

        foreach (var rule in file.Autopilot)
        {
            if (!layouts.TryGetValue(rule.Layout, out var target) || target.Internal)
            {
                throw new InvalidOperationException($"Autopilot rule points at unknown or internal layout '{rule.Layout}'.");
            }
        }

        return new CatalogData(
            layouts,
            file.Cover.Linens.ToFrozenSet(StringComparer.Ordinal),
            file.Cover.Foils.ToFrozenSet(StringComparer.Ordinal),
            file.Cover.Emblems.ToFrozenSet(StringComparer.Ordinal),
            file.Cover.Fronts.ToFrozenSet(StringComparer.Ordinal),
            new CoverDefaults(
                file.Cover.Linens[0],
                file.Cover.Foils[0],
                file.Cover.Emblems[0],
                file.Cover.Fronts[0],
                file.Cover.LabelShapes[0],
                file.Cover.LabelPapers[0],
                file.Cover.WindowShapes[0]),
            file.Autopilot,
            file.Cover.LabelShapes.ToFrozenSet(StringComparer.Ordinal),
            file.Cover.LabelPapers.ToFrozenSet(StringComparer.Ordinal),
            file.Cover.WindowShapes.ToFrozenSet(StringComparer.Ordinal),
            file.TabColours.ToFrozenSet(StringComparer.Ordinal),
            file.Dividers.ToFrozenSet(StringComparer.Ordinal),
            file.Contents.Designs.ToFrozenSet(StringComparer.Ordinal),
            file.Contents.Days.ToFrozenSet(StringComparer.Ordinal),
            file.Contents.Designs[0],
            file.Bookplate.Designs.ToFrozenSet(StringComparer.Ordinal),
            file.Bookplate.Designs[0],
            file.Markers.Kinds.ToFrozenSet(StringComparer.Ordinal),
            file.Markers.Edges.ToFrozenSet(StringComparer.Ordinal),
            file.Markers.FrontMatter.ToFrozenSet(StringComparer.Ordinal),
            file.Markers.StickyTints.ToFrozenSet(StringComparer.Ordinal),
            new JournalMarkerLimits(
                file.Markers.Max,
                file.Markers.StickyTextMax,
                file.Markers.MaxOverhangFraction,
                file.Markers.Stage.W,
                file.Markers.Stage.H,
                file.Markers.Sticky.MinW,
                file.Markers.Sticky.MaxW,
                file.Markers.Sticky.MinRotation,
                file.Markers.Sticky.MaxRotation,
                file.Markers.StickyTitleMax,
                file.Markers.SpineOverhangFraction),
            file.Markers.StickyDesigns.ToFrozenSet(StringComparer.Ordinal));
    }

    private sealed record CatalogData(
        IReadOnlyDictionary<string, JournalLayout> Layouts,
        IReadOnlySet<string> Linens,
        IReadOnlySet<string> Foils,
        IReadOnlySet<string> Emblems,
        IReadOnlySet<string> Fronts,
        CoverDefaults DefaultCover,
        IReadOnlyList<AutopilotRule> Autopilot,
        IReadOnlySet<string> LabelShapes,
        IReadOnlySet<string> LabelPapers,
        IReadOnlySet<string> WindowShapes,
        IReadOnlySet<string> TabColours,
        IReadOnlySet<string> Dividers,
        IReadOnlySet<string> ContentsDesigns,
        IReadOnlySet<string> ContentsDays,
        string DefaultContentsDesign,
        IReadOnlySet<string> BookplateDesigns,
        string DefaultBookplateDesign,
        IReadOnlySet<string> MarkerKinds,
        IReadOnlySet<string> MarkerEdges,
        IReadOnlySet<string> MarkerFrontMatter,
        IReadOnlySet<string> StickyTints,
        JournalMarkerLimits MarkerLimits,
        IReadOnlySet<string> StickyDesigns);

    private sealed record CoverDefaults(string Linen, string Foil, string Emblem, string Front, string LabelShape, string LabelPaper, string WindowShape);

    private sealed record CatalogFile(
        List<LayoutFile> Layouts,
        CoverFile Cover,
        List<AutopilotRule> Autopilot,
        List<string> TabColours,
        List<string> Dividers,
        ContentsFile Contents,
        BookplateFile Bookplate,
        MarkersFile Markers);

    private sealed record LayoutFile(string Id, string Name, bool Internal, List<SlotFile> Slots);

    private sealed record SlotFile(string Id, double X, double Y, double W, double H, List<string> Accepts);

    private sealed record CoverFile(
        List<string> Linens,
        List<string> Foils,
        List<string> Emblems,
        List<string> Fronts,
        List<string> LabelShapes,
        List<string> LabelPapers,
        List<string> WindowShapes);

    private sealed record ContentsFile(List<string> Designs, List<string> Days);

    private sealed record BookplateFile(List<string> Designs);

    private sealed record MarkersFile(
        List<string> Kinds,
        List<string> Edges,
        List<string> FrontMatter,
        List<string> StickyTints,
        int Max,
        int StickyTextMax,
        double MaxOverhangFraction,
        StageFile Stage,
        StickyFile Sticky,
        List<string> StickyDesigns,
        int StickyTitleMax,
        double SpineOverhangFraction);

    private sealed record StageFile(double W, double H);

    private sealed record StickyFile(double MinW, double MaxW, double MinRotation, double MaxRotation);

    private sealed record AutopilotRule(int? MinPhotos, int? MaxPhotos, bool? HasStops, bool? HasTicket, string Layout);
}

/// <summary>Sizes are page % of the stage width; the stage size gives the aspect that makes a sticky square in pixels.</summary>
public sealed record JournalMarkerLimits(
    int Max,
    int StickyTextMax,
    double MaxOverhangFraction,
    double StageW,
    double StageH,
    double MinW,
    double MaxW,
    double MinRotation,
    double MaxRotation,
    int StickyTitleMax,
    double SpineOverhangFraction);

public static class JournalMarkerKinds
{
    public const string Ribbon = "ribbon";
    public const string Tab = "tab";
    public const string Sticky = "sticky";
}
