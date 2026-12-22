using Microsoft.EntityFrameworkCore;
using Wegmarkerl.Businesslogic.Rules;
using Wegmarkerl.DataAccess.Interfaces;
using Wegmarkerl.Entities.Enums;

namespace Wegmarkerl.Businesslogic.Services;

internal sealed record JournalDayRow(
    Guid Id,
    Guid TripId,
    TripDayKind Kind,
    DateOnly? Date,
    string Title,
    int SortOrder);

internal sealed record JournalStopRow(
    Guid TripId,
    int DaySortOrder,
    Guid DayId,
    int StopSortOrder,
    Guid StopId,
    string StopTitle,
    string? CategoryName,
    string? CountryCode,
    double? Latitude,
    double? Longitude,
    TimeOnly? StartTime,
    TimeOnly? EndTime);

internal sealed record JournalImageRow(
    Guid TripId,
    Guid Id,
    string Label,
    AttachmentOwnerType OwnerType,
    Guid OwnerId,
    DateTimeOffset CreatedAt);

internal sealed record JournalTripRows(
    IReadOnlyList<JournalDayRow> Days,
    IReadOnlyList<JournalStopRow> Stops,
    IReadOnlyList<JournalFactLeg> Legs,
    IReadOnlyList<JournalImageRow> Images,
    IReadOnlyList<JournalAttachmentRef> Tickets,
    IReadOnlyList<JournalFactWeather> Weather)
{
    public JournalTripFacts ToFacts(Guid tripId, DateOnly? startDate, DateOnly? endDate, DateOnly today) =>
        new(
            tripId,
            startDate,
            endDate,
            today,
            Days.Select(d => new JournalFactDay(d.Id, d.Kind, d.Date, d.SortOrder)).ToList(),
            Stops.Select(s => new JournalFactStop(s.StopId, s.DayId, s.StopTitle, s.CountryCode, s.StopSortOrder)).ToList(),
            Legs,
            Images.Select(i => new JournalAttachmentRef(i.Id, i.OwnerType, i.OwnerId, i.CreatedAt)).ToList(),
            Tickets,
            Weather);
}

internal static class JournalTripFactsLoader
{
    public static async Task<IReadOnlyDictionary<Guid, JournalTripRows>> LoadAsync(
        IWegmarkerlDbContext db,
        IReadOnlyList<Guid> tripIds,
        CancellationToken cancellationToken)
    {
        var days = await db.TripDays
            .AsNoTracking()
            .Where(d => tripIds.Contains(d.TripId))
            .OrderBy(d => d.SortOrder)
            .ThenBy(d => d.Id)
            .Select(d => new JournalDayRow(d.Id, d.TripId, d.Kind, d.Date, d.Title, d.SortOrder))
            .ToListAsync(cancellationToken);

        var stops = await (
            from d in db.TripDays.AsNoTracking()
            where tripIds.Contains(d.TripId)
            join s in db.TripStops.AsNoTracking() on d.Id equals s.TripDayId
            join c in db.Categories.AsNoTracking() on s.CategoryId equals c.Id into catGroup
            from cat in catGroup.DefaultIfEmpty()
            select new JournalStopRow(
                d.TripId,
                d.SortOrder,
                d.Id,
                s.SortOrder,
                s.Id,
                s.Title,
                cat != null ? cat.Name : null,
                s.CountryCode,
                s.Latitude,
                s.Longitude,
                s.StartTime,
                s.EndTime)
        ).ToListAsync(cancellationToken);

        var legs = await (
            from d in db.TripDays.AsNoTracking()
            where tripIds.Contains(d.TripId)
            join l in db.TravelLegs.AsNoTracking() on d.Id equals l.TripDayId
            select new
            {
                d.TripId,
                l.TripDayId,
                Source = new JournalLegSource(
                    l.Id, l.Mode, l.Carrier, l.LineOrFlightNumber, l.DepartureTime, l.FromStopId, l.ToStopId)
            }
        ).ToListAsync(cancellationToken);

        var images = await db.Attachments
            .AsNoTracking()
            .Where(a => tripIds.Contains(a.TripId) && a.Kind == AttachmentKind.Image)
            .Select(a => new JournalImageRow(a.TripId, a.Id, a.Label, a.OwnerType, a.OwnerId, a.CreatedAt))
            .ToListAsync(cancellationToken);

        var tickets = await db.Attachments
            .AsNoTracking()
            .Where(a => tripIds.Contains(a.TripId)
                && (a.Kind == AttachmentKind.TicketPdf || a.Kind == AttachmentKind.TicketImage))
            .Select(a => new { a.TripId, Ref = new JournalAttachmentRef(a.Id, a.OwnerType, a.OwnerId, a.CreatedAt) })
            .ToListAsync(cancellationToken);

        var weather = await (
            from d in db.TripDays.AsNoTracking()
            where tripIds.Contains(d.TripId)
            join w in db.TripDayWeather.AsNoTracking() on d.Id equals w.TripDayId
            select new
            {
                d.TripId,
                Fact = new JournalFactWeather(w.TripDayId, w.Date, w.Condition, w.TempMinC, w.TempMaxC, w.LocationLabel)
            }
        ).ToListAsync(cancellationToken);

        var daysByTrip = days.ToLookup(d => d.TripId);
        var stopsByTrip = stops.ToLookup(s => s.TripId);
        var legsByTrip = legs.ToLookup(l => l.TripId, l => new JournalFactLeg(l.Source, l.TripDayId));
        var imagesByTrip = images.ToLookup(i => i.TripId);
        var ticketsByTrip = tickets.ToLookup(t => t.TripId, t => t.Ref);
        var weatherByTrip = weather.ToLookup(w => w.TripId, w => w.Fact);

        return tripIds.ToDictionary(
            id => id,
            id => new JournalTripRows(
                daysByTrip[id].ToList(),
                stopsByTrip[id].ToList(),
                legsByTrip[id].ToList(),
                imagesByTrip[id].ToList(),
                ticketsByTrip[id].ToList(),
                weatherByTrip[id].ToList()));
    }
}
