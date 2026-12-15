using System.Globalization;
using System.Text.Json;
using Wegmarkerl.Businesslogic.Interfaces;
using Wegmarkerl.Entities.DTOs;
using Wegmarkerl.Entities.Enums;

namespace Wegmarkerl.Businesslogic.Weather;

public sealed class OpenMeteoWeatherProvider(HttpClient httpClient) : IWeatherProvider
{
    public const string DefaultBaseUrl = "https://api.open-meteo.com";

    public string ProviderKey => "open-meteo";
    public bool RequiresApiKey => false;

    public async Task<LocationDayWeather?> GetDayForecastAsync(
        WeatherRequest request,
        CancellationToken cancellationToken = default)
    {
        var todayUtc = DateOnly.FromDateTime(DateTime.UtcNow);
        if (request.Date < todayUtc.AddDays(-1) || request.Date > todayUtc.AddDays(15))
        {
            return null;
        }

        var baseUrl = string.IsNullOrWhiteSpace(request.BaseUrl)
            ? DefaultBaseUrl
            : request.BaseUrl.TrimEnd('/');

        var dateStr = request.Date.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
        var url = string.Format(
            CultureInfo.InvariantCulture,
            "{0}/v1/forecast?latitude={1:F4}&longitude={2:F4}&hourly=temperature_2m,apparent_temperature,precipitation_probability,weather_code,wind_speed_10m&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,wind_speed_10m_max&timezone=auto&start_date={3}&end_date={3}",
            baseUrl,
            request.Latitude,
            request.Longitude,
            dateStr);

        using var response = await httpClient.GetAsync(url, cancellationToken);
        if (!response.IsSuccessStatusCode)
        {
            return null;
        }

        await using var stream = await response.Content.ReadAsStreamAsync(cancellationToken);
        using var doc = await JsonDocument.ParseAsync(stream, cancellationToken: cancellationToken);
        return ParseResponse(doc.RootElement, request.Date);
    }

    public static LocationDayWeather? ParseResponse(JsonElement root, DateOnly requestedDate)
    {
        var hours = new List<WeatherHourSlot>();
        var datePrefix = requestedDate.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);

        if (root.TryGetProperty("hourly", out var hourly) &&
            hourly.TryGetProperty("time", out var times) &&
            times.ValueKind == JsonValueKind.Array)
        {
            var temps = GetOptionalArray(hourly, "temperature_2m");
            var feels = GetOptionalArray(hourly, "apparent_temperature");
            var precip = GetOptionalArray(hourly, "precipitation_probability");
            var codes = GetOptionalArray(hourly, "weather_code");
            var winds = GetOptionalArray(hourly, "wind_speed_10m");

            var count = times.GetArrayLength();
            for (var i = 0; i < count; i++)
            {
                var timeStr = times[i].GetString();
                if (string.IsNullOrWhiteSpace(timeStr) ||
                    !timeStr.StartsWith(datePrefix, StringComparison.Ordinal) ||
                    !TryParseIsoHour(timeStr, out var hour))
                {
                    continue;
                }

                var temp = GetDoubleAt(temps, i);
                if (!temp.HasValue)
                {
                    continue;
                }

                var code = GetIntAt(codes, i) ?? 0;
                hours.Add(new WeatherHourSlot(
                    Hour: hour,
                    TemperatureC: Math.Round(temp.Value, 1),
                    FeelsLikeC: RoundNullable(GetDoubleAt(feels, i)),
                    Condition: MapWmoCode(code),
                    PrecipitationProbability: ClampPrecip(GetIntAt(precip, i)),
                    WindSpeedKmh: RoundNullable(GetDoubleAt(winds, i))));
            }
        }

        double? tempMin = null;
        double? tempMax = null;
        WeatherCondition? dailyCondition = null;
        int? dailyPrecip = null;
        double? dailyWind = null;

        if (root.TryGetProperty("daily", out var daily) &&
            daily.TryGetProperty("time", out var dailyTimes) &&
            dailyTimes.ValueKind == JsonValueKind.Array &&
            dailyTimes.GetArrayLength() > 0)
        {
            var idx = -1;
            for (var i = 0; i < dailyTimes.GetArrayLength(); i++)
            {
                if (string.Equals(dailyTimes[i].GetString(), datePrefix, StringComparison.Ordinal))
                {
                    idx = i;
                    break;
                }
            }

            if (idx < 0)
            {
                idx = 0;
            }

            tempMin = RoundNullable(GetDoubleAt(GetOptionalArray(daily, "temperature_2m_min"), idx));
            tempMax = RoundNullable(GetDoubleAt(GetOptionalArray(daily, "temperature_2m_max"), idx));
            var dailyCode = GetIntAt(GetOptionalArray(daily, "weather_code"), idx);
            if (dailyCode.HasValue)
            {
                dailyCondition = MapWmoCode(dailyCode.Value);
            }
            dailyPrecip = ClampPrecip(GetIntAt(GetOptionalArray(daily, "precipitation_probability_max"), idx));
            dailyWind = RoundNullable(GetDoubleAt(GetOptionalArray(daily, "wind_speed_10m_max"), idx));
        }

        if (!tempMin.HasValue || !tempMax.HasValue)
        {
            if (hours.Count == 0)
            {
                return null;
            }

            tempMin ??= hours.Min(h => h.TemperatureC);
            tempMax ??= hours.Max(h => h.TemperatureC);
        }

        var condition = dailyCondition ?? WeatherProviderHelpers.PickDominantCondition(hours);
        var precipProb = dailyPrecip ?? WeatherProviderHelpers.MaxPrecip(hours);
        var windKmh = dailyWind ?? WeatherProviderHelpers.MaxWind(hours);

        return new LocationDayWeather(
            Condition: condition,
            TempMinC: tempMin.Value,
            TempMaxC: tempMax.Value,
            PrecipitationProbability: precipProb,
            WindSpeedKmh: windKmh,
            Hours: hours);
    }

    public static WeatherCondition MapWmoCode(int code) => code switch
    {
        0 => WeatherCondition.Clear,
        1 or 2 => WeatherCondition.PartlyCloudy,
        3 => WeatherCondition.Cloudy,
        45 or 48 => WeatherCondition.Fog,
        51 or 53 or 55 or 56 or 57 => WeatherCondition.Drizzle,
        61 or 63 or 66 or 80 or 81 => WeatherCondition.Rain,
        65 or 67 or 82 => WeatherCondition.HeavyRain,
        71 or 73 or 75 or 77 or 85 or 86 => WeatherCondition.Snow,
        95 or 96 or 99 => WeatherCondition.Thunderstorm,
        _ => WeatherCondition.Cloudy
    };

    private static JsonElement? GetOptionalArray(JsonElement parent, string name) =>
        parent.TryGetProperty(name, out var prop) && prop.ValueKind == JsonValueKind.Array ? prop : null;

    private static double? GetDoubleAt(JsonElement? arr, int index)
    {
        if (!arr.HasValue || index >= arr.Value.GetArrayLength())
        {
            return null;
        }

        var el = arr.Value[index];
        return el.ValueKind == JsonValueKind.Number && el.TryGetDouble(out var v) ? v : null;
    }

    private static int? GetIntAt(JsonElement? arr, int index)
    {
        if (!arr.HasValue || index >= arr.Value.GetArrayLength())
        {
            return null;
        }

        var el = arr.Value[index];
        if (el.ValueKind != JsonValueKind.Number)
        {
            return null;
        }

        if (el.TryGetInt32(out var iv))
        {
            return iv;
        }

        return el.TryGetDouble(out var dv) ? (int)Math.Round(dv) : null;
    }

    private static bool TryParseIsoHour(string value, out int hour)
    {
        hour = 0;
        var tIdx = value.IndexOf('T');
        if (tIdx < 0 || tIdx + 2 >= value.Length)
        {
            return false;
        }

        return int.TryParse(value.AsSpan(tIdx + 1, 2), NumberStyles.Integer, CultureInfo.InvariantCulture, out hour)
            && hour is >= 0 and <= 23;
    }

    private static double? RoundNullable(double? value) =>
        value.HasValue ? Math.Round(value.Value, 1) : null;

    private static int? ClampPrecip(int? value) =>
        value.HasValue ? Math.Clamp(value.Value, 0, 100) : null;
}

public sealed class OpenWeatherMapProvider(HttpClient httpClient) : IWeatherProvider
{
    public const string DefaultBaseUrl = "https://api.openweathermap.org";

    public string ProviderKey => "openweathermap";
    public bool RequiresApiKey => true;

    public async Task<LocationDayWeather?> GetDayForecastAsync(
        WeatherRequest request,
        CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(request.ApiKey))
        {
            return null;
        }

        var todayUtc = DateOnly.FromDateTime(DateTime.UtcNow);
        if (request.Date < todayUtc.AddDays(-1) || request.Date > todayUtc.AddDays(6))
        {
            return null;
        }

        var baseUrl = string.IsNullOrWhiteSpace(request.BaseUrl)
            ? DefaultBaseUrl
            : request.BaseUrl.TrimEnd('/');

        var url = string.Format(
            CultureInfo.InvariantCulture,
            "{0}/data/2.5/forecast?lat={1:F4}&lon={2:F4}&appid={3}&units=metric",
            baseUrl,
            request.Latitude,
            request.Longitude,
            Uri.EscapeDataString(request.ApiKey));

        using var response = await httpClient.GetAsync(url, cancellationToken);
        if (!response.IsSuccessStatusCode)
        {
            return null;
        }

        await using var stream = await response.Content.ReadAsStreamAsync(cancellationToken);
        using var doc = await JsonDocument.ParseAsync(stream, cancellationToken: cancellationToken);
        return ParseResponse(doc.RootElement, request.Date);
    }

    public static LocationDayWeather? ParseResponse(JsonElement root, DateOnly requestedDate)
    {
        if (!root.TryGetProperty("list", out var list) || list.ValueKind != JsonValueKind.Array)
        {
            return null;
        }

        var tzOffsetSeconds = 0;
        if (root.TryGetProperty("city", out var city) &&
            city.TryGetProperty("timezone", out var tzEl) &&
            tzEl.ValueKind == JsonValueKind.Number &&
            tzEl.TryGetInt32(out var tz))
        {
            tzOffsetSeconds = tz;
        }

        var offset = TimeSpan.FromSeconds(tzOffsetSeconds);
        var slotsByHour = new SortedDictionary<int, WeatherHourSlot>();
        double? minTemp = null;
        double? maxTemp = null;

        foreach (var item in list.EnumerateArray())
        {
            if (!item.TryGetProperty("dt", out var dtEl) || !dtEl.TryGetInt64(out var dtUnix))
            {
                continue;
            }

            var localTime = DateTimeOffset.FromUnixTimeSeconds(dtUnix).ToOffset(offset);
            if (DateOnly.FromDateTime(localTime.DateTime) != requestedDate)
            {
                continue;
            }

            if (!item.TryGetProperty("main", out var main) ||
                !main.TryGetProperty("temp", out var tempEl) ||
                !tempEl.TryGetDouble(out var temp))
            {
                continue;
            }

            var itemMin = main.TryGetProperty("temp_min", out var tMinEl) && tMinEl.TryGetDouble(out var tMin) ? tMin : temp;
            var itemMax = main.TryGetProperty("temp_max", out var tMaxEl) && tMaxEl.TryGetDouble(out var tMax) ? tMax : temp;
            minTemp = minTemp.HasValue ? Math.Min(minTemp.Value, itemMin) : itemMin;
            maxTemp = maxTemp.HasValue ? Math.Max(maxTemp.Value, itemMax) : itemMax;

            double? feelsLike = main.TryGetProperty("feels_like", out var feelsEl) && feelsEl.TryGetDouble(out var feels)
                ? Math.Round(feels, 1)
                : null;

            var condition = WeatherCondition.Cloudy;
            if (item.TryGetProperty("weather", out var weatherArr) &&
                weatherArr.ValueKind == JsonValueKind.Array &&
                weatherArr.GetArrayLength() > 0 &&
                weatherArr[0].TryGetProperty("id", out var idEl) &&
                idEl.TryGetInt32(out var owmId))
            {
                condition = MapOwmCode(owmId);
            }

            int? precipProb = null;
            if (item.TryGetProperty("pop", out var popEl) && popEl.TryGetDouble(out var pop))
            {
                precipProb = Math.Clamp((int)Math.Round(pop * 100.0), 0, 100);
            }

            double? windKmh = null;
            if (item.TryGetProperty("wind", out var windObj) &&
                windObj.TryGetProperty("speed", out var speedEl) &&
                speedEl.TryGetDouble(out var speedMs))
            {
                windKmh = Math.Round(speedMs * 3.6, 1);
            }

            slotsByHour[localTime.Hour] = new WeatherHourSlot(
                Hour: localTime.Hour,
                TemperatureC: Math.Round(temp, 1),
                FeelsLikeC: feelsLike,
                Condition: condition,
                PrecipitationProbability: precipProb,
                WindSpeedKmh: windKmh);
        }

        if (slotsByHour.Count == 0 || !minTemp.HasValue || !maxTemp.HasValue)
        {
            return null;
        }

        var hours = slotsByHour.Values.ToList();
        return new LocationDayWeather(
            Condition: WeatherProviderHelpers.PickDominantCondition(hours),
            TempMinC: Math.Round(minTemp.Value, 1),
            TempMaxC: Math.Round(maxTemp.Value, 1),
            PrecipitationProbability: WeatherProviderHelpers.MaxPrecip(hours),
            WindSpeedKmh: WeatherProviderHelpers.MaxWind(hours),
            Hours: hours);
    }

    public static WeatherCondition MapOwmCode(int id) => id switch
    {
        >= 200 and <= 299 => WeatherCondition.Thunderstorm,
        >= 300 and <= 399 => WeatherCondition.Drizzle,
        502 or 503 or 504 or 522 => WeatherCondition.HeavyRain,
        >= 500 and <= 599 => WeatherCondition.Rain,
        >= 600 and <= 699 => WeatherCondition.Snow,
        >= 700 and <= 799 => WeatherCondition.Fog,
        800 => WeatherCondition.Clear,
        801 or 802 => WeatherCondition.PartlyCloudy,
        803 or 804 => WeatherCondition.Cloudy,
        _ => WeatherCondition.Cloudy
    };
}

public sealed class WeatherApiProvider(HttpClient httpClient) : IWeatherProvider
{
    public const string DefaultBaseUrl = "https://api.weatherapi.com";

    public string ProviderKey => "weatherapi";
    public bool RequiresApiKey => true;

    public async Task<LocationDayWeather?> GetDayForecastAsync(
        WeatherRequest request,
        CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(request.ApiKey))
        {
            return null;
        }

        var daysAhead = ComputeForecastDays(request.Date, request.Longitude, DateTime.UtcNow);
        if (!daysAhead.HasValue)
        {
            return null;
        }

        var baseUrl = string.IsNullOrWhiteSpace(request.BaseUrl)
            ? DefaultBaseUrl
            : request.BaseUrl.TrimEnd('/');

        var url = string.Format(
            CultureInfo.InvariantCulture,
            "{0}/v1/forecast.json?key={1}&q={2:F4},{3:F4}&days={4}&aqi=no&alerts=no",
            baseUrl,
            Uri.EscapeDataString(request.ApiKey),
            request.Latitude,
            request.Longitude,
            daysAhead.Value);

        using var response = await httpClient.GetAsync(url, cancellationToken);
        if (!response.IsSuccessStatusCode)
        {
            return null;
        }

        await using var stream = await response.Content.ReadAsStreamAsync(cancellationToken);
        using var doc = await JsonDocument.ParseAsync(stream, cancellationToken: cancellationToken);
        return ParseResponse(doc.RootElement, request.Date);
    }

    public static int? ComputeForecastDays(DateOnly requestedDate, double longitude, DateTime utcNow)
    {
        var approxOffsetHours = Math.Clamp(Math.Round(longitude / 15.0, MidpointRounding.AwayFromZero), -12.0, 14.0);
        var approxLocalDate = DateOnly.FromDateTime(utcNow.AddHours(approxOffsetHours));
        if (requestedDate < approxLocalDate.AddDays(-1) || requestedDate > approxLocalDate.AddDays(14))
        {
            return null;
        }

        // Add +1 safety day beyond the solar-longitude local date to cover political/DST timezone skew;
        // ParseResponse matches the exact requestedDate string against forecastday[].date.
        return Math.Clamp((requestedDate.DayNumber - approxLocalDate.DayNumber) + 2, 1, 14);
    }

    public static LocationDayWeather? ParseResponse(JsonElement root, DateOnly requestedDate)
    {
        if (!root.TryGetProperty("forecast", out var forecast) ||
            !forecast.TryGetProperty("forecastday", out var forecastDays) ||
            forecastDays.ValueKind != JsonValueKind.Array)
        {
            return null;
        }

        var targetDateStr = requestedDate.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
        JsonElement? matchedDay = null;

        foreach (var item in forecastDays.EnumerateArray())
        {
            if (item.TryGetProperty("date", out var dateEl) &&
                string.Equals(dateEl.GetString(), targetDateStr, StringComparison.Ordinal))
            {
                matchedDay = item;
                break;
            }
        }

        if (!matchedDay.HasValue)
        {
            return null;
        }

        var hours = new List<WeatherHourSlot>();
        if (matchedDay.Value.TryGetProperty("hour", out var hourArr) &&
            hourArr.ValueKind == JsonValueKind.Array)
        {
            foreach (var h in hourArr.EnumerateArray())
            {
                var timeStr = h.TryGetProperty("time", out var tEl) ? tEl.GetString() : null;
                if (string.IsNullOrWhiteSpace(timeStr) || !TryParseLocalHour(timeStr, out var hour))
                {
                    continue;
                }

                if (!h.TryGetProperty("temp_c", out var tempEl) || !tempEl.TryGetDouble(out var temp))
                {
                    continue;
                }

                double? feels = h.TryGetProperty("feelslike_c", out var fEl) && fEl.TryGetDouble(out var fv)
                    ? Math.Round(fv, 1)
                    : null;

                double? wind = h.TryGetProperty("wind_kph", out var wEl) && wEl.TryGetDouble(out var wv)
                    ? Math.Round(wv, 1)
                    : null;

                var chanceRain = TryReadInt(h, "chance_of_rain");
                var chanceSnow = TryReadInt(h, "chance_of_snow");
                int? precip = (chanceRain, chanceSnow) switch
                {
                    (int r, int s) => Math.Clamp(Math.Max(r, s), 0, 100),
                    (int r, null) => Math.Clamp(r, 0, 100),
                    (null, int s) => Math.Clamp(s, 0, 100),
                    _ => null
                };

                var condition = WeatherCondition.Cloudy;
                if (h.TryGetProperty("condition", out var condObj) &&
                    condObj.TryGetProperty("code", out var codeEl) &&
                    codeEl.TryGetInt32(out var code))
                {
                    condition = MapWeatherApiCode(code);
                }

                hours.Add(new WeatherHourSlot(
                    Hour: hour,
                    TemperatureC: Math.Round(temp, 1),
                    FeelsLikeC: feels,
                    Condition: condition,
                    PrecipitationProbability: precip,
                    WindSpeedKmh: wind));
            }
        }

        double? tempMin = null;
        double? tempMax = null;
        double? maxWind = null;
        int? dailyPrecip = null;
        WeatherCondition? dailyCondition = null;

        if (matchedDay.Value.TryGetProperty("day", out var dayObj))
        {
            if (dayObj.TryGetProperty("mintemp_c", out var minEl) && minEl.TryGetDouble(out var minV))
            {
                tempMin = Math.Round(minV, 1);
            }
            if (dayObj.TryGetProperty("maxtemp_c", out var maxEl) && maxEl.TryGetDouble(out var maxV))
            {
                tempMax = Math.Round(maxV, 1);
            }
            if (dayObj.TryGetProperty("maxwind_kph", out var windEl) && windEl.TryGetDouble(out var windV))
            {
                maxWind = Math.Round(windV, 1);
            }

            var dRain = TryReadInt(dayObj, "daily_chance_of_rain");
            var dSnow = TryReadInt(dayObj, "daily_chance_of_snow");
            dailyPrecip = (dRain, dSnow) switch
            {
                (int r, int s) => Math.Clamp(Math.Max(r, s), 0, 100),
                (int r, null) => Math.Clamp(r, 0, 100),
                (null, int s) => Math.Clamp(s, 0, 100),
                _ => null
            };

            if (dayObj.TryGetProperty("condition", out var condObj) &&
                condObj.TryGetProperty("code", out var codeEl) &&
                codeEl.TryGetInt32(out var code))
            {
                dailyCondition = MapWeatherApiCode(code);
            }
        }

        if (!tempMin.HasValue || !tempMax.HasValue)
        {
            if (hours.Count == 0)
            {
                return null;
            }

            tempMin ??= hours.Min(h => h.TemperatureC);
            tempMax ??= hours.Max(h => h.TemperatureC);
        }

        return new LocationDayWeather(
            Condition: dailyCondition ?? WeatherProviderHelpers.PickDominantCondition(hours),
            TempMinC: tempMin.Value,
            TempMaxC: tempMax.Value,
            PrecipitationProbability: dailyPrecip ?? WeatherProviderHelpers.MaxPrecip(hours),
            WindSpeedKmh: maxWind ?? WeatherProviderHelpers.MaxWind(hours),
            Hours: hours);
    }

    public static WeatherCondition MapWeatherApiCode(int code) => code switch
    {
        1000 => WeatherCondition.Clear,
        1003 => WeatherCondition.PartlyCloudy,
        1006 or 1009 => WeatherCondition.Cloudy,
        1030 or 1135 or 1147 => WeatherCondition.Fog,
        1072 or 1150 or 1153 or 1168 or 1171 => WeatherCondition.Drizzle,
        1063 or 1180 or 1183 or 1186 or 1189 or 1198 or 1201 or 1240 or 1243 => WeatherCondition.Rain,
        1192 or 1195 or 1246 => WeatherCondition.HeavyRain,
        1066 or 1069 or 1114 or 1117 or 1204 or 1207 or 1210 or 1213 or 1216 or 1219 or 1222 or 1225
            or 1237 or 1249 or 1252 or 1255 or 1258 or 1261 or 1264 => WeatherCondition.Snow,
        1087 or 1273 or 1276 or 1279 or 1282 => WeatherCondition.Thunderstorm,
        _ => WeatherCondition.Cloudy
    };

    private static bool TryParseLocalHour(string value, out int hour)
    {
        hour = 0;
        var sepIdx = value.IndexOf(' ');
        if (sepIdx < 0)
        {
            sepIdx = value.IndexOf('T');
        }
        if (sepIdx < 0 || sepIdx + 2 >= value.Length)
        {
            return false;
        }

        return int.TryParse(value.AsSpan(sepIdx + 1, 2), NumberStyles.Integer, CultureInfo.InvariantCulture, out hour)
            && hour is >= 0 and <= 23;
    }

    private static int? TryReadInt(JsonElement element, string propertyName)
    {
        if (!element.TryGetProperty(propertyName, out var prop) || prop.ValueKind != JsonValueKind.Number)
        {
            return null;
        }

        if (prop.TryGetInt32(out var iv))
        {
            return iv;
        }

        return prop.TryGetDouble(out var dv) ? (int)Math.Round(dv) : null;
    }
}

public sealed class WeatherProviderResolver(IEnumerable<IWeatherProvider> providers) : IWeatherProviderResolver
{
    private readonly Dictionary<string, IWeatherProvider> _providers =
        providers.ToDictionary(p => p.ProviderKey, StringComparer.OrdinalIgnoreCase);

    public IWeatherProvider? Resolve(string providerKey)
    {
        if (string.IsNullOrWhiteSpace(providerKey) ||
            string.Equals(providerKey, "disabled", StringComparison.OrdinalIgnoreCase))
        {
            return null;
        }

        return _providers.TryGetValue(providerKey, out var provider) ? provider : null;
    }
}

internal static class WeatherProviderHelpers
{
    public static WeatherCondition PickDominantCondition(IReadOnlyList<WeatherHourSlot> hours)
    {
        if (hours.Count == 0)
        {
            return WeatherCondition.Cloudy;
        }

        var daytime = hours.Where(h => h.Hour is >= 6 and <= 21).ToList();
        var pool = daytime.Count > 0 ? daytime : hours;
        return pool.MaxBy(h => (int)h.Condition)!.Condition;
    }

    public static int? MaxPrecip(IReadOnlyList<WeatherHourSlot> hours)
    {
        var values = hours.Where(h => h.PrecipitationProbability.HasValue)
            .Select(h => h.PrecipitationProbability!.Value)
            .ToList();
        return values.Count > 0 ? values.Max() : null;
    }

    public static double? MaxWind(IReadOnlyList<WeatherHourSlot> hours)
    {
        var values = hours.Where(h => h.WindSpeedKmh.HasValue)
            .Select(h => h.WindSpeedKmh!.Value)
            .ToList();
        return values.Count > 0 ? Math.Round(values.Max(), 1) : null;
    }
}
