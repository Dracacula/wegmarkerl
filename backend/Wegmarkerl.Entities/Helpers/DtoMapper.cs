using Wegmarkerl.Entities.DTOs;
using Wegmarkerl.Entities.Enums;

namespace Wegmarkerl.Entities.Helpers;

public static class DtoMapper
{
    public static AttachmentDto ToDto(Attachment a) => ToDto(a, redactBookingCode: false);

    public static AttachmentDto ToDto(Attachment a, bool redactBookingCode) => new(
        a.Id,
        a.OwnerType,
        a.OwnerId,
        a.Kind,
        a.Label,
        a.FileName,
        a.ContentType,
        a.SizeBytes,
        a.ExternalUrl,
        redactBookingCode ? null : a.BookingCode,
        a.CreatedAt);

    public static CategoryDto ToDto(Category c) => new(
        c.Id,
        c.TripId,
        c.TranslationKey,
        c.Name,
        c.Icon,
        c.ColorHex,
        c.SortOrder);

    public static TravelLegDto ToDto(TravelLeg l, string? overrideBookingRef = null, bool useOverrideBookingRef = false) => new(
        l.Id,
        l.TripDayId,
        l.FromStopId,
        l.ToStopId,
        l.Mode,
        l.IsManualOverride,
        l.DurationMinutes,
        l.DistanceMeters,
        l.RouteGeoJson,
        l.Carrier,
        l.LineOrFlightNumber,
        l.DepartureTime,
        l.ArrivalTime,
        useOverrideBookingRef ? overrideBookingRef : l.BookingRef,
        l.Notes,
        l.RoutingStatus);

    public static TripStopDto ToDto(
        TripStop s,
        IEnumerable<Attachment> stopAttachments,
        string? overrideNotes = null,
        bool useOverrideNotes = false,
        string? overrideBookingRef = null,
        bool useOverrideBookingRef = false,
        bool redactAttachmentBookingCodes = false,
        bool? overrideIsPrivateNotes = null) => new(
        s.Id,
        s.TripDayId,
        s.CategoryId,
        s.SortOrder,
        s.Title,
        s.StartTime,
        s.EndTime,
        s.Latitude,
        s.Longitude,
        s.Address,
        s.WebsiteUrl,
        useOverrideBookingRef ? overrideBookingRef : s.BookingRef,
        s.MetadataJson,
        useOverrideNotes ? overrideNotes : s.Notes,
        overrideIsPrivateNotes ?? s.IsPrivateNotes,
        s.RowVersion,
        stopAttachments.Select(a => ToDto(a, redactAttachmentBookingCodes)).ToList(),
        s.IsTimeFixed);

    public static TripDayDto ToDto(TripDay day, IReadOnlyList<Attachment> tripAttachments)
    {
        var attachmentsByStop = tripAttachments
            .Where(a => a.OwnerType == AttachmentOwnerType.Stop)
            .GroupBy(a => a.OwnerId)
            .ToDictionary(g => g.Key, g => (IEnumerable<Attachment>)g);

        var stops = day.Stops
            .OrderBy(s => s.SortOrder)
            .Select(s => ToDto(s, attachmentsByStop.TryGetValue(s.Id, out var list) ? list : []))
            .ToList();

        var stopIndex = stops.Select((s, i) => (s.Id, i)).ToDictionary(x => x.Id, x => x.i);
        var legs = day.Legs
            .OrderBy(l => stopIndex.TryGetValue(l.FromStopId, out var idx) ? idx : int.MaxValue)
            .Select(l => ToDto(l))
            .ToList();

        return new TripDayDto(
            day.Id,
            day.Kind,
            day.Date,
            day.Title,
            day.SortOrder,
            day.Notes,
            stops,
            legs);
    }

    public static MemberDto ToDto(TripMember m) => new(
        m.UserId,
        m.User?.Email ?? string.Empty,
        m.User?.DisplayName ?? string.Empty,
        m.Role);

    public static ShareLinkDto ToDto(ShareLink s, string? baseOrigin = null, string? createdByDisplayName = null) => new(
        s.Id,
        s.TripId,
        s.Token,
        s.Label,
        s.ScopeType,
        s.ScopedDayIds.ToList(),
        s.ScopedStopIds.ToList(),
        s.IncludePrivateNotes,
        s.IncludeTickets,
        s.ExpiresAt,
        s.RevokedAt,
        s.CreatedAt,
        string.IsNullOrWhiteSpace(baseOrigin) ? $"/s/{s.Token}" : $"{baseOrigin.TrimEnd('/')}/s/{s.Token}",
        s.IncludeJournal,
        s.JournalChapterId,
        s.CreatedByUserId,
        createdByDisplayName);

    public static AdminSettingsDto ToAdminDto(RuntimeSettings s) => new(
        s.AllowLocalRegistration,
        s.AllowOidcAutoProvision,
        s.OidcEnabled,
        s.OidcDisplayName,
        s.OidcIssuerUrl,
        s.OidcClientId,
        !string.IsNullOrEmpty(s.OidcClientSecret),
        s.OidcScopes,
        s.OidcAdminGroupClaim,
        s.OidcAdminGroupValue,
        s.OsmTileUrl,
        s.OsmTileAttribution,
        s.RoutingProvider,
        s.RoutingBaseUrl,
        !string.IsNullOrEmpty(s.RoutingApiKey),
        s.GeocodingProvider,
        s.GeocodingBaseUrl,
        s.MaxUploadMb,
        s.DefaultUnits,
        s.WeatherProvider,
        s.WeatherBaseUrl,
        !string.IsNullOrEmpty(s.WeatherApiKey),
        s.DefaultTemperatureUnit,
        s.OidcRequireVerifiedEmail,
        s.MapProvider,
        s.GoogleMapType,
        !string.IsNullOrEmpty(s.GoogleApiKey),
        s.TileMaxZoom,
        null,
        s.TransitRoutingProvider,
        s.TransitRoutingBaseUrl);

    public static PublicConfigDto ToPublicDto(RuntimeSettings s) => new(
        s.OsmTileUrl,
        s.OsmTileAttribution,
        s.DefaultUnits,
        s.MaxUploadMb,
        !string.Equals(s.WeatherProvider, "disabled", StringComparison.OrdinalIgnoreCase),
        s.DefaultTemperatureUnit,
        s.MapProvider,
        s.GoogleMapType,
        s.TileMaxZoom,
        s.GeocodingProvider,
        s.RoutingProvider,
        HasLocalTileFonts: false,
        TransitRoutingEnabled:
            string.Equals(s.RoutingProvider, "google", StringComparison.OrdinalIgnoreCase) ||
            string.Equals(s.TransitRoutingProvider, "motis", StringComparison.OrdinalIgnoreCase));
}
