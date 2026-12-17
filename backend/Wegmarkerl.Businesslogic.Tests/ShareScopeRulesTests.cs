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

    [Fact]
    public void Project_JournalScope_NeverExposesItineraryDaysNotesOrTickets_AndAllowsOwnerImagesOnly()
    {
        var (trip, _, _, _, _, photo1, ticket1, photo2) = BuildSampleTrip();
        trip.StartDate = new DateOnly(2026, 5, 1);
        trip.EndDate = new DateOnly(2026, 5, 2);
        trip.Days.ElementAt(0).Date = new DateOnly(2026, 5, 1);
        trip.Days.ElementAt(1).Date = new DateOnly(2026, 5, 2);

        var linkAttachment = new Attachment
        {
            Id = Guid.NewGuid(),
            TripId = trip.Id,
            OwnerType = AttachmentOwnerType.Trip,
            OwnerId = trip.Id,
            Kind = AttachmentKind.Link,
            Label = "Booking link"
        };
        trip.Attachments.Add(linkAttachment);

        var journalShare = new ShareLink
        {
            Id = Guid.NewGuid(),
            TripId = trip.Id,
            Token = "journal-tok",
            ScopeType = ShareScopeType.Journal,
            IncludeJournal = true,
            IncludePrivateNotes = true, // must still be ignored for Journal scope
            IncludeTickets = true,      // must still be ignored for Journal scope
            JournalChapterId = null
        };

        var projection = ShareScopeRules.Project(trip, journalShare);
        Assert.Empty(projection.Days);
        Assert.Empty(projection.TripAttachments);
        Assert.Null(projection.GeneralNotes);
        Assert.Null(projection.CoverAttachmentId);

        var now = new DateTimeOffset(2026, 6, 1, 12, 0, 0, TimeSpan.Zero);
        var allowed = new HashSet<Guid> { photo1.Id, photo2.Id, ticket1.Id, linkAttachment.Id };
        Assert.True(ShareScopeRules.CanAccessAttachment(trip, journalShare, photo1, now, allowed));
        Assert.True(ShareScopeRules.CanAccessAttachment(trip, journalShare, photo2, now, allowed));
        Assert.False(ShareScopeRules.CanAccessAttachment(trip, journalShare, ticket1, now, allowed));
        Assert.False(ShareScopeRules.CanAccessAttachment(trip, journalShare, linkAttachment, now, allowed));
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public void CanAccessAttachment_JournalLink_ServesOnlyImagesOfTheAllowedSet(bool personalChapter)
    {
        var (trip, _, _, _, _, photo1, _, photo2) = BuildSampleTrip();
        var share = new ShareLink
        {
            Id = Guid.NewGuid(),
            TripId = trip.Id,
            Token = "journal-tok",
            ScopeType = ShareScopeType.Journal,
            IncludeJournal = true,
            JournalChapterId = personalChapter ? Guid.NewGuid() : null
        };
        var now = new DateTimeOffset(2026, 6, 11, 12, 0, 0, TimeSpan.Zero);
        var foreign = new Attachment { Id = photo1.Id, TripId = Guid.NewGuid(), Kind = AttachmentKind.Image };

        var allowed = new HashSet<Guid> { photo1.Id };

        Assert.True(ShareScopeRules.CanAccessAttachment(trip, share, photo1, now, allowed));
        Assert.False(ShareScopeRules.CanAccessAttachment(trip, share, photo2, now, allowed));
        Assert.False(ShareScopeRules.CanAccessAttachment(trip, share, photo1, now, new HashSet<Guid>()));
        Assert.False(ShareScopeRules.CanAccessAttachment(trip, share, photo1, now, null));
        Assert.False(ShareScopeRules.CanAccessAttachment(trip, share, foreign, now, allowed));
    }

    [Fact]
    public void CanAccessAttachment_FullTripWithIncludeJournal_AllowsImagesAndRespectsIncludeTickets()
    {
        var (trip, _, _, _, _, photo1, ticket1, photo2) = BuildSampleTrip();
        var now = DateTimeOffset.UtcNow;

        var withoutTickets = new ShareLink
        {
            TripId = trip.Id,
            ScopeType = ShareScopeType.FullTrip,
            IncludeJournal = true,
            IncludeTickets = false
        };
        Assert.True(ShareScopeRules.CanAccessAttachment(trip, withoutTickets, photo1, now));
        Assert.True(ShareScopeRules.CanAccessAttachment(trip, withoutTickets, photo2, now));
        Assert.False(ShareScopeRules.CanAccessAttachment(trip, withoutTickets, ticket1, now));

        var withTickets = new ShareLink
        {
            TripId = trip.Id,
            ScopeType = ShareScopeType.FullTrip,
            IncludeJournal = true,
            IncludeTickets = true
        };
        Assert.True(ShareScopeRules.CanAccessAttachment(trip, withTickets, photo1, now));
        Assert.True(ShareScopeRules.CanAccessAttachment(trip, withTickets, ticket1, now));
    }
}
