using Wegmarkerl.Entities.DTOs;

namespace Wegmarkerl.Businesslogic.Interfaces;

/// <summary>Checks a Google Maps Platform key against Map Tiles, Routes and Places before it is saved.</summary>
public interface IGoogleKeyValidator
{
    /// <returns>null when all three APIs accept the key.</returns>
    Task<GoogleKeyProblem?> ValidateAsync(string apiKey, CancellationToken cancellationToken = default);
}
