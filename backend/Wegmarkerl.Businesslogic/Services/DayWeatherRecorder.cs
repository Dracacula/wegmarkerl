using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using Wegmarkerl.Businesslogic.Helpers;
using Wegmarkerl.Businesslogic.Rules;
using Wegmarkerl.DataAccess.Interfaces;
using Wegmarkerl.Entities;
using Wegmarkerl.Entities.DTOs;

namespace Wegmarkerl.Businesslogic.Services;

/// <summary>Writes a trip day's weather snapshot when the capture rules allow it. Both capture paths go through here.</summary>
public sealed class DayWeatherRecorder(
    IWegmarkerlDbContext db,
    TimeProvider timeProvider,
    ILogger<DayWeatherRecorder> logger)
{
    /// <returns>True when a snapshot was written.</returns>
    public async Task<bool> RecordAsync(
        Guid dayId,
        DateOnly? dayDate,
        DayWeatherSummaryDto summary,
        CancellationToken cancellationToken = default)
    {
        var today = timeProvider.LocalToday();
        var existing = await db.TripDayWeather.FirstOrDefaultAsync(w => w.TripDayId == dayId, cancellationToken);
        if (!DayWeatherCaptureRules.ShouldStore(dayDate, today, existing))
        {
            return false;
        }

        if (existing is null)
        {
            existing = new TripDayWeather { TripDayId = dayId };
            db.TripDayWeather.Add(existing);
        }

        DayWeatherCaptureRules.Apply(existing, dayDate!.Value, summary, timeProvider.GetUtcNow());

        try
        {
            await db.SaveChangesAsync(cancellationToken);
            return true;
        }
        catch (DbUpdateConcurrencyException)
        {
            // The row vanished under the update: its day was deleted, so there is nothing left to keep.
            db.ClearChangeTracker();
            logger.LogInformation("Day weather for day {DayId} was removed while it was being updated.", dayId);
            return false;
        }
        catch (DbUpdateException)
        {
            db.ClearChangeTracker();
            if (await db.TripDayWeather.AsNoTracking().AnyAsync(w => w.TripDayId == dayId, cancellationToken))
            {
                logger.LogInformation("Day weather for day {DayId} was stored concurrently; keeping the stored row.", dayId);
                return false;
            }

            if (!await db.TripDays.AsNoTracking().AnyAsync(d => d.Id == dayId, cancellationToken))
            {
                logger.LogInformation("Day {DayId} was deleted while its weather was being stored.", dayId);
                return false;
            }

            throw;
        }
    }
}
