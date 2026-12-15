using Wegmarkerl.Entities;
using Wegmarkerl.Entities.Enums;
using Wegmarkerl.Businesslogic.Rules;
using Xunit;

namespace Wegmarkerl.Businesslogic.Tests;

public sealed class ShareScopeRulesTests
{
    private static (Trip Trip, TripDay Day1, TripDay Day2, TripStop Stop1, TripStop Stop2, Attachment Stop1Photo, Attachment Stop1Ticket, Attachment Stop2Photo) BuildSampleTrip()
    {
        var tripId = Guid.NewGuid();
        var day1Id = Guid.NewGuid();
        var day2Id = Guid.NewGuid();
        var stop1Id = Guid.NewGuid();
        var stop2Id = Guid.NewGuid();

        var stop1 = new TripStop
        {
            Id = stop1Id,
            TripDayId = day1Id,
            SortOrder = 0,
            Title = "Vienna Hotel",
            Notes = "Secret door code 1234",
            IsPrivateNotes = true,
            BookingRef = "HTL-999"
        };

        var stop2 = new TripStop
        {
            Id = stop2Id,
            TripDayId = day2Id,
            SortOrder = 0,
            Title = "Belvedere Palace",
            Notes = "Public museum info",
            IsPrivateNotes = false,
            BookingRef = "MUS-111"
        };

        var day1 = new TripDay { Id = day1Id, TripId = tripId, SortOrder = 0, Title = "Day 1", Stops = [stop1] };
        var day2 = new TripDay { Id = day2Id, TripId = tripId, SortOrder = 1, Title = "Day 2", Stops = [stop2] };

        var photo1 = new Attachment { Id = Guid.NewGuid(), TripId = tripId, OwnerType = AttachmentOwnerType.Stop, OwnerId = stop1Id, Kind = AttachmentKind.Image, Label = "Hotel exterior" };
        var ticket1 = new Attachment { Id = Guid.NewGuid(), TripId = tripId, OwnerType = AttachmentOwnerType.Stop, OwnerId = stop1Id, Kind = AttachmentKind.TicketPdf, Label = "Boarding pass" };
        var photo2 = new Attachment { Id = Guid.NewGuid(), TripId = tripId, OwnerType = AttachmentOwnerType.Stop, OwnerId = stop2Id, Kind = AttachmentKind.Image, Label = "Palace" };

        var trip = new Trip
        {
            Id = tripId,
            Title = "Austria",
            GeneralNotes = "General trip note",
            Days = [day1, day2],
            Attachments = [photo1, ticket1, photo2]
        };

        return (trip, day1, day2, stop1, stop2, photo1, ticket1, photo2);
    }

    [Fact]
    public void Project_DaysScope_StripsOutOfScopeDaysPrivateNotesAndTickets()
    {
        var (trip, day1, _, _, _, photo1, ticket1, photo2) = BuildSampleTrip();
        var share = new ShareLink
        {
            Id = Guid.NewGuid(),
            TripId = trip.Id,
            Token = "tok",
            ScopeType = ShareScopeType.Days,
            ScopedDayIds = [day1.Id],
            IncludePrivateNotes = false,
            IncludeTickets = false
        };

        var projection = ShareScopeRules.Project(trip, share);

        Assert.Null(projection.GeneralNotes);
        Assert.Single(projection.Days);
        Assert.Equal(day1.Id, projection.Days[0].Day.Id);

        var projectedStop = projection.Days[0].Stops[0];
        Assert.Null(projectedStop.Notes);
        Assert.Null(projectedStop.BookingRef);
        Assert.Single(projectedStop.Attachments);
        Assert.Equal(photo1.Id, projectedStop.Attachments[0].Id);

        var now = DateTimeOffset.UtcNow;
        Assert.True(ShareScopeRules.CanAccessAttachment(trip, share, photo1, now));
        Assert.False(ShareScopeRules.CanAccessAttachment(trip, share, ticket1, now));
        Assert.False(ShareScopeRules.CanAccessAttachment(trip, share, photo2, now));
    }

    [Fact]
    public void CanAccessAttachment_RejectsRevokedAndExpiredShares()
    {
        var (trip, _, _, _, _, photo1, _, _) = BuildSampleTrip();
        var now = DateTimeOffset.UtcNow;

        var revoked = new ShareLink { TripId = trip.Id, ScopeType = ShareScopeType.FullTrip, RevokedAt = now.AddMinutes(-1) };
        Assert.False(ShareScopeRules.CanAccessAttachment(trip, revoked, photo1, now));

        var expired = new ShareLink { TripId = trip.Id, ScopeType = ShareScopeType.FullTrip, ExpiresAt = now.AddMinutes(-1) };
        Assert.False(ShareScopeRules.CanAccessAttachment(trip, expired, photo1, now));
    }
}
