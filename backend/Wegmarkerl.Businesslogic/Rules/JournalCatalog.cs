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

    /// <summary>The first listed option of each cover list is the default of a new book.</summary>
    public static string DefaultLinen => Data.Value.DefaultCover.Linen;
    public static string DefaultFoil => Data.Value.DefaultCover.Foil;
    public static string DefaultEmblem => Data.Value.DefaultCover.Emblem;
    public static string DefaultFront => Data.Value.DefaultCover.Front;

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
                file.Cover.Fronts[0]),
            file.Autopilot);
    }

    private sealed record CatalogData(
        IReadOnlyDictionary<string, JournalLayout> Layouts,
        IReadOnlySet<string> Linens,
        IReadOnlySet<string> Foils,
        IReadOnlySet<string> Emblems,
        IReadOnlySet<string> Fronts,
        CoverDefaults DefaultCover,
        IReadOnlyList<AutopilotRule> Autopilot);

    private sealed record CoverDefaults(string Linen, string Foil, string Emblem, string Front);

    private sealed record CatalogFile(List<LayoutFile> Layouts, CoverFile Cover, List<AutopilotRule> Autopilot);

    private sealed record LayoutFile(string Id, string Name, bool Internal, List<SlotFile> Slots);

    private sealed record SlotFile(string Id, double X, double Y, double W, double H, List<string> Accepts);

    private sealed record CoverFile(List<string> Linens, List<string> Foils, List<string> Emblems, List<string> Fronts);

    private sealed record AutopilotRule(int? MinPhotos, int? MaxPhotos, bool? HasStops, bool? HasTicket, string Layout);
}
