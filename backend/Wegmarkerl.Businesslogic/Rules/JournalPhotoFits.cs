namespace Wegmarkerl.Businesslogic.Rules;

public static class JournalPhotoFits
{
    public const double MinZoom = 1;
    public const double MaxZoom = 3;
    public const int MaxPerGallery = 60;

    public static bool IsValid(JournalPhotoFitDoc? fit) =>
        fit is not null && fit.X is >= 0 and <= 1 && fit.Y is >= 0 and <= 1 && fit.Zoom is >= MinZoom and <= MaxZoom;

    /// <summary>The gallery's fits under the ids <paramref name="map"/> gives; a photo it maps to null loses its fit.</summary>
    public static Dictionary<string, JournalPhotoFitDoc>? Remap(Dictionary<string, JournalPhotoFitDoc>? fits, Func<Guid, Guid?> map)
    {
        if (fits is null) return null;
        var kept = new Dictionary<string, JournalPhotoFitDoc>();
        foreach (var (raw, fit) in fits)
        {
            if (Guid.TryParse(raw, out var id) && map(id) is { } mapped)
            {
                kept[mapped.ToString()] = fit;
            }
        }
        return kept.Count > 0 ? kept : null;
    }
}
