using Wegmarkerl.Entities.DTOs;

namespace Wegmarkerl.Businesslogic.Interfaces;

/// <summary>
/// Server-side access to the Google Maps Platform Map Tiles API, so the API key never
/// reaches the browser. All methods return null when the Google map is not active or
/// Google cannot serve the request.
/// </summary>
public interface IGoogleMapTiles
{
    Task<MapTile?> GetTileAsync(int z, int x, int y, string lang, CancellationToken cancellationToken = default);

    Task<MapViewport?> GetViewportAsync(
        int zoom,
        double north,
        double south,
        double east,
        double west,
        string lang,
        CancellationToken cancellationToken = default);
}
