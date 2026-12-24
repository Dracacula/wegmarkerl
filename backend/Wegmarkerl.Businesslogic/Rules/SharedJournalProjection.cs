using Wegmarkerl.Entities;
using Wegmarkerl.Entities.DTOs;
using Wegmarkerl.Entities.Enums;

namespace Wegmarkerl.Businesslogic.Rules;

internal sealed record ResolvedJournalShare(
    JournalAutoFillContext Context,
    JournalShareView View,
    SharedJournalCoverDto Cover,
    IReadOnlySet<Guid> AllowedImageIds);

internal static class SharedJournalProjection
{
    public static SharedJournalDto Build(
        Trip trip,
        ShareLink share,
        ResolvedJournalShare resolved,
        IReadOnlyDictionary<Guid, string> categoryNameById,
        DateOnly today,
        DateTimeOffset now)
    {
        var isStarted = AtlasRules.IsTripStarted(trip.StartDate, trip.EndDate, today);
        var isTripOver = AtlasRules.IsTripOver(trip.StartDate, trip.EndDate, today);
        var isActive = !isTripOver;

        var dayFacts = resolved.Context.Days;
        var shownDayIds = JournalShareDocument.ShownDayIds(dayFacts, today);
        var shownDays = dayFacts.Where(d => shownDayIds.Contains(d.DayId)).ToList();
        var tripDayById = trip.Days.ToDictionary(d => d.Id);

        var currentDayNumber = isActive && isStarted
            ? TripDayCalendar.CurrentDayNumber(
                dayFacts.Where(d => d.Kind == TripDayKind.Day).Select(d => (d.DayNumber, d.ResolvedDate)), today)
            : null;

        var dayDtos = shownDays
            .Select(d => new JournalDayDto(
                d.DayId,
                d.DayNumber,
                d.Kind,
                d.ResolvedDate,
                tripDayById[d.DayId].Title,
                IsUpcoming: false))
            .ToList();

        var (stops, countries) = StopsAndCountries(shownDays, tripDayById, categoryNameById);
        var visibleImages = VisibleImages(trip, share, resolved, now);

        return new SharedJournalDto(
            trip.Id,
            trip.Title,
            trip.StartDate,
            trip.EndDate,
            isActive,
            currentDayNumber,
            dayDtos,
            countries,
            stops,
            visibleImages,
            JournalDocumentValidator.CurrentSchemaVersion,
            JournalDocumentJson.Serialize(resolved.View.Document),
            resolved.Cover,
            today,
            resolved.View.BeginsOn,
            resolved.View.Markers);
    }

    private static (List<JournalStopDto> Stops, List<JournalCountryDto> Countries) StopsAndCountries(
        List<JournalAutoFillDayFact> shownDays,
        Dictionary<Guid, TripDay> tripDayById,
        IReadOnlyDictionary<Guid, string> categoryNameById)
    {
        var stops = new List<JournalStopDto>();
        var seenCountries = new HashSet<string>(StringComparer.Ordinal);
        var countries = new List<JournalCountryDto>();

        foreach (var dayFact in shownDays)
        {
            var orderedStops = tripDayById[dayFact.DayId].Stops
                .OrderBy(s => s.SortOrder)
                .ThenBy(s => s.Id);

            foreach (var stop in orderedStops)
            {
                var normalizedCode = CountryCode.Normalize(stop.CountryCode);

                string? categoryName = stop.CategoryId.HasValue && categoryNameById.TryGetValue(stop.CategoryId.Value, out var name)
                    ? name
                    : null;

                stops.Add(new JournalStopDto(
                    stop.Id,
                    dayFact.DayId,
                    dayFact.DayNumber,
                    stop.Title,
                    categoryName,
                    normalizedCode,
                    stop.Latitude,
                    stop.Longitude,
                    stop.StartTime,
                    stop.EndTime));

                if (normalizedCode is not null && seenCountries.Add(normalizedCode))
                {
                    countries.Add(new JournalCountryDto(
                        normalizedCode,
                        AtlasCountryState.Scratched,
                        IsFirstVisit: false));
                }
            }
        }

        return (stops, countries);
    }

    private static List<JournalImageDto> VisibleImages(
        Trip trip,
        ShareLink share,
        ResolvedJournalShare resolved,
        DateTimeOffset now)
    {
        var dayFacts = resolved.Context.Days;
        var rawDayByImageId = dayFacts
            .SelectMany(d => d.PhotoAttachmentIds.Select(id => (Id: id, DayId: d.DayId)))
            .ToDictionary(x => x.Id, x => x.DayId);

        return trip.Attachments
            .Where(a => a.Kind == AttachmentKind.Image)
            .OrderByDescending(a => a.CreatedAt)
            .ThenByDescending(a => a.Id)
            .Where(a => resolved.View.AllowedImageIds.Contains(a.Id)
                && ShareScopeRules.CanAccessAttachment(trip, share, a, now, resolved.View.AllowedImageIds))
            .Select(a => new JournalImageDto(
                a.Id,
                a.Label,
                a.OwnerType,
                a.OwnerId,
                rawDayByImageId.TryGetValue(a.Id, out var rawDayId)
                    ? JournalShareDocument.EffectiveDayId(dayFacts, rawDayId)
                    : null,
                a.CreatedAt))
            .ToList();
    }
}
