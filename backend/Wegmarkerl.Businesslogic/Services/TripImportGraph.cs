using Wegmarkerl.Businesslogic.Helpers;
using Wegmarkerl.Businesslogic.Rules;
using Wegmarkerl.Entities;
using Wegmarkerl.Entities.Enums;

namespace Wegmarkerl.Businesslogic.Services;

/// The new trip built from an archive, plus the old-to-new id maps its parts are linked with.
internal sealed class TripImportGraph
{
    private readonly Guid _userId;
    private readonly DateTimeOffset _now;
    private readonly Dictionary<Guid, Guid> _categoryMap = new();
    private readonly Dictionary<Guid, Guid> _dayMap = new();
    private readonly Dictionary<Guid, Guid> _stopMap = new();
    private readonly Dictionary<Guid, Guid> _legMap = new();
    private readonly Dictionary<Guid, Guid> _attachmentMap = new();
    private int _totalStopCount;

    private TripImportGraph(Trip trip, Guid userId, DateTimeOffset now)
    {
        Trip = trip;
        _userId = userId;
        _now = now;
    }

    public Trip Trip { get; }

    public static TripImportGraph Create(ExportTripData src, Guid userId)
    {
        var title = TripImportFields.Required(src.Title, "Trip title", 200);
        var description = TripImportFields.Optional(src.Description, "Trip description", 2000);
        if (src.StartDate.HasValue && src.EndDate.HasValue && src.EndDate.Value < src.StartDate.Value)
        {
            throw new ValidationException("Invalid trip archive: end date cannot be earlier than start date.");
        }

        EnsureCount(src.CustomCategories?.Count, TripArchiveFormat.MaxImportedCategories, "custom categories");
        EnsureCount(src.Days?.Count, TripArchiveFormat.MaxImportedDays, "days");
        EnsureCount(src.Attachments?.Count, TripArchiveFormat.MaxImportedAttachments, "attachments");

        var now = DateTimeOffset.UtcNow;
        var trip = new Trip
        {
            Id = Guid.NewGuid(),
            Title = title,
            Description = description,
            StartDate = src.StartDate,
            EndDate = src.EndDate,
            GeneralNotes = src.GeneralNotes,
            CreatedByUserId = userId,
            RowVersion = 1,
            CreatedAt = now,
            UpdatedAt = now
        };

        trip.Members.Add(new TripMember
        {
            TripId = trip.Id,
            UserId = userId,
            Role = TripRole.Owner,
            AddedAt = now
        });

        return new TripImportGraph(trip, userId, now);
    }

    public void AddCategories(IReadOnlyList<ExportCategoryData> categories)
    {
        foreach (var cat in categories)
        {
            var name = TripImportFields.Required(cat.Name, "Category name", 100);
            var icon = string.IsNullOrWhiteSpace(cat.Icon)
                ? "map-pin"
                : TripImportFields.Required(cat.Icon, "Category icon", 64);
            var color = string.IsNullOrWhiteSpace(cat.ColorHex)
                ? "#1B5E4B"
                : TripImportFields.Required(cat.ColorHex, "Category color", 16);

            var id = Guid.NewGuid();
            _categoryMap[cat.Id] = id;
            Trip.Categories.Add(new Category
            {
                Id = id,
                TripId = Trip.Id,
                Name = name,
                Icon = icon,
                ColorHex = color,
                SortOrder = cat.SortOrder
            });
        }
    }

    public void AddDays(IReadOnlyList<ExportDayData> days, IReadOnlySet<Guid> globalCategoryIds, CountryLookup countryLookup)
    {
        foreach (var source in days.OrderBy(x => x.SortOrder))
        {
            if (!Enum.IsDefined(source.Kind))
            {
                throw new ValidationException("Invalid trip archive: invalid day kind.");
            }

            var title = TripImportFields.Required(source.Title, "Day title", 200);
            var day = new TripDay
            {
                Id = Guid.NewGuid(),
                TripId = Trip.Id,
                Kind = source.Kind,
                Date = source.Date,
                Title = title,
                SortOrder = source.SortOrder,
                Notes = source.Notes
            };
            _dayMap[source.Id] = day.Id;

            var dayStopMap = AddStops(day, source.Stops ?? [], globalCategoryIds, countryLookup);
            AddLegs(day, source.Legs ?? [], dayStopMap);
            day.Weather = ImportDayWeather(source.Weather, day.Id);
            Trip.Days.Add(day);
        }
    }

    public Guid? MapOwnerId(AttachmentOwnerType ownerType, Guid ownerId) => ownerType switch
    {
        AttachmentOwnerType.Trip => Trip.Id,
        AttachmentOwnerType.Day => _dayMap.TryGetValue(ownerId, out var did) ? did : null,
        AttachmentOwnerType.Stop => _stopMap.TryGetValue(ownerId, out var sid) ? sid : null,
        AttachmentOwnerType.Leg => _legMap.TryGetValue(ownerId, out var lid) ? lid : null,
        _ => null
    };

    public void AddAttachment(Guid sourceId, Attachment attachment)
    {
        attachment.TripId = Trip.Id;
        attachment.CreatedAt = _now;
        _attachmentMap[sourceId] = attachment.Id;
        Trip.Attachments.Add(attachment);
    }

    public void ApplyCover(Guid? sourceCoverId)
    {
        if (sourceCoverId.HasValue && _attachmentMap.TryGetValue(sourceCoverId.Value, out var mappedCoverId))
        {
            Trip.CoverAttachmentId = mappedCoverId;
        }
    }

    public void AddJournalChapter(ExportTripJournalChapterData? chapter, Action<string, JournalImportDrop> onDropped)
    {
        Trip.SharedJournalEnabled = false;
        if (chapter is null || string.IsNullOrWhiteSpace(chapter.DocumentJson))
        {
            return;
        }

        var importedImageIds = Trip.Attachments
            .Where(a => a.Kind == AttachmentKind.Image)
            .Select(a => a.Id)
            .ToHashSet();

        var remappedDocumentJson = JournalDocumentImport.Remap(
            chapter.DocumentJson,
            _dayMap,
            _attachmentMap,
            importedImageIds,
            onDropped);

        Trip.JournalChapters.Add(JournalChapterFactory.Create(
            Trip.Id,
            _userId,
            remappedDocumentJson,
            JournalDocumentValidator.CurrentSchemaVersion,
            _userId,
            _now));
    }

    private static void EnsureCount(int? count, int maximum, string what)
    {
        if (count > maximum)
        {
            throw new ValidationException($"Trip archive contains too many {what} (maximum {maximum}).");
        }
    }

    private Dictionary<Guid, Guid> AddStops(
        TripDay day,
        IReadOnlyList<ExportStopData> stops,
        IReadOnlySet<Guid> globalCategoryIds,
        CountryLookup countryLookup)
    {
        _totalStopCount += stops.Count;
        EnsureCount(_totalStopCount, TripArchiveFormat.MaxImportedStops, "stops");

        var dayStopMap = new Dictionary<Guid, Guid>();
        foreach (var source in stops.OrderBy(x => x.SortOrder))
        {
            var stop = ImportStop(source, day.Id, countryLookup);
            _stopMap[source.Id] = stop.Id;
            dayStopMap[source.Id] = stop.Id;
            stop.CategoryId = MapCategoryId(source.CategoryId, globalCategoryIds);
            day.Stops.Add(stop);
        }

        return dayStopMap;
    }

    private Guid? MapCategoryId(Guid? sourceId, IReadOnlySet<Guid> globalCategoryIds)
    {
        if (sourceId is not { } id)
        {
            return null;
        }

        if (_categoryMap.TryGetValue(id, out var customId))
        {
            return customId;
        }

        return globalCategoryIds.Contains(id) ? id : null;
    }

    private static TripStop ImportStop(ExportStopData s, Guid dayId, CountryLookup countryLookup)
    {
        var title = TripImportFields.Required(s.Title, "Stop title", 200);
        var address = TripImportFields.Optional(s.Address, "Stop address", 500);
        var bookingRef = TripImportFields.Optional(s.BookingRef, "Stop booking reference", 120);
        var website = TripImportFields.HttpUrl(s.WebsiteUrl);
        if (website is not null && website.Length > 1000)
        {
            throw new ValidationException("Stop website URL must be at most 1000 characters.");
        }

        if (s.Latitude.HasValue && (!double.IsFinite(s.Latitude.Value) || s.Latitude.Value is < -90 or > 90))
        {
            throw new ValidationException("Invalid trip archive: stop latitude must be between -90 and 90.");
        }
        if (s.Longitude.HasValue && (!double.IsFinite(s.Longitude.Value) || s.Longitude.Value is < -180 or > 180))
        {
            throw new ValidationException("Invalid trip archive: stop longitude must be between -180 and 180.");
        }

        return new TripStop
        {
            Id = Guid.NewGuid(),
            TripDayId = dayId,
            SortOrder = s.SortOrder,
            Title = title,
            StartTime = s.StartTime,
            EndTime = s.EndTime,
            IsTimeFixed = s.IsTimeFixed && s.StartTime.HasValue,
            Latitude = s.Latitude,
            Longitude = s.Longitude,
            CountryCode = s.Latitude.HasValue && s.Longitude.HasValue
                ? countryLookup.Lookup(s.Latitude.Value, s.Longitude.Value)
                : null,
            Address = address,
            WebsiteUrl = website,
            BookingRef = bookingRef,
            MetadataJson = s.MetadataJson,
            Notes = s.Notes,
            IsPrivateNotes = s.IsPrivateNotes,
            RowVersion = 1
        };
    }

    private void AddLegs(TripDay day, IReadOnlyList<ExportLegData> legs, Dictionary<Guid, Guid> dayStopMap)
    {
        foreach (var l in legs)
        {
            if (!Enum.IsDefined(l.Mode))
            {
                throw new ValidationException("Invalid trip archive: invalid travel mode.");
            }

            if (!dayStopMap.TryGetValue(l.FromStopId, out var fromId) ||
                !dayStopMap.TryGetValue(l.ToStopId, out var toId) ||
                fromId == toId)
            {
                throw new ValidationException("Invalid trip archive: travel leg references stops outside its day.");
            }

            var carrier = TripImportFields.Optional(l.Carrier, "Leg carrier", 120);
            var lineNumber = TripImportFields.Optional(l.LineOrFlightNumber, "Leg line or flight number", 64);
            var bookingRef = TripImportFields.Optional(l.BookingRef, "Leg booking reference", 120);

            var id = Guid.NewGuid();
            _legMap[l.Id] = id;

            day.Legs.Add(new TravelLeg
            {
                Id = id,
                TripDayId = day.Id,
                FromStopId = fromId,
                ToStopId = toId,
                Mode = l.Mode,
                IsManualOverride = l.IsManualOverride,
                DurationMinutes = l.DurationMinutes,
                DistanceMeters = l.DistanceMeters,
                RouteGeoJson = l.RouteGeoJson,
                RoutingStatus = ImportedRoutingStatus(l),
                RouteVersion = 1,
                Carrier = carrier,
                LineOrFlightNumber = lineNumber,
                DepartureTime = l.DepartureTime,
                ArrivalTime = l.ArrivalTime,
                BookingRef = bookingRef,
                Notes = l.Notes
            });
        }
    }

    private static RouteCalculationStatus ImportedRoutingStatus(ExportLegData leg)
    {
        if (leg.IsManualOverride)
        {
            return RouteCalculationStatus.Manual;
        }

        if (!string.IsNullOrWhiteSpace(leg.RouteGeoJson))
        {
            return RouteCalculationStatus.Calculated;
        }

        return leg.DistanceMeters.HasValue || leg.DurationMinutes.HasValue
            ? RouteCalculationStatus.Fallback
            : RouteCalculationStatus.None;
    }

    private static TripDayWeather? ImportDayWeather(ExportDayWeatherData? source, Guid dayId)
    {
        if (source is null)
        {
            return null;
        }

        if (!Enum.IsDefined(source.Condition))
        {
            throw new ValidationException("Invalid trip archive: invalid day weather condition.");
        }

        if (!double.IsFinite(source.TempMinC) || !double.IsFinite(source.TempMaxC)
            || source.TempMinC is < JournalFieldLimits.MinTempC or > JournalFieldLimits.MaxTempC
            || source.TempMaxC is < JournalFieldLimits.MinTempC or > JournalFieldLimits.MaxTempC)
        {
            throw new ValidationException(
                $"Invalid trip archive: day weather temperatures must be between {JournalFieldLimits.MinTempC} and {JournalFieldLimits.MaxTempC}.");
        }

        if (source.PrecipitationProbability is < 0 or > 100)
        {
            throw new ValidationException("Invalid trip archive: day weather precipitation must be between 0 and 100.");
        }

        if (source.WindSpeedKmh is { } wind && (!double.IsFinite(wind) || wind is < 0 or > 500))
        {
            throw new ValidationException("Invalid trip archive: day weather wind speed is out of range.");
        }

        return new TripDayWeather
        {
            TripDayId = dayId,
            Date = source.Date,
            Condition = source.Condition,
            TempMinC = source.TempMinC,
            TempMaxC = source.TempMaxC,
            PrecipitationProbability = source.PrecipitationProbability,
            WindSpeedKmh = source.WindSpeedKmh,
            LocationLabel = TripImportFields.Optional(source.LocationLabel, "Day weather location", JournalFieldLimits.LabelLength),
            CapturedAt = source.CapturedAt
        };
    }
}
