using Wegmarkerl.Entities;
using Wegmarkerl.Entities.Enums;
using Wegmarkerl.Businesslogic.Rules;
using Xunit;

namespace Wegmarkerl.Businesslogic.Tests;

public sealed class ShareScopeRulesMutationTests
{
    private static (
        Trip Trip,
        TripDay Day1,
        TripDay Day2,
        TripStop Stop1,
        TripStop Stop2,
        TravelLeg Leg12,
        Attachment TripPhoto,
        Attachment Day1Photo,
        Attachment Stop1Photo,
        Attachment Stop1TicketPdf,
        Attachment Stop1TicketImg) BuildRichTrip()
    {
        var tripId = Guid.NewGuid();
        var day1Id = Guid.NewGuid();
        var day2Id = Guid.NewGuid();
        var stop1Id = Guid.NewGuid();
        var stop2Id = Guid.NewGuid();
        var stop3Id = Guid.NewGuid();

        var stop1 = new TripStop
        {
            Id = stop1Id,
            TripDayId = day1Id,
            SortOrder = 0,
            Title = "Station",
            Notes = "Private note",
            IsPrivateNotes = true,
            BookingRef = "STOP-REF-1"
        };

        var stop2 = new TripStop
        {
            Id = stop2Id,
            TripDayId = day1Id,
            SortOrder = 1,
            Title = "Hotel",
            Notes = "Public note",
            IsPrivateNotes = false,
            BookingRef = "STOP-REF-2"
        };

        var stop3 = new TripStop
        {
            Id = stop3Id,
            TripDayId = day2Id,
            SortOrder = 0,
            Title = "Museum"
        };

        var leg12 = new TravelLeg
        {
            Id = Guid.NewGuid(),
            TripDayId = day1Id,
            FromStopId = stop1Id,
            ToStopId = stop2Id,
            Mode = TravelMode.Train,
            BookingRef = "OEBB-42"
        };

        var day1 = new TripDay
        {
            Id = day1Id,
            TripId = tripId,
            SortOrder = 0,
            Title = "Day 1",
            Notes = "Day 1 note",
            Stops = [stop1, stop2],
            Legs = [leg12]
        };

        var day2 = new TripDay
        {
            Id = day2Id,
            TripId = tripId,
            SortOrder = 1,
            Title = "Day 2",
            Notes = "Day 2 note",
            Stops = [stop3],
            Legs = []
        };

        var tripPhoto = new Attachment
        {
            Id = Guid.NewGuid(),
            TripId = tripId,
            OwnerType = AttachmentOwnerType.Trip,
            OwnerId = tripId,
            Kind = AttachmentKind.Image,
            Label = "Trip cover"
        };

        var day1Photo = new Attachment
        {
            Id = Guid.NewGuid(),
            TripId = tripId,
            OwnerType = AttachmentOwnerType.Day,
            OwnerId = day1Id,
            Kind = AttachmentKind.Image,
            Label = "Day 1 map"
        };

        var stop1Photo = new Attachment
        {
            Id = Guid.NewGuid(),
            TripId = tripId,
            OwnerType = AttachmentOwnerType.Stop,
            OwnerId = stop1Id,
            Kind = AttachmentKind.Image,
            Label = "Station exterior"
        };

        var stop1TicketPdf = new Attachment
        {
            Id = Guid.NewGuid(),
            TripId = tripId,
            OwnerType = AttachmentOwnerType.Stop,
            OwnerId = stop1Id,
            Kind = AttachmentKind.TicketPdf,
            Label = "Train PDF"
        };

        var stop1TicketImg = new Attachment
        {
            Id = Guid.NewGuid(),
            TripId = tripId,
            OwnerType = AttachmentOwnerType.Stop,
            OwnerId = stop1Id,
            Kind = AttachmentKind.TicketImage,
            Label = "QR Code"
        };

        var trip = new Trip
        {
            Id = tripId,
            Title = "Alpine Tour",
            GeneralNotes = "Trip general notes",
            CoverAttachmentId = tripPhoto.Id,
            Days = [day1, day2],
            Attachments = [tripPhoto, day1Photo, stop1Photo, stop1TicketPdf, stop1TicketImg]
        };

        return (trip, day1, day2, stop1, stop2, leg12, tripPhoto, day1Photo, stop1Photo, stop1TicketPdf, stop1TicketImg);
    }

    [Fact]
    public void IsActive_ExactExpiryInstantIsInactive_OneMillisecondLaterIsActive()
    {
        var now = new DateTimeOffset(2026, 6, 15, 12, 0, 0, TimeSpan.Zero);

        var expiresNow = new ShareLink { TripId = Guid.NewGuid(), ScopeType = ShareScopeType.FullTrip, ExpiresAt = now };
        var expiresLater = new ShareLink { TripId = Guid.NewGuid(), ScopeType = ShareScopeType.FullTrip, ExpiresAt = now.AddMilliseconds(1) };

        Assert.False(ShareScopeRules.IsActive(expiresNow, now));
        Assert.True(ShareScopeRules.IsActive(expiresLater, now));
    }

    [Fact]
    public void Project_IncludeTicketsControlsTicketPdfAndTicketImageVisibility()
    {
        var (trip, _, _, _, _, _, _, _, stop1Photo, ticketPdf, ticketImg) = BuildRichTrip();

        var withTickets = new ShareLink
        {
            TripId = trip.Id,
            ScopeType = ShareScopeType.FullTrip,
            IncludeTickets = true
        };
        var withoutTickets = new ShareLink
        {
            TripId = trip.Id,
            ScopeType = ShareScopeType.FullTrip,
            IncludeTickets = false
        };

        var projWith = ShareScopeRules.Project(trip, withTickets);
        var stop1WithIds = projWith.Days[0].Stops[0].Attachments.Select(a => a.Id).ToHashSet();
        Assert.Contains(stop1Photo.Id, stop1WithIds);
        Assert.Contains(ticketPdf.Id, stop1WithIds);
        Assert.Contains(ticketImg.Id, stop1WithIds);

        var projWithout = ShareScopeRules.Project(trip, withoutTickets);
        var stop1WithoutIds = projWithout.Days[0].Stops[0].Attachments.Select(a => a.Id).ToHashSet();
        Assert.Contains(stop1Photo.Id, stop1WithoutIds);
        Assert.DoesNotContain(ticketPdf.Id, stop1WithoutIds);
        Assert.DoesNotContain(ticketImg.Id, stop1WithoutIds);
    }

    [Fact]
    public void Project_LegBookingRef_RedactedWhenTicketsExcluded_PreservedWhenIncluded()
    {
        var (trip, _, _, _, _, leg12, _, _, _, _, _) = BuildRichTrip();

        var withoutTickets = new ShareLink
        {
            TripId = trip.Id,
            ScopeType = ShareScopeType.FullTrip,
            IncludeTickets = false
        };
        var withTickets = new ShareLink
        {
            TripId = trip.Id,
            ScopeType = ShareScopeType.FullTrip,
            IncludeTickets = true
        };

        var projWithout = ShareScopeRules.Project(trip, withoutTickets);
        var projectedLegHidden = Assert.Single(projWithout.Days[0].Legs);
        Assert.Equal(leg12.Id, projectedLegHidden.Leg.Id);
        Assert.Null(projectedLegHidden.BookingRef);

        var projWith = ShareScopeRules.Project(trip, withTickets);
        var projectedLegShown = Assert.Single(projWith.Days[0].Legs);
        Assert.Equal("OEBB-42", projectedLegShown.BookingRef);
    }

    [Fact]
    public void Project_TripAttachments_OnlyIncludedInFullTripScope()
    {
        var (trip, day1, _, stop1, _, _, tripPhoto, _, _, _, _) = BuildRichTrip();

        var fullTripShare = new ShareLink { TripId = trip.Id, ScopeType = ShareScopeType.FullTrip };
        var daysShare = new ShareLink { TripId = trip.Id, ScopeType = ShareScopeType.Days, ScopedDayIds = [day1.Id] };
        var stopsShare = new ShareLink { TripId = trip.Id, ScopeType = ShareScopeType.Stops, ScopedStopIds = [stop1.Id] };

        var fullProj = ShareScopeRules.Project(trip, fullTripShare);
        Assert.Single(fullProj.TripAttachments, a => a.Id == tripPhoto.Id);

        var daysProj = ShareScopeRules.Project(trip, daysShare);
        Assert.Empty(daysProj.TripAttachments);

        var stopsProj = ShareScopeRules.Project(trip, stopsShare);
        Assert.Empty(stopsProj.TripAttachments);
    }

    [Fact]
    public void CanAccessAttachment_RejectsCrossTripShare()
    {
        var (trip, _, _, _, _, _, _, _, stop1Photo, _, _) = BuildRichTrip();
        var now = DateTimeOffset.UtcNow;

        var foreignShare = new ShareLink
        {
            TripId = Guid.NewGuid(), // Different trip!
            ScopeType = ShareScopeType.FullTrip,
            IncludeTickets = true
        };

        Assert.False(ShareScopeRules.CanAccessAttachment(trip, foreignShare, stop1Photo, now));
    }

    [Fact]
    public void CanAccessAttachment_RejectsDayAttachmentInStopsScope_AllowsInDaysScope()
    {
        var (trip, day1, _, stop1, _, _, _, day1Photo, _, _, _) = BuildRichTrip();
        var now = DateTimeOffset.UtcNow;

        var stopsShare = new ShareLink
        {
            TripId = trip.Id,
            ScopeType = ShareScopeType.Stops,
            ScopedStopIds = [stop1.Id]
        };
        var daysShare = new ShareLink
        {
            TripId = trip.Id,
            ScopeType = ShareScopeType.Days,
            ScopedDayIds = [day1.Id]
        };

        Assert.False(ShareScopeRules.CanAccessAttachment(trip, stopsShare, day1Photo, now));
        Assert.True(ShareScopeRules.CanAccessAttachment(trip, daysShare, day1Photo, now));
    }

    [Fact]
    public void CanAccessAttachment_RejectsTripAttachmentInDaysAndStopsScopes_AllowsInFullTrip()
    {
        var (trip, day1, _, stop1, _, _, tripPhoto, _, _, _, _) = BuildRichTrip();
        var now = DateTimeOffset.UtcNow;

        var fullShare = new ShareLink { TripId = trip.Id, ScopeType = ShareScopeType.FullTrip };
        var daysShare = new ShareLink { TripId = trip.Id, ScopeType = ShareScopeType.Days, ScopedDayIds = [day1.Id] };
        var stopsShare = new ShareLink { TripId = trip.Id, ScopeType = ShareScopeType.Stops, ScopedStopIds = [stop1.Id] };

        Assert.True(ShareScopeRules.CanAccessAttachment(trip, fullShare, tripPhoto, now));
        Assert.False(ShareScopeRules.CanAccessAttachment(trip, daysShare, tripPhoto, now));
        Assert.False(ShareScopeRules.CanAccessAttachment(trip, stopsShare, tripPhoto, now));
    }

    [Fact]
    public void Project_UnknownScopeType_FailsClosedWithNoDaysOrStops()
    {
        var (trip, _, _, _, _, _, _, _, stop1Photo, _, _) = BuildRichTrip();
        var now = DateTimeOffset.UtcNow;

        var unknownShare = new ShareLink
        {
            TripId = trip.Id,
            ScopeType = (ShareScopeType)999
        };

        var projection = ShareScopeRules.Project(trip, unknownShare);
        Assert.Empty(projection.Days);
        Assert.Empty(projection.TripAttachments);
        Assert.Null(projection.CoverAttachmentId);
        Assert.Null(projection.GeneralNotes);
        Assert.False(ShareScopeRules.CanAccessAttachment(trip, unknownShare, stop1Photo, now));
    }

    [Fact]
    public void Project_DanglingCoverAttachmentId_ProjectsAsNull()
    {
        var (trip, _, _, _, _, _, tripPhoto, _, _, _, _) = BuildRichTrip();
        var fullShare = new ShareLink { TripId = trip.Id, ScopeType = ShareScopeType.FullTrip };

        var validProj = ShareScopeRules.Project(trip, fullShare);
        Assert.Equal(tripPhoto.Id, validProj.CoverAttachmentId);

        trip.CoverAttachmentId = Guid.NewGuid();
        var danglingProj = ShareScopeRules.Project(trip, fullShare);
        Assert.Null(danglingProj.CoverAttachmentId);
    }
}
