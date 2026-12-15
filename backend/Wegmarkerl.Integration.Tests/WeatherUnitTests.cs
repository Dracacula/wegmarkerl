using System.Text.Json;
using Wegmarkerl.Businesslogic.Interfaces;
using Wegmarkerl.Businesslogic.Services;
using Wegmarkerl.Businesslogic.Weather;
using Wegmarkerl.Entities.DTOs;
using Wegmarkerl.Entities.Enums;
using Xunit;

namespace Wegmarkerl.Integration.Tests;

public sealed class WeatherUnitTests
{
    [Theory]
    [InlineData(0, WeatherCondition.Clear)]
    [InlineData(1, WeatherCondition.PartlyCloudy)]
    [InlineData(2, WeatherCondition.PartlyCloudy)]
    [InlineData(3, WeatherCondition.Cloudy)]
    [InlineData(45, WeatherCondition.Fog)]
    [InlineData(48, WeatherCondition.Fog)]
    [InlineData(51, WeatherCondition.Drizzle)]
    [InlineData(55, WeatherCondition.Drizzle)]
    [InlineData(57, WeatherCondition.Drizzle)]
    [InlineData(61, WeatherCondition.Rain)]
    [InlineData(63, WeatherCondition.Rain)]
    [InlineData(80, WeatherCondition.Rain)]
    [InlineData(65, WeatherCondition.HeavyRain)]
    [InlineData(67, WeatherCondition.HeavyRain)]
    [InlineData(82, WeatherCondition.HeavyRain)]
    [InlineData(71, WeatherCondition.Snow)]
    [InlineData(77, WeatherCondition.Snow)]
    [InlineData(86, WeatherCondition.Snow)]
    [InlineData(95, WeatherCondition.Thunderstorm)]
    [InlineData(96, WeatherCondition.Thunderstorm)]
    [InlineData(99, WeatherCondition.Thunderstorm)]
    [InlineData(999, WeatherCondition.Cloudy)]
    public void OpenMeteo_MapsWmoCodesCorrectly(int wmoCode, WeatherCondition expected)
    {
        Assert.Equal(expected, OpenMeteoWeatherProvider.MapWmoCode(wmoCode));
    }

    [Theory]
    [InlineData(200, WeatherCondition.Thunderstorm)]
    [InlineData(232, WeatherCondition.Thunderstorm)]
    [InlineData(300, WeatherCondition.Drizzle)]
    [InlineData(321, WeatherCondition.Drizzle)]
    [InlineData(500, WeatherCondition.Rain)]
    [InlineData(501, WeatherCondition.Rain)]
    [InlineData(520, WeatherCondition.Rain)]
    [InlineData(502, WeatherCondition.HeavyRain)]
    [InlineData(503, WeatherCondition.HeavyRain)]
    [InlineData(504, WeatherCondition.HeavyRain)]
    [InlineData(522, WeatherCondition.HeavyRain)]
    [InlineData(600, WeatherCondition.Snow)]
    [InlineData(622, WeatherCondition.Snow)]
    [InlineData(701, WeatherCondition.Fog)]
    [InlineData(741, WeatherCondition.Fog)]
    [InlineData(800, WeatherCondition.Clear)]
    [InlineData(801, WeatherCondition.PartlyCloudy)]
    [InlineData(802, WeatherCondition.PartlyCloudy)]
    [InlineData(803, WeatherCondition.Cloudy)]
    [InlineData(804, WeatherCondition.Cloudy)]
    [InlineData(999, WeatherCondition.Cloudy)]
    public void OpenWeatherMap_MapsConditionIdsCorrectly(int owmId, WeatherCondition expected)
    {
        Assert.Equal(expected, OpenWeatherMapProvider.MapOwmCode(owmId));
    }

    [Theory]
    [InlineData(1000, WeatherCondition.Clear)]
    [InlineData(1003, WeatherCondition.PartlyCloudy)]
    [InlineData(1006, WeatherCondition.Cloudy)]
    [InlineData(1009, WeatherCondition.Cloudy)]
    [InlineData(1030, WeatherCondition.Fog)]
    [InlineData(1135, WeatherCondition.Fog)]
    [InlineData(1147, WeatherCondition.Fog)]
    [InlineData(1150, WeatherCondition.Drizzle)]
    [InlineData(1153, WeatherCondition.Drizzle)]
    [InlineData(1171, WeatherCondition.Drizzle)]
    [InlineData(1063, WeatherCondition.Rain)]
    [InlineData(1183, WeatherCondition.Rain)]
    [InlineData(1189, WeatherCondition.Rain)]
    [InlineData(1240, WeatherCondition.Rain)]
    [InlineData(1192, WeatherCondition.HeavyRain)]
    [InlineData(1195, WeatherCondition.HeavyRain)]
    [InlineData(1246, WeatherCondition.HeavyRain)]
    [InlineData(1066, WeatherCondition.Snow)]
    [InlineData(1114, WeatherCondition.Snow)]
    [InlineData(1213, WeatherCondition.Snow)]
    [InlineData(1225, WeatherCondition.Snow)]
    [InlineData(1258, WeatherCondition.Snow)]
    [InlineData(1087, WeatherCondition.Thunderstorm)]
    [InlineData(1273, WeatherCondition.Thunderstorm)]
    [InlineData(1276, WeatherCondition.Thunderstorm)]
    [InlineData(1282, WeatherCondition.Thunderstorm)]
    [InlineData(9999, WeatherCondition.Cloudy)]
    public void WeatherApi_MapsConditionCodesCorrectly(int code, WeatherCondition expected)
    {
        Assert.Equal(expected, WeatherApiProvider.MapWeatherApiCode(code));
    }

    [Fact]
    public void BucketCoordinates_RoundsToPointZeroFiveGridAndNormalizesZero()
    {
        // Two stops ~1km apart in central Vienna bucket together
        var stephansdom = WeatherService.BucketCoordinates(48.2082, 16.3738);
        var hofburg = WeatherService.BucketCoordinates(48.2065, 16.3656);
        Assert.Equal((48.20, 16.35), stephansdom);
        Assert.Equal((48.20, 16.35), hofburg);

        // Stop > 5 km away gets a distinct bucket
        var schonbrunn = WeatherService.BucketCoordinates(48.1845, 16.3122);
        Assert.Equal((48.20, 16.30), schonbrunn);
        Assert.NotEqual(stephansdom, schonbrunn);

        // Negative zero normalization
        var nearZero = WeatherService.BucketCoordinates(-0.01, -0.01);
        Assert.Equal("0.00", nearZero.Lat.ToString("F2", System.Globalization.CultureInfo.InvariantCulture));
        Assert.Equal("0.00", nearZero.Lng.ToString("F2", System.Globalization.CultureInfo.InvariantCulture));
    }

    [Theory]
    [InlineData(8, 0, 8)]
    [InlineData(14, 29, 14)]
    [InlineData(14, 30, 15)]
    [InlineData(14, 45, 15)]
    [InlineData(23, 30, 23)]
    [InlineData(23, 59, 23)]
    public void RoundToNearestHour_RoundsAtThirtyMinutesAndClampsAt23(int hour, int minute, int expected)
    {
        Assert.Equal(expected, WeatherService.RoundToNearestHour(new TimeOnly(hour, minute)));
    }

    [Fact]
    public void MatchStopWeather_UsesClosestHourWhenStartTimeSetAndDaySummaryWhenNull()
    {
        var forecast = new LocationDayWeather(
            Condition: WeatherCondition.PartlyCloudy,
            TempMinC: 11.0,
            TempMaxC: 22.0,
            PrecipitationProbability: 40,
            WindSpeedKmh: 16.0,
            Hours:
            [
                new WeatherHourSlot(9, 14.0, 13.5, WeatherCondition.Clear, 10, 8.0),
                new WeatherHourSlot(12, 19.0, 18.5, WeatherCondition.PartlyCloudy, 20, 12.0),
                new WeatherHourSlot(15, 22.0, 21.0, WeatherCondition.Rain, 75, 16.0),
                new WeatherHourSlot(18, 17.5, 16.5, WeatherCondition.Drizzle, 40, 14.0)
            ]);

        // 13:45 rounds to 14 -> closest slot is 15 (distance 1 vs 2 to 12)
        var withTime = WeatherService.MatchStopWeather(forecast, new TimeOnly(13, 45));
        Assert.True(withTime.IsHourly);
        Assert.Equal(15, withTime.MatchedHour);
        Assert.Equal(22.0, withTime.TemperatureC);
        Assert.Equal(21.0, withTime.FeelsLikeC);
        Assert.Equal(WeatherCondition.Rain, withTime.Condition);
        Assert.Equal(75, withTime.PrecipitationProbability);
        Assert.Equal(11.0, withTime.TempMinC);
        Assert.Equal(22.0, withTime.TempMaxC);

        // Null StartTime uses daily summary with temperatureC = tempMaxC
        var withoutTime = WeatherService.MatchStopWeather(forecast, null);
        Assert.False(withoutTime.IsHourly);
        Assert.Null(withoutTime.MatchedHour);
        Assert.Equal(22.0, withoutTime.TemperatureC);
        Assert.Equal(11.0, withoutTime.TempMinC);
        Assert.Equal(22.0, withoutTime.TempMaxC);
        Assert.Null(withoutTime.FeelsLikeC);
        Assert.Equal(WeatherCondition.PartlyCloudy, withoutTime.Condition);
        Assert.Equal(40, withoutTime.PrecipitationProbability);
    }

    [Fact]
    public void ExtractDaytimeSlots_OmitsMissingPastHoursAndHandlesCoarseTimezoneShiftedGrids()
    {
        // Partial hourly day (only hours 13..23 available) -> omits 6, 9, 12 and never zero-fills
        var partialHourly = Enumerable.Range(13, 11)
            .Select(h => new WeatherHourSlot(h, 15.0 + h * 0.1, null, WeatherCondition.Clear, 10, 10.0))
            .ToList();

        var partialSlots = WeatherService.ExtractDaytimeSlots(partialHourly);
        Assert.Equal([15, 18, 21], partialSlots.Select(s => s.Hour).ToArray());

        // Coarse OWM 3-hour grid shifted by UTC+1 (hours 1, 4, 7, 10, 13, 16, 19, 22)
        var owmUtcPlus1 = new[] { 1, 4, 7, 10, 13, 16, 19, 22 }
            .Select(h => new WeatherHourSlot(h, 12.0, 11.0, WeatherCondition.PartlyCloudy, 20, 12.0))
            .ToList();

        var shiftedSlots = WeatherService.ExtractDaytimeSlots(owmUtcPlus1);
        Assert.Equal([7, 10, 13, 16, 19, 22], shiftedSlots.Select(s => s.Hour).ToArray());

        // Partial coarse OWM grid (late afternoon onward: 16, 19, 22)
        var partialOwm = new[] { 16, 19, 22 }
            .Select(h => new WeatherHourSlot(h, 16.0, 15.0, WeatherCondition.Rain, 60, 14.0))
            .ToList();

        var partialOwmSlots = WeatherService.ExtractDaytimeSlots(partialOwm);
        Assert.Equal([16, 19, 22], partialOwmSlots.Select(s => s.Hour).ToArray());
    }

    [Fact]
    public void OpenMeteo_ParsesResponseIncludingNullableHourlyFields()
    {
        var json = """
        {
          "hourly": {
            "time": ["2026-12-18T06:00", "2026-12-18T12:00", "2026-12-18T18:00"],
            "temperature_2m": [8.4, 15.2, 11.0],
            "apparent_temperature": [7.1, null, 9.8],
            "precipitation_probability": [null, 20, 65],
            "weather_code": [3, 0, 61],
            "wind_speed_10m": [10.4, 12.6, 18.2]
          },
          "daily": {
            "time": ["2026-12-18"],
            "weather_code": [2],
            "temperature_2m_max": [16.0],
            "temperature_2m_min": [7.5],
            "precipitation_probability_max": [65],
            "wind_speed_10m_max": [18.2]
          }
        }
        """;

        using var doc = JsonDocument.Parse(json);
        var parsed = OpenMeteoWeatherProvider.ParseResponse(doc.RootElement, new DateOnly(2026, 12, 18));

        Assert.NotNull(parsed);
        Assert.Equal(WeatherCondition.PartlyCloudy, parsed!.Condition);
        Assert.Equal(7.5, parsed.TempMinC);
        Assert.Equal(16.0, parsed.TempMaxC);
        Assert.Equal(65, parsed.PrecipitationProbability);
        Assert.Equal(18.2, parsed.WindSpeedKmh);
        Assert.Equal(3, parsed.Hours.Count);
        Assert.Null(parsed.Hours[0].PrecipitationProbability);
        Assert.Null(parsed.Hours[1].FeelsLikeC);
        Assert.Equal(WeatherCondition.Rain, parsed.Hours[2].Condition);
    }

    [Fact]
    public void OpenWeatherMap_ParsesResponseWithTimezoneOffsetAndUnitConversions()
    {
        // 2026-12-18T11:00:00Z + 3600s (UTC+1) => 2026-12-18 12:00 local
        var dt1 = new DateTimeOffset(2026, 12, 18, 11, 0, 0, TimeSpan.Zero).ToUnixTimeSeconds();
        // 2026-12-18T14:00:00Z + 3600s (UTC+1) => 2026-12-18 15:00 local
        var dt2 = new DateTimeOffset(2026, 12, 18, 14, 0, 0, TimeSpan.Zero).ToUnixTimeSeconds();
        // Next day: 2026-12-19T11:00:00Z + 3600s => excluded
        var dtNextDay = new DateTimeOffset(2026, 12, 19, 11, 0, 0, TimeSpan.Zero).ToUnixTimeSeconds();

        var json = $$"""
        {
          "city": { "timezone": 3600 },
          "list": [
            {
              "dt": {{dt1}},
              "main": { "temp": 12.0, "feels_like": 11.2, "temp_min": 10.5, "temp_max": 13.0 },
              "weather": [{ "id": 800 }],
              "wind": { "speed": 5.0 },
              "pop": 0.15
            },
            {
              "dt": {{dt2}},
              "main": { "temp": 15.0, "feels_like": 14.4, "temp_min": 14.0, "temp_max": 16.2 },
              "weather": [{ "id": 502 }],
              "wind": { "speed": 10.0 },
              "pop": 0.8
            },
            {
              "dt": {{dtNextDay}},
              "main": { "temp": 25.0, "feels_like": 25.0, "temp_min": 25.0, "temp_max": 25.0 },
              "weather": [{ "id": 800 }],
              "wind": { "speed": 1.0 },
              "pop": 0.0
            }
          ]
        }
        """;

        using var doc = JsonDocument.Parse(json);
        var parsed = OpenWeatherMapProvider.ParseResponse(doc.RootElement, new DateOnly(2026, 12, 18));

        Assert.NotNull(parsed);
        Assert.Equal(2, parsed!.Hours.Count);
        Assert.Equal(12, parsed.Hours[0].Hour);
        Assert.Equal(18.0, parsed.Hours[0].WindSpeedKmh); // 5.0 m/s * 3.6
        Assert.Equal(15, parsed.Hours[0].PrecipitationProbability);
        Assert.Equal(15, parsed.Hours[1].Hour);
        Assert.Equal(36.0, parsed.Hours[1].WindSpeedKmh); // 10.0 m/s * 3.6
        Assert.Equal(80, parsed.Hours[1].PrecipitationProbability);
        Assert.Equal(WeatherCondition.HeavyRain, parsed.Condition);
        Assert.Equal(10.5, parsed.TempMinC);
        Assert.Equal(16.2, parsed.TempMaxC);
    }

    [Fact]
    public void WeatherApi_ParsesMatchingDateAndReturnsNullWhenDateMissing()
    {
        var json = """
        {
          "forecast": {
            "forecastday": [
              {
                "date": "2026-12-18",
                "day": {
                  "maxtemp_c": 19.4,
                  "mintemp_c": 9.2,
                  "maxwind_kph": 15.5,
                  "daily_chance_of_rain": 35,
                  "daily_chance_of_snow": 0,
                  "condition": { "code": 1003 }
                },
                "hour": [
                  {
                    "time": "2026-12-18 09:00",
                    "temp_c": 12.5,
                    "feelslike_c": 11.9,
                    "wind_kph": 11.0,
                    "chance_of_rain": 10,
                    "chance_of_snow": 0,
                    "condition": { "code": 1000 }
                  },
                  {
                    "time": "2026-12-18 15:00",
                    "temp_c": 19.4,
                    "feelslike_c": 18.8,
                    "wind_kph": 15.5,
                    "chance_of_rain": 35,
                    "chance_of_snow": 5,
                    "condition": { "code": 1183 }
                  }
                ]
              }
            ]
          }
        }
        """;

        using var doc = JsonDocument.Parse(json);
        var parsed = WeatherApiProvider.ParseResponse(doc.RootElement, new DateOnly(2026, 12, 18));
        Assert.NotNull(parsed);
        Assert.Equal(WeatherCondition.PartlyCloudy, parsed!.Condition);
        Assert.Equal(9.2, parsed.TempMinC);
        Assert.Equal(19.4, parsed.TempMaxC);
        Assert.Equal(35, parsed.PrecipitationProbability);
        Assert.Equal(2, parsed.Hours.Count);
        Assert.Equal(WeatherCondition.Rain, parsed.Hours[1].Condition);

        // Missing date (e.g. free-tier 3-day cap) returns null cleanly
        var missing = WeatherApiProvider.ParseResponse(doc.RootElement, new DateOnly(2026, 12, 24));
        Assert.Null(missing);
    }

    [Fact]
    public async Task WeatherRequestCoalescer_DeduplicatesConcurrentCallsCleansUpAndIsolatesCancellation()
    {
        var coalescer = new WeatherRequestCoalescer();
        var started = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        var release = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        var executions = 0;

        async Task<CachedWeatherEntry> SlowFactory()
        {
            Interlocked.Increment(ref executions);
            started.TrySetResult();
            await release.Task;
            var forecast = new LocationDayWeather(WeatherCondition.Clear, 10, 20, 0, 5, []);
            return new CachedWeatherEntry(forecast, DateTimeOffset.UtcNow, IsNegative: false);
        }

        // Launch 8 concurrent callers for the same key, plus 1 caller that cancels early
        using var cancelCts = new CancellationTokenSource();
        var cancelledCaller = coalescer.GetOrRunAsync("key-1", SlowFactory, cancelCts.Token);
        await started.Task;

        var otherCallers = Enumerable.Range(0, 7)
            .Select(_ => coalescer.GetOrRunAsync("key-1", SlowFactory, CancellationToken.None))
            .ToArray();

        // Cancel the first caller; it should throw OperationCanceledException without cancelling the shared fetch
        cancelCts.Cancel();
        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => cancelledCaller);

        // Release the shared upstream task; all 7 remaining callers succeed with a single execution
        release.SetResult();
        var results = await Task.WhenAll(otherCallers);

        Assert.Equal(1, executions);
        Assert.All(results, r =>
        {
            Assert.NotNull(r.Forecast);
            Assert.Equal(WeatherCondition.Clear, r.Forecast!.Condition);
        });

        // After completion, the key is cleaned up so a subsequent uncached call executes again
        var next = await coalescer.GetOrRunAsync(
            "key-1",
            () =>
            {
                Interlocked.Increment(ref executions);
                return Task.FromResult(new CachedWeatherEntry(null, DateTimeOffset.UtcNow, IsNegative: true));
            },
            CancellationToken.None);

        Assert.Equal(2, executions);
        Assert.True(next.IsNegative);
    }
}
