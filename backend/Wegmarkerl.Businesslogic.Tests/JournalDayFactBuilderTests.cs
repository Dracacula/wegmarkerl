using Wegmarkerl.Businesslogic.Rules;
using Wegmarkerl.Entities;
using Wegmarkerl.Entities.Enums;
using Xunit;

namespace Wegmarkerl.Businesslogic.Tests;

public sealed class JournalDayFactBuilderTests
{
    private static readonly DateOnly Today = new(2026, 7, 2);
    private static readonly Guid TripId = Guid.NewGuid();

    private static JournalTripFacts Facts(
        IReadOnlyList<JournalFactDay> days,
        IReadOnlyList<JournalFactStop>? stops = null,
        IReadOnlyList<JournalFactLeg>? legs = null,
        IReadOnlyList<JournalAttachmentRef>? images = null,
        IReadOnlyList<JournalAttachmentRef>? tickets = null) =>
        new(TripId, new DateOnly(2026, 7, 1), new DateOnly(2026, 7, 3), Today, days, stops ?? [], legs ?? [], images ?? [], tickets ?? []);

    [Fact]
    public void Build_NumbersDayKindDaysInItineraryOrderAndResolvesDates()
    {
        var outbound = new JournalFactDay(Guid.NewGuid(), TripDayKind.Outbound, null, 0);
        var day1 = new JournalFactDay(Guid.NewGuid(), TripDayKind.Day, null, 1);
        var day2 = new JournalFactDay(Guid.NewGuid(), TripDayKind.Day, null, 2);

        var result = JournalDayFactBuilder.Build(Facts([day2, outbound, day1]));

        Assert.Equal([outbound.Id, day1.Id, day2.Id], result.Context.Days.Select(d => d.DayId).ToArray());
        Assert.Equal([null, 1, 2], result.Context.Days.Select(d => d.DayNumber).ToArray());
        Assert.Equal(new DateOnly(2026, 7, 1), result.Context.Days[1].ResolvedDate);
        Assert.Equal(new DateOnly(2026, 7, 2), result.Context.Days[2].ResolvedDate);
        Assert.Equal(Today, result.Context.Today);
    }

    [Fact]
    public void Build_EqualSortOrders_AreTieBrokenById()
    {
        var a = new JournalFactDay(new Guid("00000000-0000-0000-0000-000000000001"), TripDayKind.Day, null, 1);
        var b = new JournalFactDay(new Guid("00000000-0000-0000-0000-000000000002"), TripDayKind.Day, null, 1);

        var forward = JournalDayFactBuilder.Build(Facts([a, b]));
        var reversed = JournalDayFactBuilder.Build(Facts([b, a]));

        Assert.Equal(forward.Context.Days.Select(d => d.DayId), reversed.Context.Days.Select(d => d.DayId));
    }

    [Fact]
    public void Build_CollectsPhotosStopsAndTicketsPerDay_WithoutBookingData()
    {
        var day1 = new JournalFactDay(Guid.NewGuid(), TripDayKind.Day, null, 1);
        var day2 = new JournalFactDay(Guid.NewGuid(), TripDayKind.Day, null, 2);
        var stop = new JournalFactStop(Guid.NewGuid(), day1.Id, "Vienna", "AT", 0);
        var leg = new JournalFactLeg(
            new JournalLegSource(Guid.NewGuid(), TravelMode.Train, "ÖBB", "RJ 60", null, stop.Id, stop.Id), day2.Id);
        var stamp = new DateTimeOffset(2026, 7, 1, 8, 0, 0, TimeSpan.Zero);
        var photoOnStop = new JournalAttachmentRef(Guid.NewGuid(), AttachmentOwnerType.Stop, stop.Id, stamp);
        var photoOnTrip = new JournalAttachmentRef(Guid.NewGuid(), AttachmentOwnerType.Trip, TripId, stamp);
        var ticketOnLeg = new JournalAttachmentRef(Guid.NewGuid(), AttachmentOwnerType.Leg, leg.Source.Id, stamp);

        var result = JournalDayFactBuilder.Build(Facts([day1, day2], [stop], [leg], [photoOnStop, photoOnTrip], [ticketOnLeg]));

        var first = result.Context.Days[0];
        var second = result.Context.Days[1];
        Assert.True(first.HasStops);
        Assert.Equal([photoOnStop.Id], first.PhotoAttachmentIds);
        Assert.False(second.HasStops);
        Assert.Empty(second.PhotoAttachmentIds);
        Assert.Equal("RJ 60", second.Ticket!.LineNumber);
        Assert.Equal("Vienna", second.Ticket.FromLabel);
        Assert.False(second.HasWeather);
        Assert.Null(second.Weather);
    }

    [Fact]
    public void Build_UnlockedCountries_FollowStopOrderAndTodayUnlessOverridden()
    {
        var day1 = new JournalFactDay(Guid.NewGuid(), TripDayKind.Day, null, 1);
        var day3 = new JournalFactDay(Guid.NewGuid(), TripDayKind.Day, new DateOnly(2026, 7, 3), 2);
        var past = new JournalFactStop(Guid.NewGuid(), day1.Id, "Vienna", "AT", 0);
        var future = new JournalFactStop(Guid.NewGuid(), day3.Id, "Venice", "IT", 0);
        var facts = Facts([day1, day3], [future, past]);

        var computed = JournalDayFactBuilder.Build(facts);
        var overridden = JournalDayFactBuilder.Build(facts, unlockedCountryCodes: ["XX"]);

        Assert.Contains("AT", computed.UnlockedCountryCodes);
        Assert.DoesNotContain("IT", computed.UnlockedCountryCodes);
        Assert.Equal(["XX"], overridden.Context.UnlockedCountryCodes);
        Assert.Equal(["XX"], overridden.UnlockedCountryCodes);
    }

    [Fact]
    public void FromTrip_MapsTheEntityGraph()
    {
        var day = new TripDay { Id = Guid.NewGuid(), TripId = TripId, Kind = TripDayKind.Day, SortOrder = 1 };
        var stop = new TripStop { Id = Guid.NewGuid(), TripDayId = day.Id, Title = "Vienna", CountryCode = "AT", SortOrder = 0 };
        day.Stops = [stop];
        var image = new Attachment { Id = Guid.NewGuid(), TripId = TripId, OwnerType = AttachmentOwnerType.Stop, OwnerId = stop.Id, Kind = AttachmentKind.Image };
        var ticket = new Attachment { Id = Guid.NewGuid(), TripId = TripId, OwnerType = AttachmentOwnerType.Stop, OwnerId = stop.Id, Kind = AttachmentKind.TicketPdf };
        var trip = new Trip { Id = TripId, StartDate = new DateOnly(2026, 7, 1), EndDate = new DateOnly(2026, 7, 3), Days = [day], Attachments = [image, ticket] };

        var result = JournalDayFactBuilder.Build(JournalDayFactBuilder.FromTrip(trip, Today));

        var fact = Assert.Single(result.Context.Days);
        Assert.Equal([image.Id], fact.PhotoAttachmentIds);
        Assert.True(fact.HasTicket);
        Assert.True(fact.HasStops);
    }

    [Theory]
    [InlineData(WeatherCondition.Clear, "sunny")]
    [InlineData(WeatherCondition.PartlyCloudy, "partly-cloudy")]
    [InlineData(WeatherCondition.Cloudy, "cloudy")]
    [InlineData(WeatherCondition.Fog, "cloudy")]
    [InlineData(WeatherCondition.Drizzle, "rain")]
    [InlineData(WeatherCondition.Rain, "rain")]
    [InlineData(WeatherCondition.HeavyRain, "rain")]
    [InlineData(WeatherCondition.Snow, "snow")]
    [InlineData(WeatherCondition.Thunderstorm, "storm")]
    public void Build_MapsStoredWeatherOntoItsDay_WithAnAllowedElementCondition(WeatherCondition stored, string expected)
    {
        var day = new JournalFactDay(Guid.NewGuid(), TripDayKind.Day, new DateOnly(2026, 7, 1), 1);
        var weather = new JournalFactWeather(day.Id, new DateOnly(2026, 7, 1), stored, 11.2, 19.8, "Vienna");

        var fact = Assert.Single(JournalDayFactBuilder.Build(Facts([day]) with { Weather = [weather] }).Context.Days);

        Assert.True(fact.HasWeather);
        Assert.Equal(expected, fact.Weather!.Condition);
        Assert.Contains(expected, JournalDocumentValidator.AllowedWeatherConditions);
        Assert.Equal(19.8, fact.Weather.TempMaxC);
        Assert.Equal(11.2, fact.Weather.TempMinC);
        Assert.Equal("Vienna", fact.Weather.LocationLabel);
        Assert.Equal("2026-07-01", fact.Weather.DateLabel);
    }

    [Fact]
    public void Build_IgnoresASnapshotOfAnotherDate_AndKeepsTemperaturesInsideTheElementLimits()
    {
        var moved = new JournalFactDay(Guid.NewGuid(), TripDayKind.Day, new DateOnly(2026, 7, 2), 1);
        var extreme = new JournalFactDay(Guid.NewGuid(), TripDayKind.Day, new DateOnly(2026, 7, 3), 2);

        var result = JournalDayFactBuilder.Build(Facts([moved, extreme]) with
        {
            Weather =
            [
                new JournalFactWeather(moved.Id, new DateOnly(2026, 7, 1), WeatherCondition.Clear, 10, 20, null),
                new JournalFactWeather(extreme.Id, new DateOnly(2026, 7, 3), WeatherCondition.Clear, -400, 900, null)
            ]
        });

        Assert.Null(result.Context.Days[0].Weather);
        Assert.Equal(-80, result.Context.Days[1].Weather!.TempMinC);
        Assert.Equal(70, result.Context.Days[1].Weather!.TempMaxC);
    }

    [Fact]
    public void FromTrip_CarriesTheDaysStoredWeather()
    {
        var day = new TripDay
        {
            Id = Guid.NewGuid(),
            Kind = TripDayKind.Day,
            Date = new DateOnly(2026, 7, 1),
            Weather = new TripDayWeather
            {
                Date = new DateOnly(2026, 7, 1), Condition = WeatherCondition.Snow, TempMinC = -2, TempMaxC = 1, LocationLabel = "Graz"
            }
        };
        var trip = new Trip { Id = TripId, StartDate = new DateOnly(2026, 7, 1), EndDate = new DateOnly(2026, 7, 3), Days = [day] };

        var fact = Assert.Single(JournalDayFactBuilder.Build(JournalDayFactBuilder.FromTrip(trip, Today)).Context.Days);

        Assert.Equal("snow", fact.Weather!.Condition);
        Assert.Equal("Graz", fact.Weather.LocationLabel);
    }
}
