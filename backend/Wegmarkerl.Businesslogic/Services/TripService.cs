using Microsoft.EntityFrameworkCore;
using Wegmarkerl.Businesslogic.Helpers;
using Wegmarkerl.Businesslogic.Interfaces;
using Wegmarkerl.DataAccess.Interfaces;
using Wegmarkerl.Entities;
using Wegmarkerl.Entities.DTOs;
using Wegmarkerl.Entities.Enums;
using Wegmarkerl.Entities.Helpers;

namespace Wegmarkerl.Businesslogic.Services;

public sealed class TripService(
    IWegmarkerlDbContext db,
    ITripAuthorizationService auth,
    ITokenGenerator tokenGenerator,
    ShareTokenCache shareTokens,
    AttachmentService attachmentService,
    IRouteCalculationQueue? routeQueue = null)
{
    public async Task<IReadOnlyList<TripSummaryDto>> ListTripsAsync(Guid userId, CancellationToken cancellationToken = default)
    {
        var memberships = await db.TripMembers
            .AsNoTracking()
            .Where(m => m.UserId == userId)
            .Include(m => m.Trip)
                .ThenInclude(t => t!.Days)
                    .ThenInclude(d => d.Stops)
            .OrderByDescending(m => m.Trip!.UpdatedAt)
            .ToListAsync(cancellationToken);

        return memberships
            .Where(m => m.Trip is not null)
            .Select(m => new TripSummaryDto(
                m.Trip!.Id,
                m.Trip.Title,
                m.Trip.Description,
                m.Trip.StartDate,
                m.Trip.EndDate,
                m.Trip.CoverAttachmentId,
                m.Role,
                m.Trip.Days.Count,
                m.Trip.Days.Sum(d => d.Stops.Count),
                m.Trip.UpdatedAt))
            .ToList();
    }

    public async Task<TripDetailDto> GetTripDetailAsync(Guid tripId, Guid userId, CancellationToken cancellationToken = default)
    {
        var role = await auth.EnsureCanReadAsync(tripId, userId, cancellationToken);
        return await LoadTripDetailAsync(tripId, role, cancellationToken);
    }

    public async Task<TripDetailDto> CreateTripAsync(Guid userId, CreateTripRequest request, CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(request.Title))
        {
            throw new ValidationException("Trip title is required.");
        }

        if (request.StartDate.HasValue && request.EndDate.HasValue && request.EndDate.Value < request.StartDate.Value)
        {
            throw new ValidationException("End date cannot be earlier than start date.");
        }

        var now = DateTimeOffset.UtcNow;
        var trip = new Trip
        {
            Id = Guid.NewGuid(),
            Title = request.Title.Trim(),
            Description = request.Description?.Trim(),
            StartDate = request.StartDate,
            EndDate = request.EndDate,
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

        AddInitialDays(trip, request);

        db.Trips.Add(trip);
        await db.SaveChangesAsync(cancellationToken);

        return await LoadTripDetailAsync(trip.Id, TripRole.Owner, cancellationToken);
    }

    private static void AddInitialDays(Trip trip, CreateTripRequest request)
    {
        var sortOrder = 0;
        void Add(TripDayKind kind, DateOnly? date, string title) => trip.Days.Add(new TripDay
        {
            Id = Guid.NewGuid(),
            TripId = trip.Id,
            Kind = kind,
            Date = date,
            Title = title,
            SortOrder = sortOrder++
        });

        if (request.CreateDefaultJourneys)
        {
            Add(TripDayKind.Outbound, request.StartDate, "Outbound Journey");
        }

        if (request.StartDate.HasValue && request.EndDate.HasValue)
        {
            var totalDays = Math.Min(60, request.EndDate.Value.DayNumber - request.StartDate.Value.DayNumber + 1);
            for (var i = 0; i < totalDays; i++)
            {
                Add(TripDayKind.Day, request.StartDate.Value.AddDays(i), $"Day {i + 1}");
            }
        }
        else if (!request.CreateDefaultJourneys)
        {
            Add(TripDayKind.Day, request.StartDate, "Day 1");
        }

        if (request.CreateDefaultJourneys)
        {
            Add(TripDayKind.Return, request.EndDate, "Return Journey");
        }
    }

    public async Task<TripDetailDto> UpdateTripAsync(
        Guid tripId,
        Guid userId,
        UpdateTripRequest request,
        CancellationToken cancellationToken = default)
    {
        var role = await auth.EnsureCanEditAsync(tripId, userId, cancellationToken);

        var trip = await db.Trips
            .Include(t => t.Days)
            .FirstOrDefaultAsync(t => t.Id == tripId, cancellationToken)
            ?? throw new NotFoundException("Trip not found.");

        var oldStart = trip.StartDate;
        ApplyTripDetails(trip, request);

        if (request.ShiftDays)
        {
            ShiftDayDates(trip, oldStart);
        }

        await ApplyCoverChangeAsync(trip, request, cancellationToken);

        trip.RowVersion++;
        trip.UpdatedAt = DateTimeOffset.UtcNow;
        await db.SaveChangesAsync(cancellationToken);

        return await LoadTripDetailAsync(trip.Id, role, cancellationToken);
    }

    private static void ApplyTripDetails(Trip trip, UpdateTripRequest request)
    {
        if (request.Title is not null)
        {
            if (string.IsNullOrWhiteSpace(request.Title))
            {
                throw new ValidationException("Trip title cannot be empty.");
            }
            trip.Title = request.Title.Trim();
        }

        if (request.Description.IsSpecified)
        {
            trip.Description = string.IsNullOrWhiteSpace(request.Description.Value) ? null : request.Description.Value.Trim();
        }
        if (request.GeneralNotes.IsSpecified)
        {
            trip.GeneralNotes = string.IsNullOrWhiteSpace(request.GeneralNotes.Value) ? null : request.GeneralNotes.Value;
        }

        if (request.StartDate.IsSpecified)
        {
            trip.StartDate = request.StartDate.Value;
        }
        if (request.EndDate.IsSpecified)
        {
            trip.EndDate = request.EndDate.Value;
        }

        if (trip.StartDate.HasValue && trip.EndDate.HasValue && trip.EndDate.Value < trip.StartDate.Value)
        {
            throw new ValidationException("End date cannot be earlier than start date.");
        }
    }

    private static void ShiftDayDates(Trip trip, DateOnly? oldStart)
    {
        if (!oldStart.HasValue || !trip.StartDate.HasValue)
        {
            return;
        }

        var deltaDays = trip.StartDate.Value.DayNumber - oldStart.Value.DayNumber;
        if (deltaDays == 0)
        {
            return;
        }

        foreach (var day in trip.Days.Where(d => d.Date.HasValue))
        {
            day.Date = day.Date!.Value.AddDays(deltaDays);
        }
    }

    private async Task ApplyCoverChangeAsync(Trip trip, UpdateTripRequest request, CancellationToken cancellationToken)
    {
        if (request.ClearCoverAttachment)
        {
            trip.CoverAttachmentId = null;
        }
        else if (request.CoverAttachmentId.HasValue)
        {
            var exists = await db.Attachments.AnyAsync(
                a => a.Id == request.CoverAttachmentId.Value && a.TripId == trip.Id,
                cancellationToken);
            if (!exists)
            {
                throw new ValidationException("Cover attachment does not belong to this trip.");
            }
            trip.CoverAttachmentId = request.CoverAttachmentId.Value;
        }
    }

    public async Task DeleteTripAsync(Guid tripId, Guid userId, CancellationToken cancellationToken = default)
    {
        await auth.EnsureIsOwnerAsync(tripId, userId, cancellationToken);

        var trip = await db.Trips.FirstOrDefaultAsync(t => t.Id == tripId, cancellationToken)
            ?? throw new NotFoundException("Trip not found.");

        var shareTokenList = await db.ShareLinks
            .Where(s => s.TripId == tripId)
            .Select(s => s.Token)
            .ToListAsync(cancellationToken);

        var legIds = await db.TravelLegs
            .AsNoTracking()
            .Where(l => l.TripDay != null && l.TripDay.TripId == tripId)
            .Select(l => l.Id)
            .ToListAsync(cancellationToken);

        await attachmentService.DeleteAttachmentsForTripAsync(tripId, cancellationToken);

        db.Trips.Remove(trip);
        await db.SaveChangesAsync(cancellationToken);

        if (legIds.Count > 0)
        {
            routeQueue?.CancelMany(legIds);
        }

        // The trip's share links go with it; stop their map tiles now, not when the cache expires.
        foreach (var token in shareTokenList)
        {
            shareTokens.RememberInvalid(token);
        }
    }

    public async Task<TripDayDto> CreateDayAsync(
        Guid tripId,
        Guid userId,
        CreateDayRequest request,
        CancellationToken cancellationToken = default)
    {
        await auth.EnsureCanEditAsync(tripId, userId, cancellationToken);

        if (string.IsNullOrWhiteSpace(request.Title))
        {
            throw new ValidationException("Day title is required.");
        }

        var existingDays = await db.TripDays
            .Where(d => d.TripId == tripId)
            .OrderBy(d => d.SortOrder)
            .ToListAsync(cancellationToken);

        var day = new TripDay
        {
            Id = Guid.NewGuid(),
            TripId = tripId,
            Kind = request.Kind,
            Date = request.Date,
            Title = request.Title.Trim()
        };

        var insertIndex = request.InsertAtIndex.HasValue
            ? Math.Clamp(request.InsertAtIndex.Value, 0, existingDays.Count)
            : existingDays.Count;

        existingDays.Insert(insertIndex, day);
        for (var i = 0; i < existingDays.Count; i++)
        {
            existingDays[i].SortOrder = i;
        }

        db.TripDays.Add(day);
        await TouchTripAsync(tripId, cancellationToken);
        await db.SaveChangesAsync(cancellationToken);

        return DtoMapper.ToDto(day, []);
    }

    public async Task<TripDayDto> UpdateDayAsync(
        Guid tripId,
        Guid dayId,
        Guid userId,
        UpdateDayRequest request,
        CancellationToken cancellationToken = default)
    {
        await auth.EnsureCanEditAsync(tripId, userId, cancellationToken);

        var days = await db.TripDays
            .Include(d => d.Stops)
            .Include(d => d.Legs)
            .Where(d => d.TripId == tripId)
            .OrderBy(d => d.SortOrder)
            .ToListAsync(cancellationToken);

        var day = days.FirstOrDefault(d => d.Id == dayId)
            ?? throw new NotFoundException("Day not found.");

        if (request.Kind.HasValue) day.Kind = request.Kind.Value;
        if (request.Date.IsSpecified) day.Date = request.Date.Value;
        if (request.Title is not null)
        {
            if (string.IsNullOrWhiteSpace(request.Title))
            {
                throw new ValidationException("Day title cannot be empty.");
            }
            day.Title = request.Title.Trim();
        }
        if (request.Notes.IsSpecified)
        {
            day.Notes = string.IsNullOrWhiteSpace(request.Notes.Value) ? null : request.Notes.Value;
        }

        if (request.SortOrder.HasValue)
        {
            days.Remove(day);
            var targetIdx = Math.Clamp(request.SortOrder.Value, 0, days.Count);
            days.Insert(targetIdx, day);
            for (var i = 0; i < days.Count; i++)
            {
                days[i].SortOrder = i;
            }
        }

        await TouchTripAsync(tripId, cancellationToken);
        await db.SaveChangesAsync(cancellationToken);

        var attachments = await db.Attachments.AsNoTracking().Where(a => a.TripId == tripId).ToListAsync(cancellationToken);
        return DtoMapper.ToDto(day, attachments);
    }

    public async Task DeleteDayAsync(Guid tripId, Guid dayId, Guid userId, CancellationToken cancellationToken = default)
    {
        await auth.EnsureCanEditAsync(tripId, userId, cancellationToken);

        var days = await db.TripDays
            .Where(d => d.TripId == tripId)
            .OrderBy(d => d.SortOrder)
            .ToListAsync(cancellationToken);

        var day = days.FirstOrDefault(d => d.Id == dayId)
            ?? throw new NotFoundException("Day not found.");

        var stopIds = await db.TripStops
            .AsNoTracking()
            .Where(s => s.TripDayId == dayId)
            .Select(s => s.Id)
            .ToListAsync(cancellationToken);

        var legIds = await db.TravelLegs
            .AsNoTracking()
            .Where(l => l.TripDayId == dayId)
            .Select(l => l.Id)
            .ToListAsync(cancellationToken);

        db.TripDays.Remove(day);
        days.Remove(day);
        for (var i = 0; i < days.Count; i++)
        {
            days[i].SortOrder = i;
        }

        await TouchTripAsync(tripId, cancellationToken);
        await db.SaveChangesAsync(cancellationToken);

        if (legIds.Count > 0)
        {
            routeQueue?.CancelMany(legIds);
        }

        await attachmentService.DeleteAttachmentsForDayAsync(tripId, dayId, stopIds, legIds, cancellationToken);
    }

    public async Task<CategoryDto> CreateCategoryAsync(
        Guid tripId,
        Guid userId,
        CreateCategoryRequest request,
        CancellationToken cancellationToken = default)
    {
        await auth.EnsureCanEditAsync(tripId, userId, cancellationToken);

        if (string.IsNullOrWhiteSpace(request.Name))
        {
            throw new ValidationException("Category name is required.");
        }

        var maxOrder = await db.Categories
            .Where(c => c.TripId == null || c.TripId == tripId)
            .Select(c => (int?)c.SortOrder)
            .MaxAsync(cancellationToken) ?? 0;

        var category = new Category
        {
            Id = Guid.NewGuid(),
            TripId = tripId,
            Name = request.Name.Trim(),
            Icon = string.IsNullOrWhiteSpace(request.Icon) ? "map-pin" : request.Icon.Trim(),
            ColorHex = string.IsNullOrWhiteSpace(request.ColorHex) ? "#1B5E4B" : request.ColorHex.Trim(),
            SortOrder = maxOrder + 1
        };

        db.Categories.Add(category);
        await db.SaveChangesAsync(cancellationToken);
        return DtoMapper.ToDto(category);
    }

    public async Task DeleteCategoryAsync(Guid tripId, Guid categoryId, Guid userId, CancellationToken cancellationToken = default)
    {
        await auth.EnsureCanEditAsync(tripId, userId, cancellationToken);

        var category = await db.Categories
            .FirstOrDefaultAsync(c => c.Id == categoryId && c.TripId == tripId, cancellationToken)
            ?? throw new NotFoundException("Custom category not found.");

        db.Categories.Remove(category);
        await db.SaveChangesAsync(cancellationToken);
    }

    private const int MaxPendingEmailInvitationsPerTrip = 100;

    /// <summary>
    /// Owner invites a person by email. Always stores a pending invitation (whether or not an
    /// account exists for that email) and returns the same shape either way, so the endpoint
    /// neither reveals account existence nor adds anyone without their consent.
    /// Re-inviting the same email updates the pending role.
    /// </summary>
    public async Task<TripEmailInvitationDto> InviteMemberByEmailAsync(
        Guid tripId,
        Guid actingUserId,
        AddMemberRequest request,
        CancellationToken cancellationToken = default)
    {
        await auth.EnsureIsOwnerAsync(tripId, actingUserId, cancellationToken);

        if (!Enum.IsDefined(request.Role) || request.Role == TripRole.Owner)
        {
            throw new ValidationException("New members must be invited as Editor or Viewer.");
        }

        var email = NormalizeEmail(request.Email);
        if (email.Length is 0 or > 320 || !email.Contains('@') || email.Any(char.IsWhiteSpace))
        {
            throw new ValidationException("A valid email address is required.");
        }

        // The Owner can already see the member list, so this does not leak anything new.
        var alreadyMember = await db.TripMembers
            .AsNoTracking()
            .AnyAsync(m => m.TripId == tripId && m.User != null && m.User.Email == email, cancellationToken);
        if (alreadyMember)
        {
            throw new ConflictException("This person is already a member of this trip.");
        }

        var existing = await db.TripEmailInvitations
            .FirstOrDefaultAsync(i => i.TripId == tripId && i.Email == email, cancellationToken);
        if (existing is not null)
        {
            return await RenewInvitationAsync(existing, request.Role, cancellationToken);
        }

        var pendingCount = await db.TripEmailInvitations.CountAsync(i => i.TripId == tripId, cancellationToken);
        if (pendingCount >= MaxPendingEmailInvitationsPerTrip)
        {
            throw new ValidationException($"A trip can have at most {MaxPendingEmailInvitationsPerTrip} pending invitations.");
        }

        return await AddInvitationAsync(
            new TripEmailInvitation
            {
                Id = Guid.NewGuid(),
                TripId = tripId,
                Email = email,
                Role = request.Role,
                InvitedByUserId = actingUserId,
                CreatedAt = DateTimeOffset.UtcNow
            },
            cancellationToken);
    }

    // Re-sending counts as a fresh invitation, so someone who registered since can accept it.
    private async Task<TripEmailInvitationDto> RenewInvitationAsync(
        TripEmailInvitation invitation,
        TripRole role,
        CancellationToken cancellationToken)
    {
        invitation.Role = role;
        invitation.CreatedAt = DateTimeOffset.UtcNow;
        await db.SaveChangesAsync(cancellationToken);
        return ToInvitationDto(invitation);
    }

    private async Task<TripEmailInvitationDto> AddInvitationAsync(
        TripEmailInvitation invitation,
        CancellationToken cancellationToken)
    {
        db.TripEmailInvitations.Add(invitation);

        try
        {
            await db.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateException)
        {
            // A concurrent invite for the same (trip, email) won the unique index: update it instead.
            db.Entry(invitation).State = EntityState.Detached;
            var raced = await db.TripEmailInvitations
                .FirstOrDefaultAsync(i => i.TripId == invitation.TripId && i.Email == invitation.Email, cancellationToken);
            if (raced is null)
            {
                throw;
            }

            return await RenewInvitationAsync(raced, invitation.Role, cancellationToken);
        }

        return ToInvitationDto(invitation);
    }

    public async Task<IReadOnlyList<TripEmailInvitationDto>> ListEmailInvitationsAsync(
        Guid tripId,
        Guid actingUserId,
        CancellationToken cancellationToken = default)
    {
        await auth.EnsureIsOwnerAsync(tripId, actingUserId, cancellationToken);

        var invitations = await db.TripEmailInvitations
            .AsNoTracking()
            .Where(i => i.TripId == tripId)
            .ToListAsync(cancellationToken);

        return invitations
            .OrderByDescending(i => i.CreatedAt)
            .ThenBy(i => i.Email, StringComparer.Ordinal)
            .Select(ToInvitationDto)
            .ToList();
    }

    public async Task RevokeEmailInvitationAsync(
        Guid tripId,
        Guid invitationId,
        Guid actingUserId,
        CancellationToken cancellationToken = default)
    {
        await auth.EnsureIsOwnerAsync(tripId, actingUserId, cancellationToken);

        var invitation = await db.TripEmailInvitations
            .FirstOrDefaultAsync(i => i.Id == invitationId && i.TripId == tripId, cancellationToken)
            ?? throw new NotFoundException("Invitation not found.");

        db.TripEmailInvitations.Remove(invitation);
        await db.SaveChangesAsync(cancellationToken);
    }

    /// <summary>Pending invitations addressed to the calling user's account email.</summary>
    public async Task<IReadOnlyList<MyTripInvitationDto>> ListMyInvitationsAsync(
        Guid userId,
        CancellationToken cancellationToken = default)
    {
        var email = await GetActiveUserEmailAsync(userId, cancellationToken);
        var accountCreatedAt = await GetUserCreatedAtAsync(userId, cancellationToken);

        var rows = await (
            from i in db.TripEmailInvitations.AsNoTracking()
            join t in db.Trips.AsNoTracking() on i.TripId equals t.Id
            join u in db.Users.AsNoTracking() on i.InvitedByUserId equals u.Id into inviters
            from inviter in inviters.DefaultIfEmpty()
            where i.Email == email
                && i.CreatedAt >= accountCreatedAt
                && !db.TripMembers.Any(m => m.TripId == i.TripId && m.UserId == userId)
            select new
            {
                i.Id,
                i.TripId,
                t.Title,
                InviterName = inviter == null ? null : inviter.DisplayName,
                i.Role,
                i.CreatedAt
            })
            .ToListAsync(cancellationToken);

        return rows
            .OrderByDescending(r => r.CreatedAt)
            .Select(r => new MyTripInvitationDto(r.Id, r.TripId, r.Title, r.InviterName ?? string.Empty, r.Role, r.CreatedAt))
            .ToList();
    }

    public async Task<AcceptInviteResponseDto> AcceptMyInvitationAsync(
        Guid invitationId,
        Guid userId,
        CancellationToken cancellationToken = default)
    {
        var email = await GetActiveUserEmailAsync(userId, cancellationToken);
        var accountCreatedAt = await GetUserCreatedAtAsync(userId, cancellationToken);

        await using var tx = await db.BeginSerializableTransactionAsync(cancellationToken);

        // Invitations addressed to other emails are indistinguishable from missing ones.
        // Only accounts that already existed when the invitation was sent may accept it: emails are
        // not verified on self-registration, so a later sign-up with the invited address could be anyone.
        var invitation = await db.TripEmailInvitations
            .FirstOrDefaultAsync(i => i.Id == invitationId && i.Email == email && i.CreatedAt >= accountCreatedAt, cancellationToken)
            ?? throw new NotFoundException("Invitation not found.");

        if (!Enum.IsDefined(invitation.Role) || invitation.Role == TripRole.Owner)
        {
            throw new ValidationException("Invitation has an invalid role.");
        }

        // Someone who is already a member (e.g. joined via a link) keeps the role the Owner gave them;
        // a leftover email invitation must not raise it.
        var alreadyMember = await db.TripMembers
            .AnyAsync(m => m.TripId == invitation.TripId && m.UserId == userId, cancellationToken);
        if (!alreadyMember)
        {
            db.TripMembers.Add(new TripMember
            {
                TripId = invitation.TripId,
                UserId = userId,
                Role = invitation.Role,
                JournalState = await JournalChapterMoves.InitialStateAsync(
                    db, invitation.TripId, invitation.Role, cancellationToken),
                AddedAt = DateTimeOffset.UtcNow
            });
        }

        db.TripEmailInvitations.Remove(invitation);
        try
        {
            await db.SaveChangesAsync(cancellationToken);
            await tx.CommitAsync(cancellationToken);
        }
        catch (Exception ex) when (GroupPackingService.IsRetryableConcurrencyException(ex))
        {
            throw new ConflictException("This invitation was changed at the same time. Reload and try again.");
        }

        return new AcceptInviteResponseDto(invitation.TripId);
    }

    public async Task DeclineMyInvitationAsync(
        Guid invitationId,
        Guid userId,
        CancellationToken cancellationToken = default)
    {
        var email = await GetActiveUserEmailAsync(userId, cancellationToken);

        var invitation = await db.TripEmailInvitations
            .FirstOrDefaultAsync(i => i.Id == invitationId && i.Email == email, cancellationToken)
            ?? throw new NotFoundException("Invitation not found.");

        db.TripEmailInvitations.Remove(invitation);
        await db.SaveChangesAsync(cancellationToken);
    }

    /// <summary>A pending email invitation stops meaning anything once its addressee joins or leaves by another route.</summary>
    private async Task DeleteEmailInvitationsForUserAsync(Guid tripId, Guid userId, CancellationToken cancellationToken)
    {
        var email = await db.Users.AsNoTracking()
            .Where(u => u.Id == userId)
            .Select(u => u.Email)
            .FirstOrDefaultAsync(cancellationToken);
        if (string.IsNullOrEmpty(email))
        {
            return;
        }

        var normalized = NormalizeEmail(email);
        await db.TripEmailInvitations
            .Where(i => i.TripId == tripId && i.Email == normalized)
            .ExecuteDeleteAsync(cancellationToken);
    }

    private async Task<DateTimeOffset> GetUserCreatedAtAsync(Guid userId, CancellationToken cancellationToken) =>
        await db.Users
            .AsNoTracking()
            .Where(u => u.Id == userId)
            .Select(u => u.CreatedAt)
            .FirstAsync(cancellationToken);

    private async Task<string> GetActiveUserEmailAsync(Guid userId, CancellationToken cancellationToken)
    {
        var email = await db.Users
            .AsNoTracking()
            .Where(u => u.Id == userId && u.IsActive)
            .Select(u => u.Email)
            .FirstOrDefaultAsync(cancellationToken)
            ?? throw new ForbiddenException("Account is not active.");
        return NormalizeEmail(email);
    }

    private static string NormalizeEmail(string? email) =>
        (email ?? string.Empty).Trim().ToLowerInvariant();

    private static TripEmailInvitationDto ToInvitationDto(TripEmailInvitation invitation) =>
        new(invitation.Id, invitation.Email, invitation.Role, invitation.CreatedAt);

    public async Task<MemberDto> UpdateMemberRoleAsync(
        Guid tripId,
        Guid targetUserId,
        Guid actingUserId,
        UpdateMemberRequest request,
        CancellationToken cancellationToken = default)
    {
        await auth.EnsureIsOwnerAsync(tripId, actingUserId, cancellationToken);

        if (!Enum.IsDefined(request.Role))
        {
            throw new ValidationException("Invalid trip role.");
        }

        var (member, revokedLinks) = await JournalChapterMoves.RunAsync(
            db,
            () => ChangeRoleAsync(tripId, targetUserId, actingUserId, request.Role, cancellationToken),
            cancellationToken,
            // Only a demotion to Viewer can take someone out of the shared chapter and copy it.
            copiesSharedOfTrip: request.Role == TripRole.Viewer ? tripId : null);
        revokedLinks?.Publish();

        return DtoMapper.ToDto(member);
    }

    private async Task<(TripMember Member, RevokedShareLinks? RevokedLinks)> ChangeRoleAsync(
        Guid tripId,
        Guid targetUserId,
        Guid actingUserId,
        TripRole role,
        CancellationToken cancellationToken)
    {
        var members = await db.TripMembers
            .Include(m => m.User)
            .Where(m => m.TripId == tripId)
            .ToListAsync(cancellationToken);

        var member = members.FirstOrDefault(m => m.UserId == targetUserId)
            ?? throw new NotFoundException("Trip member not found.");

        if (member.Role == TripRole.Owner && role != TripRole.Owner && members.Count(m => m.Role == TripRole.Owner) <= 1)
        {
            throw new ValidationException("A trip must have at least one Owner.");
        }

        var wasDemotedToViewer = member.Role > TripRole.Viewer && role == TripRole.Viewer;
        var leftOwnerRole = member.Role == TripRole.Owner && role != TripRole.Owner;
        var previousRole = member.Role;
        member.Role = role;
        await JournalChapterMoves.ApplyRoleChangeAsync(
            db, member, previousRole, actingUserId, DateTimeOffset.UtcNow, cancellationToken);

        RevokedShareLinks? revokedLinks = null;
        if (wasDemotedToViewer)
        {
            revokedLinks = await MarkMemberShareLinksRevokedAsync(
                tripId,
                targetUserId,
                DateTimeOffset.UtcNow,
                cancellationToken);
        }
        else if (leftOwnerRole)
        {
            revokedLinks = await MarkMemberShareLinksRevokedAsync(
                tripId,
                targetUserId,
                DateTimeOffset.UtcNow,
                cancellationToken,
                ownerJournalLinksOnly: true);
            await DropJournalFromFullTripLinksAsync(tripId, targetUserId, cancellationToken);
        }

        await db.SaveChangesAsync(cancellationToken);
        return (member, revokedLinks);
    }

    public async Task RemoveMemberAsync(
        Guid tripId,
        Guid targetUserId,
        Guid actingUserId,
        CancellationToken cancellationToken = default)
    {
        await auth.EnsureIsOwnerAsync(tripId, actingUserId, cancellationToken);

        await using var tx = await db.BeginSerializableTransactionAsync(cancellationToken);

        var members = await db.TripMembers
            .Where(m => m.TripId == tripId)
            .ToListAsync(cancellationToken);
        var member = members.FirstOrDefault(m => m.UserId == targetUserId)
            ?? throw new NotFoundException("Trip member not found.");

        if (member.Role == TripRole.Owner && members.Count(m => m.Role == TripRole.Owner) <= 1)
        {
            throw new ValidationException("Cannot remove the last Owner of a trip.");
        }

        var now = DateTimeOffset.UtcNow;
        var revokedLinks = await MarkMemberShareLinksRevokedAsync(tripId, targetUserId, now, cancellationToken);

        db.TripMembers.Remove(member);
        await db.SaveChangesAsync(cancellationToken);
        await DeleteEmailInvitationsForUserAsync(tripId, targetUserId, cancellationToken);

        await db.GroupPackingItems
            .Where(g => g.TripId == tripId && g.BroughtByUserId == targetUserId)
            .ExecuteUpdateAsync(s => s
                .SetProperty(g => g.BroughtByUserId, (Guid?)null)
                .SetProperty(g => g.BagId, (Guid?)null)
                .SetProperty(g => g.UpdatedAt, now),
                cancellationToken);

        await tx.CommitAsync(cancellationToken);
        revokedLinks.Publish();
    }

    public async Task LeaveTripAsync(
        Guid tripId,
        Guid userId,
        CancellationToken cancellationToken = default)
    {
        await auth.EnsureCanReadAsync(tripId, userId, cancellationToken);

        await using var tx = await db.BeginSerializableTransactionAsync(cancellationToken);

        var members = await db.TripMembers
            .Where(m => m.TripId == tripId)
            .ToListAsync(cancellationToken);

        var member = members.FirstOrDefault(m => m.UserId == userId)
            ?? throw new NotFoundException("Trip member not found.");

        if (member.Role == TripRole.Owner && members.Count(m => m.Role == TripRole.Owner) <= 1)
        {
            throw new ValidationException("Cannot leave a trip as its sole Owner.");
        }

        var now = DateTimeOffset.UtcNow;
        var revokedLinks = await MarkMemberShareLinksRevokedAsync(tripId, userId, now, cancellationToken);

        db.TripMembers.Remove(member);
        await db.SaveChangesAsync(cancellationToken);
        await DeleteEmailInvitationsForUserAsync(tripId, userId, cancellationToken);

        await db.GroupPackingItems
            .Where(g => g.TripId == tripId && g.BroughtByUserId == userId)
            .ExecuteUpdateAsync(s => s
                .SetProperty(g => g.BroughtByUserId, (Guid?)null)
                .SetProperty(g => g.BagId, (Guid?)null)
                .SetProperty(g => g.UpdatedAt, now),
                cancellationToken);

        await tx.CommitAsync(cancellationToken);
        revokedLinks.Publish();
    }

    private async Task DropJournalFromFullTripLinksAsync(Guid tripId, Guid memberUserId, CancellationToken cancellationToken)
    {
        var links = await db.ShareLinks
            .Where(s => s.TripId == tripId && s.CreatedByUserId == memberUserId && s.RevokedAt == null
                && s.ScopeType == ShareScopeType.FullTrip && s.IncludeJournal)
            .ToListAsync(cancellationToken);
        foreach (var link in links)
        {
            link.IncludeJournal = false;
        }
    }

    private async Task<RevokedShareLinks> MarkMemberShareLinksRevokedAsync(
        Guid tripId,
        Guid memberUserId,
        DateTimeOffset now,
        CancellationToken cancellationToken,
        bool ownerJournalLinksOnly = false)
    {
        var query = db.ShareLinks
            .Where(s => s.TripId == tripId && s.CreatedByUserId == memberUserId && s.RevokedAt == null);
        if (ownerJournalLinksOnly)
        {
            query = query.Where(s => s.ScopeType == ShareScopeType.Journal && s.JournalChapterId == null);
        }

        return await ShareLinkRevoker.MarkAsync(query, shareTokens, now, cancellationToken);
    }

    public async Task<IReadOnlyList<InviteResponseDto>> ListInvitesAsync(
        Guid tripId,
        Guid actingUserId,
        string baseOrigin,
        CancellationToken cancellationToken = default)
    {
        await auth.EnsureIsOwnerAsync(tripId, actingUserId, cancellationToken);

        var now = DateTimeOffset.UtcNow;
        var trimmedOrigin = baseOrigin.TrimEnd('/');
        var invites = await db.TripInvites
            .AsNoTracking()
            .Where(i => i.TripId == tripId && i.UsedAt == null)
            .ToListAsync(cancellationToken);

        return invites
            .Where(i => i.ExpiresAt > now)
            .OrderByDescending(i => i.CreatedAt)
            .Select(i => new InviteResponseDto(
                i.Token,
                $"{trimmedOrigin}/invite/{i.Token}",
                i.Role,
                i.ExpiresAt,
                i.Id,
                i.CreatedAt))
            .ToList();
    }

    public async Task<InviteResponseDto> CreateInviteAsync(
        Guid tripId,
        Guid actingUserId,
        CreateInviteRequest request,
        string baseOrigin,
        CancellationToken cancellationToken = default)
    {
        await auth.EnsureIsOwnerAsync(tripId, actingUserId, cancellationToken);

        if (!Enum.IsDefined(request.Role) || request.Role == TripRole.Owner)
        {
            throw new ValidationException("Invites can only grant Editor or Viewer roles.");
        }

        var hours = Math.Clamp(request.ExpiresInHours ?? 72, 1, 720);
        var token = tokenGenerator.GenerateUrlSafeToken(32);
        var now = DateTimeOffset.UtcNow;
        var expiresAt = now.AddHours(hours);
        var id = Guid.NewGuid();

        db.TripInvites.Add(new TripInvite
        {
            Id = id,
            TripId = tripId,
            Token = token,
            Role = request.Role,
            ExpiresAt = expiresAt,
            CreatedByUserId = actingUserId,
            CreatedAt = now
        });

        await db.SaveChangesAsync(cancellationToken);
        var inviteUrl = $"{baseOrigin.TrimEnd('/')}/invite/{token}";
        return new InviteResponseDto(token, inviteUrl, request.Role, expiresAt, id, now);
    }

    public async Task RevokeInviteAsync(
        Guid tripId,
        Guid inviteId,
        Guid actingUserId,
        CancellationToken cancellationToken = default)
    {
        await auth.EnsureIsOwnerAsync(tripId, actingUserId, cancellationToken);

        var invite = await db.TripInvites
            .FirstOrDefaultAsync(i => i.Id == inviteId && i.TripId == tripId, cancellationToken)
            ?? throw new NotFoundException("Invite link not found.");

        db.TripInvites.Remove(invite);
        await db.SaveChangesAsync(cancellationToken);
    }

    public async Task<InvitePreviewDto> GetInvitePreviewAsync(
        string token,
        CancellationToken cancellationToken = default)
    {
        var invite = await db.TripInvites
            .AsNoTracking()
            .FirstOrDefaultAsync(i => i.Token == token, cancellationToken)
            ?? throw new NotFoundException("Invite link not found.");

        if (invite.UsedAt.HasValue || invite.ExpiresAt <= DateTimeOffset.UtcNow)
        {
            throw new NotFoundException("Invite link has expired or already been used.");
        }

        var tripTitle = await db.Trips
            .AsNoTracking()
            .Where(t => t.Id == invite.TripId)
            .Select(t => t.Title)
            .FirstOrDefaultAsync(cancellationToken)
            ?? throw new NotFoundException("Trip not found.");

        return new InvitePreviewDto(invite.TripId, tripTitle, invite.Role, invite.ExpiresAt);
    }

    public Task<AcceptInviteResponseDto> AcceptInviteAsync(
        string token,
        Guid userId,
        CancellationToken cancellationToken = default)
    {
        // Joining only ever raises a role, so it never copies the shared chapter.
        return JournalChapterMoves.RunAsync(
            db,
            () => ApplyInviteAsync(token, userId, cancellationToken),
            cancellationToken);
    }

    private async Task<AcceptInviteResponseDto> ApplyInviteAsync(
        string token,
        Guid userId,
        CancellationToken cancellationToken)
    {
        var invite = await db.TripInvites.FirstOrDefaultAsync(i => i.Token == token, cancellationToken)
            ?? throw new NotFoundException("Invite link not found.");

        if (invite.UsedAt.HasValue || invite.ExpiresAt <= DateTimeOffset.UtcNow)
        {
            throw new ValidationException("Invite link has expired or already been used.");
        }

        if (!Enum.IsDefined(invite.Role) || invite.Role == TripRole.Owner)
        {
            throw new ValidationException("Invite link has an invalid role.");
        }

        var existing = await db.TripMembers
            .FirstOrDefaultAsync(m => m.TripId == invite.TripId && m.UserId == userId, cancellationToken);

        // If user already has equal or higher access (e.g., owner opening their own invite),
        // don't burn the single-use invite token for the intended collaborator.
        if (existing is not null && existing.Role >= invite.Role)
        {
            return new AcceptInviteResponseDto(invite.TripId);
        }

        if (existing is null)
        {
            db.TripMembers.Add(new TripMember
            {
                TripId = invite.TripId,
                UserId = userId,
                Role = invite.Role,
                JournalState = await JournalChapterMoves.InitialStateAsync(db, invite.TripId, invite.Role, cancellationToken),
                AddedAt = DateTimeOffset.UtcNow
            });
        }
        else
        {
            var previousRole = existing.Role;
            existing.Role = invite.Role;
            await JournalChapterMoves.ApplyRoleChangeAsync(
                db, existing, previousRole, userId, DateTimeOffset.UtcNow, cancellationToken);
        }

        invite.UsedAt = DateTimeOffset.UtcNow;
        await db.SaveChangesAsync(cancellationToken);
        await DeleteEmailInvitationsForUserAsync(invite.TripId, userId, cancellationToken);
        return new AcceptInviteResponseDto(invite.TripId);
    }

    internal async Task<TripDetailDto> LoadTripDetailAsync(Guid tripId, TripRole role, CancellationToken cancellationToken)
    {
        var trip = await db.Trips
            .AsNoTracking()
            .Include(t => t.Days)
                .ThenInclude(d => d.Stops)
            .Include(t => t.Days)
                .ThenInclude(d => d.Legs)
            .Include(t => t.Attachments)
            .Include(t => t.Members)
                .ThenInclude(m => m.User)
            .FirstOrDefaultAsync(t => t.Id == tripId, cancellationToken)
            ?? throw new NotFoundException("Trip not found.");

        var categories = await db.Categories
            .AsNoTracking()
            .Where(c => c.TripId == null || c.TripId == tripId)
            .OrderBy(c => c.SortOrder)
            .Select(c => DtoMapper.ToDto(c))
            .ToListAsync(cancellationToken);

        var allAttachments = trip.Attachments.ToList();
        var days = trip.Days
            .OrderBy(d => d.SortOrder)
            .Select(d => DtoMapper.ToDto(d, allAttachments))
            .ToList();

        var tripAttachments = allAttachments
            .Where(a => a.OwnerType == AttachmentOwnerType.Trip)
            .Select(DtoMapper.ToDto)
            .ToList();

        var members = trip.Members
            .OrderByDescending(m => m.Role)
            .ThenBy(m => m.AddedAt)
            .Select(DtoMapper.ToDto)
            .ToList();

        return new TripDetailDto(
            trip.Id,
            trip.Title,
            trip.Description,
            trip.StartDate,
            trip.EndDate,
            trip.CoverAttachmentId,
            trip.GeneralNotes,
            role,
            trip.RowVersion,
            categories,
            days,
            tripAttachments,
            members);
    }

    private async Task TouchTripAsync(Guid tripId, CancellationToken cancellationToken)
    {
        var trip = await db.Trips.FirstOrDefaultAsync(t => t.Id == tripId, cancellationToken);
        if (trip is not null)
        {
            trip.UpdatedAt = DateTimeOffset.UtcNow;
            trip.RowVersion++;
        }
    }
}
