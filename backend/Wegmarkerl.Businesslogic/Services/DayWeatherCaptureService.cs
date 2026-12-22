using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Wegmarkerl.Businesslogic.Helpers;
using Wegmarkerl.Businesslogic.Rules;
using Wegmarkerl.DataAccess.Interfaces;
using Wegmarkerl.Entities.Enums;

namespace Wegmarkerl.Businesslogic.Services;

/// <summary>
/// Keeps a snapshot of the weather on every trip day that is happening now, so the journal can show it later even if
/// nobody opened the day while it was current. It uses the weather cache and the configured provider only.
/// </summary>
public sealed class DayWeatherCaptureService(
    IServiceScopeFactory scopeFactory,
    TimeProvider timeProvider,
    ILogger<DayWeatherCaptureService> logger) : BackgroundService
{
    public static readonly TimeSpan DayWeatherCaptureInterval = TimeSpan.FromHours(3);

    /// <summary>
    /// Must stay below <see cref="DayWeatherCaptureInterval"/>: a run stamps its captures after the tick that started it,
    /// so against the full interval every second tick would find them "not stale yet".
    /// </summary>
    public static readonly TimeSpan DayWeatherStaleAfter = TimeSpan.FromMinutes(150);
    public const int MaxDayWeatherCapturesPerRun = 20;

    private static readonly TimeSpan StartupDelay = TimeSpan.FromMinutes(2);

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        try
        {
            await Task.Delay(StartupDelay, stoppingToken);
            using var timer = new PeriodicTimer(DayWeatherCaptureInterval);
            do
            {
                try
                {
                    await RunOnceAsync(stoppingToken);
                }
                catch (Exception ex) when (!stoppingToken.IsCancellationRequested)
                {
                    logger.LogError(ex, "Day weather capture run failed.");
                }
            }
            while (await timer.WaitForNextTickAsync(stoppingToken));
        }
        catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
        {
        }
    }

    /// <returns>The number of day snapshots written in this pass.</returns>
    public async Task<int> RunOnceAsync(CancellationToken cancellationToken = default)
    {
        using var scope = scopeFactory.CreateScope();
        var weather = scope.ServiceProvider.GetRequiredService<WeatherService>();
        if (!await weather.IsProviderConfiguredAsync(cancellationToken))
        {
            return 0;
        }

        var db = scope.ServiceProvider.GetRequiredService<IWegmarkerlDbContext>();
        var today = timeProvider.LocalToday();
        var now = timeProvider.GetUtcNow();

        var candidates = await db.TripDays
            .AsNoTracking()
            .Where(d => d.Kind == TripDayKind.Day
                && d.Date == today
                && d.Stops.Any(s => s.Latitude != null && s.Longitude != null))
            .Select(d => new { d.Id, d.Weather })
            .ToListAsync(cancellationToken);

        // SQLite cannot order or compare DateTimeOffset in SQL, so staleness is decided in memory.
        var due = candidates
            .Where(c => DayWeatherCaptureRules.IsDueForCapture(c.Weather, today, now, DayWeatherStaleAfter))
            .OrderBy(c => c.Weather?.CapturedAt ?? DateTimeOffset.MinValue)
            .ThenBy(c => c.Id)
            .Take(MaxDayWeatherCapturesPerRun)
            .ToList();

        var captured = 0;
        foreach (var candidate in due)
        {
            cancellationToken.ThrowIfCancellationRequested();
            try
            {
                if (await weather.CaptureDayAsync(candidate.Id, cancellationToken))
                {
                    captured++;
                }
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                logger.LogError(ex, "Capturing the weather of day {DayId} failed.", candidate.Id);
            }
        }

        return captured;
    }
}
