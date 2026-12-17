using Wegmarkerl.Entities;
using Wegmarkerl.Entities.Enums;

namespace Wegmarkerl.Businesslogic.Rules;

/// <param name="Date">The day's explicit date; the resolved date is derived from the trip bounds.</param>
public sealed record JournalFactDay(Guid Id, TripDayKind Kind, DateOnly? Date, int SortOrder);

public sealed record JournalFactStop(Guid Id, Guid DayId, string Title, string? CountryCode, int SortOrder);

public sealed record JournalFactLeg(JournalLegSource Source, Guid DayId);

/// <summary>A day's stored weather snapshot; it only counts for the day while it is dated like the day.</summary>
public sealed record JournalFactWeather(
    Guid DayId,
    DateOnly Date,
    WeatherCondition Condition,
    double TempMinC,
    double TempMaxC,
    string? LocationLabel);

/// <summary>The raw trip data every journal path (member read, Atlas, share link) feeds into the fact builder.</summary>
public sealed record JournalTripFacts(
    Guid TripId,
    DateOnly? StartDate,
    DateOnly? EndDate,
    DateOnly Today,
    IReadOnlyList<JournalFactDay> Days,
    IReadOnlyList<JournalFactStop> Stops,
    IReadOnlyList<JournalFactLeg> Legs,
    IReadOnlyList<JournalAttachmentRef> Images,
    IReadOnlyList<JournalAttachmentRef> Tickets,
    IReadOnlyList<JournalFactWeather>? Weather = null);

public sealed record JournalFactsResult(JournalAutoFillContext Context, IReadOnlyList<string> UnlockedCountryCodes);

/// <summary>
/// The one place that turns trip data into the auto-fill context and its day facts, so the member read, the Atlas
/// journal and the share link can never disagree about a day's date, number, photos or ticket.
/// </summary>
public static class JournalDayFactBuilder
{
    private const double MinElementTempC = -80;
    private const double MaxElementTempC = 70;

    /// <param name="unlockedCountryCodes">Overrides the stamp-rule result for callers that already evaluated country state.</param>
    public static JournalFactsResult Build(
        JournalTripFacts facts,
        string? legacyNoteText = null,
        IReadOnlyList<string>? unlockedCountryCodes = null)
    {
        var days = facts.Days.OrderBy(d => d.SortOrder).ThenBy(d => d.Id).ToList();
        var dayIds = days.Select(d => d.Id).ToHashSet();
        var daySortOrderById = days.ToDictionary(d => d.Id, d => d.SortOrder);

        var stops = facts.Stops
            .Where(s => dayIds.Contains(s.DayId))
            .OrderBy(s => daySortOrderById[s.DayId])
            .ThenBy(s => s.DayId)
            .ThenBy(s => s.SortOrder)
            .ThenBy(s => s.Id)
            .ToList();
        var legs = facts.Legs.Where(l => dayIds.Contains(l.DayId)).ToList();

        var stopDayById = stops.ToDictionary(s => s.Id, s => s.DayId);
        var legDayById = legs.ToDictionary(l => l.Source.Id, l => l.DayId);
        var dayIdsWithStops = stops.Select(s => s.DayId).ToHashSet();
        var photoIdsByDay = JournalDayAttachmentRules.PhotoIdsByDay(facts.Images, dayIds, stopDayById, legDayById);
        var ticketByDay = JournalDayAttachmentRules.TicketsByDay(
            facts.Tickets,
            dayIds,
            stopDayById,
            legDayById,
            legs.ToDictionary(l => l.Source.Id, l => l.Source),
            stops.ToDictionary(s => s.Id, s => s.Title));

        var weatherByDay = (facts.Weather ?? [])
            .GroupBy(w => w.DayId)
            .ToDictionary(g => g.Key, g => g.First());

        var dayFacts = new List<JournalAutoFillDayFact>(days.Count);
        var resolvedDateByDayId = new Dictionary<Guid, DateOnly?>(days.Count);
        var ordinal = 0;
        foreach (var day in days)
        {
            int? dayNumber = null;
            if (day.Kind == TripDayKind.Day)
            {
                ordinal++;
                dayNumber = ordinal;
            }

            var resolvedDate = AtlasRules.ResolveDayDate(facts.StartDate, facts.EndDate, day.Kind, day.Date, dayNumber);
            resolvedDateByDayId[day.Id] = resolvedDate;
            dayFacts.Add(new JournalAutoFillDayFact(
                day.Id,
                day.Kind,
                resolvedDate,
                dayNumber,
                day.SortOrder,
                dayIdsWithStops.Contains(day.Id),
                photoIdsByDay.GetValueOrDefault(day.Id) ?? [],
                ticketByDay.GetValueOrDefault(day.Id),
                WeatherFactOf(weatherByDay.GetValueOrDefault(day.Id), resolvedDate)));
        }

        var unlocked = unlockedCountryCodes ?? JournalStampRules.UnlockedCountryCodesInOrder(
            facts.StartDate,
            facts.EndDate,
            stops.Select(s => new JournalStopFact(s.CountryCode, resolvedDateByDayId[s.DayId])),
            facts.Today);

        var context = new JournalAutoFillContext(
            facts.TripId,
            facts.StartDate,
            facts.EndDate,
            facts.Today,
            dayFacts,
            unlocked,
            legacyNoteText);
        return new JournalFactsResult(context, unlocked);
    }

    private static JournalAutoFillWeatherFact? WeatherFactOf(JournalFactWeather? weather, DateOnly? resolvedDate)
    {
        if (weather is null || weather.Date != resolvedDate
            || !double.IsFinite(weather.TempMinC) || !double.IsFinite(weather.TempMaxC))
        {
            return null;
        }

        return new JournalAutoFillWeatherFact(
            ElementCondition(weather.Condition),
            ClampTemperature(weather.TempMinC),
            ClampTemperature(weather.TempMaxC),
            weather.LocationLabel,
            weather.Date.ToString("yyyy-MM-dd"));
    }

    private static double ClampTemperature(double celsius) => Math.Clamp(celsius, MinElementTempC, MaxElementTempC);

    private static string ElementCondition(WeatherCondition condition) => condition switch
    {
        WeatherCondition.Clear => "sunny",
        WeatherCondition.PartlyCloudy => "partly-cloudy",
        WeatherCondition.Cloudy or WeatherCondition.Fog => "cloudy",
        WeatherCondition.Drizzle or WeatherCondition.Rain or WeatherCondition.HeavyRain => "rain",
        WeatherCondition.Snow => "snow",
        WeatherCondition.Thunderstorm => "storm",
        _ => "cloudy"
    };

    /// <summary>Maps a trip loaded with its days, stops, legs, attachments and stored day weather.</summary>
    public static JournalTripFacts FromTrip(Trip trip, DateOnly today)
    {
        static JournalAttachmentRef AsRef(Attachment a) => new(a.Id, a.OwnerType, a.OwnerId, a.CreatedAt);

        return new JournalTripFacts(
            trip.Id,
            trip.StartDate,
            trip.EndDate,
            today,
            trip.Days.Select(d => new JournalFactDay(d.Id, d.Kind, d.Date, d.SortOrder)).ToList(),
            trip.Days
                .SelectMany(d => d.Stops)
                .Select(s => new JournalFactStop(s.Id, s.TripDayId, s.Title, s.CountryCode, s.SortOrder))
                .ToList(),
            trip.Days
                .SelectMany(d => d.Legs.Select(l => new JournalFactLeg(
                    new JournalLegSource(
                        l.Id, l.Mode, l.Carrier, l.LineOrFlightNumber, l.DepartureTime, l.FromStopId, l.ToStopId),
                    d.Id)))
                .ToList(),
            trip.Attachments.Where(a => a.Kind == AttachmentKind.Image).Select(AsRef).ToList(),
            trip.Attachments
                .Where(a => a.Kind is AttachmentKind.TicketPdf or AttachmentKind.TicketImage)
                .Select(AsRef)
                .ToList(),
            trip.Days
                .Where(d => d.Weather is not null)
                .Select(d => new JournalFactWeather(
                    d.Id, d.Weather!.Date, d.Weather.Condition, d.Weather.TempMinC, d.Weather.TempMaxC, d.Weather.LocationLabel))
                .ToList());
    }
}
