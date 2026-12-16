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
        var today = new DateOnly(2026, 6, 1);
        Assert.True(ShareScopeRules.CanAccessAttachment(trip, journalShare, photo1, now, today: today));
        Assert.True(ShareScopeRules.CanAccessAttachment(trip, journalShare, photo2, now, today: today));
        Assert.False(ShareScopeRules.CanAccessAttachment(trip, journalShare, ticket1, now, today: today));
        Assert.False(ShareScopeRules.CanAccessAttachment(trip, journalShare, linkAttachment, now, today: today));
    }

    [Fact]
    public void CanAccessAttachment_EditorPersonalJournal_EnforcesPhotoAndGalleryScopeFoldingAndActiveDateFilter()
    {
        var tripId = Guid.NewGuid();
        var outboundId = Guid.NewGuid();
        var day1Id = Guid.NewGuid();
        var day2Id = Guid.NewGuid();
        var returnId = Guid.NewGuid();
        var stop1Id = Guid.NewGuid();
        var stop2Id = Guid.NewGuid();

        var stop1 = new TripStop { Id = stop1Id, TripDayId = day1Id, SortOrder = 0, Title = "Vienna" };
        var stop2 = new TripStop { Id = stop2Id, TripDayId = day2Id, SortOrder = 0, Title = "Prague" };

        var outbound = new TripDay { Id = outboundId, TripId = tripId, Kind = TripDayKind.Outbound, Date = new DateOnly(2026, 6, 10), SortOrder = 0, Title = "Outbound" };
        var day1 = new TripDay { Id = day1Id, TripId = tripId, Kind = TripDayKind.Day, Date = new DateOnly(2026, 6, 10), SortOrder = 1, Title = "Day 1", Stops = [stop1] };
        var day2 = new TripDay { Id = day2Id, TripId = tripId, Kind = TripDayKind.Day, Date = new DateOnly(2026, 6, 12), SortOrder = 2, Title = "Day 2", Stops = [stop2] };
        var returnDay = new TripDay { Id = returnId, TripId = tripId, Kind = TripDayKind.Return, Date = new DateOnly(2026, 6, 12), SortOrder = 3, Title = "Return" };

        var outboundPhoto = new Attachment { Id = Guid.NewGuid(), TripId = tripId, OwnerType = AttachmentOwnerType.Day, OwnerId = outboundId, Kind = AttachmentKind.Image, Label = "Train" };
        var day1Photo = new Attachment { Id = Guid.NewGuid(), TripId = tripId, OwnerType = AttachmentOwnerType.Stop, OwnerId = stop1Id, Kind = AttachmentKind.Image, Label = "Vienna Cafe" };
        var day2Photo = new Attachment { Id = Guid.NewGuid(), TripId = tripId, OwnerType = AttachmentOwnerType.Stop, OwnerId = stop2Id, Kind = AttachmentKind.Image, Label = "Prague Bridge" };
        var returnPhoto = new Attachment { Id = Guid.NewGuid(), TripId = tripId, OwnerType = AttachmentOwnerType.Day, OwnerId = returnId, Kind = AttachmentKind.Image, Label = "Flight Home" };
        var tripPhotoReferenced = new Attachment { Id = Guid.NewGuid(), TripId = tripId, OwnerType = AttachmentOwnerType.Trip, OwnerId = tripId, Kind = AttachmentKind.Image, Label = "Pinned Cover" };
        var tripPhotoUnreferenced = new Attachment { Id = Guid.NewGuid(), TripId = tripId, OwnerType = AttachmentOwnerType.Trip, OwnerId = tripId, Kind = AttachmentKind.Image, Label = "Unreferenced" };
        var day1Ticket = new Attachment { Id = Guid.NewGuid(), TripId = tripId, OwnerType = AttachmentOwnerType.Stop, OwnerId = stop1Id, Kind = AttachmentKind.TicketPdf, Label = "Ticket" };

        var trip = new Trip
        {
            Id = tripId,
            Title = "Central Europe",
            StartDate = new DateOnly(2026, 6, 10),
            EndDate = new DateOnly(2026, 6, 12),
            Days = [outbound, day1, day2, returnDay],
            Attachments = [outboundPhoto, day1Photo, day2Photo, returnPhoto, tripPhotoReferenced, tripPhotoUnreferenced, day1Ticket]
        };

        var share = new ShareLink
        {
            Id = Guid.NewGuid(),
            TripId = tripId,
            Token = "editor-personal-tok",
            ScopeType = ShareScopeType.Journal,
            IncludeJournal = true,
            JournalChapterId = Guid.NewGuid()
        };

        // Chapter has a Day 1 gallery + explicit photo element for tripPhotoReferenced (no Day 2 gallery, no "all" gallery).
        var doc = new JournalDocumentV1
        {
            Version = 1,
            GeneratedDayKeys = ["intro", day1Id.ToString()],
            Pages =
            [
                new JournalPageDoc
                {
                    Id = "p1",
                    DayId = day1Id.ToString(),
                    DayNumber = 1,
                    Elements =
                    [
                        new JournalElementDoc { Id = "e1", Type = "gallery", X = 10, Y = 10, W = 40, H = 30, Scope = "day", DayId = day1Id.ToString(), DayNumber = 1 },
                        new JournalElementDoc { Id = "e2", Type = "photo", X = 55, Y = 10, W = 35, H = 30, AttachmentId = tripPhotoReferenced.Id.ToString(), Frame = "polaroid" }
                    ]
                }
            ]
        };
        var docJson = JournalDocumentJson.Serialize(doc);

        var now = new DateTimeOffset(2026, 6, 11, 12, 0, 0, TimeSpan.Zero);
        var activeToday = new DateOnly(2026, 6, 11);

        // Missing JSON fails closed.
        Assert.False(ShareScopeRules.CanAccessAttachment(trip, share, day1Photo, now, journalChapterDocumentJson: null, today: activeToday));

        // Day 1 photo + Outbound photo (folded into Day 1) + explicitly referenced trip photo are allowed.
        Assert.True(ShareScopeRules.CanAccessAttachment(trip, share, day1Photo, now, docJson, activeToday));
        Assert.True(ShareScopeRules.CanAccessAttachment(trip, share, outboundPhoto, now, docJson, activeToday));
        Assert.True(ShareScopeRules.CanAccessAttachment(trip, share, tripPhotoReferenced, now, docJson, activeToday));

        // Unreferenced trip photo, future Day 2 photo, future Return photo, and ticket are blocked.
        Assert.False(ShareScopeRules.CanAccessAttachment(trip, share, tripPhotoUnreferenced, now, docJson, activeToday));
        Assert.False(ShareScopeRules.CanAccessAttachment(trip, share, day2Photo, now, docJson, activeToday));
        Assert.False(ShareScopeRules.CanAccessAttachment(trip, share, returnPhoto, now, docJson, activeToday));
        Assert.False(ShareScopeRules.CanAccessAttachment(trip, share, day1Ticket, now, docJson, activeToday));

        // Even with an "all" gallery, future Day 2 & Return photos remain blocked while the trip is active on June 11.
        var allGalleryDoc = JournalDocumentJson.Serialize(new JournalDocumentV1
        {
            Version = 1,
            GeneratedDayKeys = ["intro"],
            Pages =
            [
                new JournalPageDoc
                {
                    Id = "p1",
                    Elements =
                    [
                        new JournalElementDoc { Id = "e1", Type = "gallery", X = 10, Y = 10, W = 80, H = 40, Scope = "all" }
                    ]
                }
            ]
        });
        Assert.True(ShareScopeRules.CanAccessAttachment(trip, share, tripPhotoUnreferenced, now, allGalleryDoc, activeToday));
        Assert.False(ShareScopeRules.CanAccessAttachment(trip, share, day2Photo, now, allGalleryDoc, activeToday));
        Assert.False(ShareScopeRules.CanAccessAttachment(trip, share, returnPhoto, now, allGalleryDoc, activeToday));

        // Once trip is completed (June 15), a Day 2 gallery also folds Return photos into the last day.
        var day2GalleryDoc = JournalDocumentJson.Serialize(new JournalDocumentV1
        {
            Version = 1,
            GeneratedDayKeys = ["intro", day2Id.ToString()],
            Pages =
            [
                new JournalPageDoc
                {
                    Id = "p2",
                    DayId = day2Id.ToString(),
                    DayNumber = 2,
                    Elements =
                    [
                        new JournalElementDoc { Id = "e1", Type = "gallery", X = 10, Y = 10, W = 80, H = 40, Scope = "day", DayId = day2Id.ToString(), DayNumber = 2 }
                    ]
                }
            ]
        });
        var afterTripToday = new DateOnly(2026, 6, 15);
        Assert.True(ShareScopeRules.CanAccessAttachment(trip, share, day2Photo, now, day2GalleryDoc, afterTripToday));
        Assert.True(ShareScopeRules.CanAccessAttachment(trip, share, returnPhoto, now, day2GalleryDoc, afterTripToday));
        Assert.False(ShareScopeRules.CanAccessAttachment(trip, share, day1Photo, now, day2GalleryDoc, afterTripToday));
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
