using Microsoft.EntityFrameworkCore;
using Wegmarkerl.Businesslogic.Rules;
using Wegmarkerl.DataAccess.Interfaces;

namespace Wegmarkerl.Businesslogic.Services;

internal static class CountryScratchQueries
{
    public static Task<Dictionary<string, AtlasScratchFact>> LoadUserScratchesAsync(
        this IWegmarkerlDbContext db,
        Guid userId,
        CancellationToken cancellationToken) =>
        db.CountryScratches
            .AsNoTracking()
            .Where(c => c.UserId == userId)
            .Select(c => new AtlasScratchFact(c.CountryCode, c.Strokes, c.ScratchedAt))
            .ToDictionaryAsync(c => c.CountryCode, StringComparer.Ordinal, cancellationToken);
}
