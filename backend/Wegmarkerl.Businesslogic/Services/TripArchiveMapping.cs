using Wegmarkerl.Entities;

namespace Wegmarkerl.Businesslogic.Services;

internal static class TripArchiveMapping
{
    public static ExportTripData ToExport(
        Trip trip,
        IReadOnlyList<ExportAttachmentData> attachments,
        bool includeMembers,
        ExportTripJournalChapterData? singleTripChapter,
        IReadOnlyList<ExportJournalChapterData>? allChapters)
    {
        IReadOnlyList<ExportMemberData>? members = includeMembers
            ? trip.Members
                .OrderByDescending(m => m.Role)
                .ThenBy(m => m.AddedAt)
                .Select(m => new ExportMemberData(m.UserId, m.Role, m.AddedAt, m.UseSharedJournal))
                .ToList()
            : null;

        return new ExportTripData(
            trip.Id,
            trip.Title,
            trip.Description,
            trip.StartDate,
            trip.EndDate,
            trip.GeneralNotes,
            trip.Categories.Select(c => new ExportCategoryData(c.Id, c.Name, c.Icon, c.ColorHex, c.SortOrder)).ToList(),
            trip.Days.OrderBy(d => d.SortOrder).Select(ToExport).ToList(),
            attachments,
            trip.CoverAttachmentId,
            members,
            trip.SharedJournalEnabled,
            singleTripChapter,
            allChapters);
    }

    private static ExportDayData ToExport(TripDay d) => new(
        d.Id,
        d.Kind,
        d.Date,
        d.Title,
        d.SortOrder,
        d.Notes,
        d.Stops.OrderBy(s => s.SortOrder).Select(ToExport).ToList(),
        d.Legs.Select(ToExport).ToList(),
        d.Weather is null ? null : ToExport(d.Weather));

    private static ExportStopData ToExport(TripStop s) => new(
        s.Id, s.CategoryId, s.SortOrder, s.Title, s.StartTime, s.EndTime,
        s.Latitude, s.Longitude, s.Address, s.WebsiteUrl, s.BookingRef,
        s.MetadataJson, s.Notes, s.IsPrivateNotes, s.IsTimeFixed);

    private static ExportLegData ToExport(TravelLeg l) => new(
        l.Id, l.FromStopId, l.ToStopId, l.Mode, l.IsManualOverride,
        l.DurationMinutes, l.DistanceMeters, l.RouteGeoJson, l.Carrier,
        l.LineOrFlightNumber, l.DepartureTime, l.ArrivalTime, l.BookingRef, l.Notes);

    private static ExportDayWeatherData ToExport(TripDayWeather w) => new(
        w.Date, w.Condition, w.TempMinC, w.TempMaxC,
        w.PrecipitationProbability, w.WindSpeedKmh, w.LocationLabel,
        w.CapturedAt);
}
