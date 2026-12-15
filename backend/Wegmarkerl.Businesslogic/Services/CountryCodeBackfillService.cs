using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using Wegmarkerl.Businesslogic.Rules;
using Wegmarkerl.DataAccess.Interfaces;
using Wegmarkerl.Entities;

namespace Wegmarkerl.Businesslogic.Services;

/// <summary>
/// One-time startup backfill that computes <see cref="TripStop.CountryCode"/> for stops created
/// before country codes existed. Uses a persistent marker in <c>app_settings</c> so subsequent
/// startups do not rescan stops whose coordinates legitimately resolve to null (e.g. open sea).
/// </summary>
public sealed class CountryCodeBackfillService(
    IWegmarkerlDbContext db,
    CountryLookup countryLookup,
    TimeProvider timeProvider,
    ILogger<CountryCodeBackfillService> logger)
{
    public const string BackfillSettingKey = "AtlasCountryBackfillVersion";
    public const int CurrentVersionNumber = 2;
    public const string CurrentVersion = "2";
    private const int BatchSize = 250;

    public async Task<int> RunAsync(CancellationToken cancellationToken = default, bool force = false)
    {
        if (!force)
        {
            var marker = await db.AppSettings
                .AsNoTracking()
                .FirstOrDefaultAsync(s => s.Key == BackfillSettingKey, cancellationToken);

            if (marker is not null
                && int.TryParse(marker.Value, out var storedVersion)
                && storedVersion >= CurrentVersionNumber)
            {
                return 0;
            }
        }

        var candidateIds = await db.TripStops
            .AsNoTracking()
            .Where(s => s.Latitude != null && s.Longitude != null)
            .Select(s => s.Id)
            .ToListAsync(cancellationToken);

        var updatedCount = 0;

        foreach (var chunk in candidateIds.Chunk(BatchSize))
        {
            var stops = await db.TripStops
                .Where(s => chunk.Contains(s.Id))
                .ToListAsync(cancellationToken);

            var batchChanged = false;
            foreach (var stop in stops)
            {
                if (!stop.Latitude.HasValue || !stop.Longitude.HasValue)
                {
                    continue;
                }

                var code = countryLookup.Lookup(stop.Latitude.Value, stop.Longitude.Value);
                if (!string.Equals(stop.CountryCode, code, StringComparison.Ordinal))
                {
                    stop.CountryCode = code;
                    updatedCount++;
                    batchChanged = true;
                }
            }

            if (batchChanged)
            {
                await db.SaveChangesAsync(cancellationToken);
            }
        }

        var existingMarker = await db.AppSettings
            .FirstOrDefaultAsync(s => s.Key == BackfillSettingKey, cancellationToken);

        var now = timeProvider.GetUtcNow();
        if (existingMarker is not null)
        {
            existingMarker.Value = CurrentVersion;
            existingMarker.IsSecret = false;
            existingMarker.UpdatedAt = now;
        }
        else
        {
            db.AppSettings.Add(new AppSetting
            {
                Key = BackfillSettingKey,
                Value = CurrentVersion,
                IsSecret = false,
                UpdatedAt = now,
                UpdatedByUserId = null
            });
        }

        await db.SaveChangesAsync(cancellationToken);

        if (updatedCount > 0)
        {
            logger.LogInformation("Backfilled country codes for {UpdatedCount} trip stops.", updatedCount);
        }

        return updatedCount;
    }
}
