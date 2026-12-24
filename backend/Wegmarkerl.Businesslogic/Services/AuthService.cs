using System.Data;
using Microsoft.EntityFrameworkCore;
using Wegmarkerl.Businesslogic.Helpers;
using Wegmarkerl.Businesslogic.Interfaces;
using Wegmarkerl.Businesslogic.Security;
using Wegmarkerl.DataAccess.Interfaces;
using Wegmarkerl.Entities;
using Wegmarkerl.Entities.DTOs;
using Wegmarkerl.Entities.Enums;

namespace Wegmarkerl.Businesslogic.Services;

public sealed class AuthService(
    IWegmarkerlDbContext db,
    ISettingsStore settingsStore,
    IPasswordHasher passwordHasher,
    ITokenGenerator tokenGenerator,
    IFileStorage fileStorage,
    SetupTokenProvider setupTokens,
    ShareTokenCache? shareTokenCache = null,
    LoginThrottle? loginThrottle = null,
    SingleUserOptions? singleUser = null)
{
    private const int MaxPasswordLength = 128;
    private const string DummyPasswordHash = "v1.600000.AAAAAAAAAAAAAAAAAAAAAA==.AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=";

    private static readonly SemaphoreSlim BootstrapLock = new(1, 1);

    public async Task<AuthStatusDto> GetStatusAsync(CancellationToken cancellationToken = default)
    {
        var hasUsers = await db.Users.AnyAsync(cancellationToken);
        var settings = await settingsStore.GetAsync(cancellationToken);
        return new AuthStatusDto(
            hasUsers,
            settings.AllowLocalRegistration,
            settings.OidcEnabled,
            settings.OidcDisplayName,
            singleUser is not null);
    }

    public async Task<User> RegisterAsync(RegisterRequest request, CancellationToken cancellationToken = default)
    {
        var email = NormalizeEmail(request.Email);
        var displayName = request.DisplayName?.Trim() ?? string.Empty;

        if (string.IsNullOrWhiteSpace(email) || !email.Contains('@'))
        {
            throw new ValidationException("A valid email address is required.");
        }
        if (string.IsNullOrWhiteSpace(displayName))
        {
            throw new ValidationException("Display name is required.");
        }
        if (string.IsNullOrEmpty(request.Password) || request.Password.Length < 8)
        {
            throw new ValidationException("Password must be at least 8 characters long.");
        }
        if (request.Password.Length > MaxPasswordLength)
        {
            throw new ValidationException($"Password must be at most {MaxPasswordLength} characters long.");
        }

        await BootstrapLock.WaitAsync(cancellationToken);
        try
        {
            await using var tx = await db.BeginSerializableTransactionAsync(cancellationToken);

            var hasUsers = await db.Users.AnyAsync(cancellationToken);
            if (!hasUsers && !setupTokens.Matches(request.SetupToken))
            {
                throw new ForbiddenException(
                    "Creating the first admin account requires the setup token. Find it in the server log or set WEGMARKERL_SETUP_TOKEN.");
            }

            Guid? registeredViaInviteId = null;
            if (hasUsers)
            {
                var settings = await settingsStore.GetAsync(cancellationToken);
                if (!settings.AllowLocalRegistration)
                {
                    var inviteToken = request.InviteToken?.Trim();
                    var invite = string.IsNullOrWhiteSpace(inviteToken)
                        ? null
                        : await db.TripInvites
                            .AsNoTracking()
                            .FirstOrDefaultAsync(i => i.Token == inviteToken && i.UsedAt == null, cancellationToken);

                    var hasValidInvite = invite is not null && invite.ExpiresAt > DateTimeOffset.UtcNow;
                    if (hasValidInvite)
                    {
                        var inviterIsActiveAdmin = await db.Users
                            .AsNoTracking()
                            .AnyAsync(u => u.Id == invite!.CreatedByUserId && u.IsActive && u.Role == UserRole.Admin, cancellationToken);
                        var inviteAlreadyUsedForRegistration = await db.Users
                            .AsNoTracking()
                            .AnyAsync(u => u.RegisteredViaInviteId == invite!.Id, cancellationToken);

                        hasValidInvite = inviterIsActiveAdmin && !inviteAlreadyUsedForRegistration;
                    }

                    if (!hasValidInvite)
                    {
                        throw new ForbiddenException("Local registration is currently disabled.");
                    }

                    registeredViaInviteId = invite!.Id;
                }
            }

            var exists = await db.Users.AnyAsync(u => u.Email == email, cancellationToken);
            if (exists)
            {
                throw new ConflictException("An account with this email already exists.");
            }

            var isFirstUser = !hasUsers;
            var user = new User
            {
                Id = Guid.NewGuid(),
                Email = email,
                DisplayName = displayName,
                PasswordHash = passwordHasher.HashPassword(request.Password),
                Role = isFirstUser ? UserRole.Admin : UserRole.User,
                IsBootstrapAdmin = isFirstUser,
                Locale = "en",
                IsActive = true,
                SecurityStamp = Guid.NewGuid().ToString("N"),
                RegisteredViaInviteId = registeredViaInviteId,
                CreatedAt = DateTimeOffset.UtcNow
            };

            db.Users.Add(user);
            await db.SaveChangesAsync(cancellationToken);
            await tx.CommitAsync(cancellationToken);
            return user;
        }
        finally
        {
            BootstrapLock.Release();
        }
    }

    public async Task<User> LoginAsync(LoginRequest request, CancellationToken cancellationToken = default, string? clientKey = null)
    {
        var password = request.Password ?? string.Empty;
        if (password.Length > MaxPasswordLength)
        {
            throw new ValidationException($"Password must be at most {MaxPasswordLength} characters long.");
        }

        var email = NormalizeEmail(request.Email);
        if (loginThrottle?.IsLockedOut(email, clientKey) == true)
        {
            throw new TooManyRequestsException("Too many failed login attempts. Please try again later.");
        }

        var user = await db.Users.FirstOrDefaultAsync(u => u.Email == email, cancellationToken);

        var hashToVerify = string.IsNullOrEmpty(user?.PasswordHash) ? DummyPasswordHash : user.PasswordHash;
        var passwordValid = passwordHasher.VerifyPassword(password, hashToVerify);

        if (user is null || string.IsNullOrEmpty(user.PasswordHash) || !passwordValid || !user.IsActive)
        {
            loginThrottle?.RegisterFailure(email, clientKey);
            throw new UnauthorizedException("Invalid email or password.");
        }

        loginThrottle?.Reset(email, clientKey);
        return user;
    }

    public async Task InvalidateSessionsAsync(Guid userId, CancellationToken cancellationToken = default)
    {
        var newStamp = Guid.NewGuid().ToString("N");
        await db.Users
            .Where(u => u.Id == userId)
            .ExecuteUpdateAsync(s => s.SetProperty(u => u.SecurityStamp, newStamp), cancellationToken);
    }

    public async Task<User> GetUserByIdAsync(Guid userId, CancellationToken cancellationToken = default)
    {
        var user = await db.Users.FirstOrDefaultAsync(u => u.Id == userId, cancellationToken)
            ?? throw new UnauthorizedException("User not found.");

        if (!user.IsActive)
        {
            throw new ForbiddenException("This account is disabled.");
        }

        return user;
    }

    public async Task<User> UpdateMeAsync(Guid userId, UpdateMeRequest request, CancellationToken cancellationToken = default)
    {
        var user = await GetUserByIdAsync(userId, cancellationToken);

        if (!string.IsNullOrWhiteSpace(request.DisplayName))
        {
            user.DisplayName = request.DisplayName.Trim();
        }

        if (!string.IsNullOrWhiteSpace(request.Locale))
        {
            var locale = request.Locale.Trim().ToLowerInvariant();
            if (locale is not ("en" or "de"))
            {
                throw new ValidationException("Locale must be 'en' or 'de'.");
            }
            user.Locale = locale;
        }

        await db.SaveChangesAsync(cancellationToken);
        return user;
    }

    public async Task ResetPasswordAsync(ResetPasswordRequest request, CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(request.Token))
        {
            throw new ValidationException("Reset token is required.");
        }
        if (string.IsNullOrEmpty(request.NewPassword) || request.NewPassword.Length < 8)
        {
            throw new ValidationException("Password must be at least 8 characters long.");
        }
        if (request.NewPassword.Length > MaxPasswordLength)
        {
            throw new ValidationException($"Password must be at most {MaxPasswordLength} characters long.");
        }

        var tokenHash = tokenGenerator.HashToken(request.Token);
        var now = DateTimeOffset.UtcNow;

        await using var tx = await db.BeginSerializableTransactionAsync(cancellationToken);

        var record = await db.PasswordResetTokens
            .Include(t => t.User)
            .FirstOrDefaultAsync(t => t.TokenHash == tokenHash, cancellationToken)
            ?? throw new ValidationException("Invalid or expired password reset token.");

        if (record.UsedAt.HasValue || record.ExpiresAt <= now || record.User is null || !record.User.IsActive)
        {
            throw new ValidationException("Invalid or expired password reset token.");
        }

        var claimed = await db.PasswordResetTokens
            .Where(t => t.Id == record.Id && t.UsedAt == null)
            .ExecuteUpdateAsync(s => s.SetProperty(t => t.UsedAt, now), cancellationToken);

        if (claimed != 1)
        {
            throw new ValidationException("Invalid or expired password reset token.");
        }

        await db.PasswordResetTokens
            .Where(t => t.UserId == record.UserId && t.UsedAt == null)
            .ExecuteUpdateAsync(s => s.SetProperty(t => t.UsedAt, now), cancellationToken);

        record.User.PasswordHash = passwordHasher.HashPassword(request.NewPassword);
        record.User.SecurityStamp = Guid.NewGuid().ToString("N");
        await db.SaveChangesAsync(cancellationToken);
        await tx.CommitAsync(cancellationToken);
    }

    public async Task<User> ChangePasswordAsync(
        Guid userId,
        ChangePasswordRequest request,
        CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrEmpty(request.NewPassword) || request.NewPassword.Length < 8)
        {
            throw new ValidationException("Password must be at least 8 characters long.");
        }
        if (request.NewPassword.Length > MaxPasswordLength || (request.CurrentPassword?.Length ?? 0) > MaxPasswordLength)
        {
            throw new ValidationException($"Password must be at most {MaxPasswordLength} characters long.");
        }

        var user = await db.Users.FirstOrDefaultAsync(u => u.Id == userId, cancellationToken)
            ?? throw new UnauthorizedException("User not found.");

        if (!user.IsActive)
        {
            throw new ForbiddenException("This account is disabled.");
        }

        if (!string.IsNullOrEmpty(user.PasswordHash))
        {
            if (string.IsNullOrEmpty(request.CurrentPassword) ||
                !passwordHasher.VerifyPassword(request.CurrentPassword, user.PasswordHash))
            {
                throw new ValidationException("Current password is incorrect.");
            }
        }

        user.PasswordHash = passwordHasher.HashPassword(request.NewPassword);
        user.SecurityStamp = Guid.NewGuid().ToString("N");
        var now = DateTimeOffset.UtcNow;
        await db.PasswordResetTokens
            .Where(t => t.UserId == user.Id && t.UsedAt == null)
            .ExecuteUpdateAsync(s => s.SetProperty(t => t.UsedAt, now), cancellationToken);
        await db.SaveChangesAsync(cancellationToken);
        return user;
    }

    public async Task<IReadOnlyList<AdminUserDto>> ListUsersAsync(CancellationToken cancellationToken = default)
    {
        return await db.Users
            .AsNoTracking()
            .OrderBy(u => u.CreatedAt)
            .Select(u => new AdminUserDto(u.Id, u.Email, u.DisplayName, u.Role, u.IsActive, u.CreatedAt))
            .ToListAsync(cancellationToken);
    }

    public async Task<AdminUserDto> CreateUserByAdminAsync(
        CreateAdminUserRequest request,
        CancellationToken cancellationToken = default)
    {
        var email = NormalizeEmail(request.Email);
        var displayName = request.DisplayName?.Trim() ?? string.Empty;

        if (string.IsNullOrWhiteSpace(email) || !email.Contains('@'))
        {
            throw new ValidationException("A valid email address is required.");
        }
        if (string.IsNullOrWhiteSpace(displayName))
        {
            throw new ValidationException("Display name is required.");
        }
        if (string.IsNullOrEmpty(request.Password) || request.Password.Length < 8)
        {
            throw new ValidationException("Password must be at least 8 characters long.");
        }
        if (request.Password.Length > MaxPasswordLength)
        {
            throw new ValidationException($"Password must be at most {MaxPasswordLength} characters long.");
        }

        var exists = await db.Users.AnyAsync(u => u.Email == email, cancellationToken);
        if (exists)
        {
            throw new ConflictException("An account with this email already exists.");
        }

        var user = new User
        {
            Id = Guid.NewGuid(),
            Email = email,
            DisplayName = displayName,
            PasswordHash = passwordHasher.HashPassword(request.Password),
            Role = request.Role,
            IsBootstrapAdmin = false,
            Locale = "en",
            IsActive = true,
            CreatedAt = DateTimeOffset.UtcNow
        };

        db.Users.Add(user);
        await db.SaveChangesAsync(cancellationToken);
        return new AdminUserDto(user.Id, user.Email, user.DisplayName, user.Role, user.IsActive, user.CreatedAt);
    }

    public async Task<AdminUserDto> UpdateUserByAdminAsync(
        Guid targetUserId,
        Guid actingAdminId,
        UpdateAdminUserRequest request,
        CancellationToken cancellationToken = default)
    {
        if (request.Role.HasValue && !Enum.IsDefined(request.Role.Value))
        {
            throw new ValidationException("Invalid user role.");
        }

        await using var tx = await db.BeginSerializableTransactionAsync(cancellationToken);

        var user = await db.Users.FirstOrDefaultAsync(u => u.Id == targetUserId, cancellationToken)
            ?? throw new NotFoundException("User not found.");

        if (targetUserId == actingAdminId && (request.IsActive == false || request.Role == UserRole.User))
        {
            throw new ValidationException("You cannot demote or deactivate your own admin account.");
        }

        var originalRole = user.Role;
        var originalIsActive = user.IsActive;
        var nextRole = request.Role ?? user.Role;
        var nextIsActive = request.IsActive ?? user.IsActive;

        if (originalRole == UserRole.Admin && originalIsActive && (nextRole != UserRole.Admin || !nextIsActive))
        {
            var otherActiveAdmins = await db.Users.CountAsync(
                u => u.Id != targetUserId && u.Role == UserRole.Admin && u.IsActive,
                cancellationToken);
            if (otherActiveAdmins == 0)
            {
                throw new ValidationException("Cannot demote or deactivate the last active admin account.");
            }
        }

        if (request.Email is not null)
        {
            var normalized = NormalizeEmail(request.Email);
            if (string.IsNullOrWhiteSpace(normalized) || !normalized.Contains('@'))
            {
                throw new ValidationException("A valid email address is required.");
            }
            if (!string.Equals(normalized, user.Email, StringComparison.Ordinal))
            {
                var taken = await db.Users.AnyAsync(u => u.Email == normalized && u.Id != targetUserId, cancellationToken);
                if (taken)
                {
                    throw new ConflictException("An account with this email already exists.");
                }
                user.Email = normalized;
            }
        }

        if (request.DisplayName is not null)
        {
            var trimmed = request.DisplayName.Trim();
            if (string.IsNullOrWhiteSpace(trimmed))
            {
                throw new ValidationException("Display name is required.");
            }
            user.DisplayName = trimmed;
        }

        var passwordChanged = false;
        if (!string.IsNullOrEmpty(request.NewPassword))
        {
            if (request.NewPassword.Length < 8)
            {
                throw new ValidationException("Password must be at least 8 characters long.");
            }
            if (request.NewPassword.Length > MaxPasswordLength)
            {
                throw new ValidationException($"Password must be at most {MaxPasswordLength} characters long.");
            }
            user.PasswordHash = passwordHasher.HashPassword(request.NewPassword);
            passwordChanged = true;
        }

        if (request.Role.HasValue)
        {
            user.Role = request.Role.Value;
        }
        if (request.IsActive.HasValue)
        {
            user.IsActive = request.IsActive.Value;
        }

        var roleChanged = user.Role != originalRole;
        var activeChanged = user.IsActive != originalIsActive;

        if (passwordChanged || roleChanged || activeChanged)
        {
            user.SecurityStamp = Guid.NewGuid().ToString("N");
        }

        if (passwordChanged || !user.IsActive)
        {
            var now = DateTimeOffset.UtcNow;
            await db.PasswordResetTokens
                .Where(t => t.UserId == user.Id && t.UsedAt == null)
                .ExecuteUpdateAsync(s => s.SetProperty(t => t.UsedAt, now), cancellationToken);
        }

        await db.SaveChangesAsync(cancellationToken);
        await tx.CommitAsync(cancellationToken);
        return new AdminUserDto(user.Id, user.Email, user.DisplayName, user.Role, user.IsActive, user.CreatedAt);
    }

    public async Task DeleteUserByAdminAsync(
        Guid targetUserId,
        Guid actingAdminId,
        CancellationToken cancellationToken = default)
    {
        if (targetUserId == actingAdminId)
        {
            throw new ValidationException("You cannot delete your own account.");
        }

        var (storageKeysToDelete, shareTokensToInvalidate) = await JournalChapterMoves.RunAsync(
            db,
            () => RemoveUserAsync(targetUserId, actingAdminId, cancellationToken),
            cancellationToken);

        foreach (var token in shareTokensToInvalidate)
        {
            shareTokenCache?.RememberInvalid(token);
        }

        foreach (var key in storageKeysToDelete)
        {
            try
            {
                await fileStorage.DeleteAsync(key, cancellationToken);
            }
            catch
            {
                // Best-effort cleanup after DB commit so one missing file does not abort remaining deletions.
            }
        }
    }

    private async Task<(List<string> StorageKeys, List<string> ShareTokens)> RemoveUserAsync(
        Guid targetUserId,
        Guid actingAdminId,
        CancellationToken cancellationToken)
    {
        var storageKeysToDelete = new List<string>();
        var shareTokensToInvalidate = new List<string>();

        var user = await db.Users.FirstOrDefaultAsync(u => u.Id == targetUserId, cancellationToken)
            ?? throw new NotFoundException("User not found.");

        if (user.Role == UserRole.Admin && user.IsActive)
        {
            var otherActiveAdmins = await db.Users.CountAsync(
                u => u.Id != targetUserId && u.Role == UserRole.Admin && u.IsActive,
                cancellationToken);
            if (otherActiveAdmins == 0)
            {
                throw new ValidationException("Cannot delete the last active admin account.");
            }
        }

        if (user.RegisteredViaInviteId.HasValue)
        {
            var invite = await db.TripInvites.FirstOrDefaultAsync(i => i.Id == user.RegisteredViaInviteId.Value, cancellationToken);
            if (invite is not null && invite.UsedAt is null)
            {
                invite.UsedAt = DateTimeOffset.UtcNow;
            }
        }

        var memberships = await db.TripMembers.Where(m => m.UserId == targetUserId).ToListAsync(cancellationToken);
        var ownerTripIds = memberships
            .Where(m => m.Role == TripRole.Owner)
            .Select(m => m.TripId)
            .Distinct()
            .ToList();

        var soleMemberTripIds = new HashSet<Guid>();
        if (ownerTripIds.Count > 0)
        {
            var otherMembers = await db.TripMembers
                .Where(m => ownerTripIds.Contains(m.TripId) && m.UserId != targetUserId)
                .ToListAsync(cancellationToken);

            var otherMembersByTrip = otherMembers
                .GroupBy(m => m.TripId)
                .ToDictionary(g => g.Key, g => g.ToList());

            foreach (var tripId in ownerTripIds)
            {
                if (!otherMembersByTrip.TryGetValue(tripId, out var remaining) || remaining.Count == 0)
                {
                    soleMemberTripIds.Add(tripId);
                    continue;
                }

                if (remaining.Any(m => m.Role == TripRole.Owner))
                {
                    continue;
                }

                var successor = remaining
                    .OrderByDescending(m => m.Role) // Editor before Viewer
                    .ThenBy(m => m.AddedAt)         // Oldest member tiebreaker
                    .ThenBy(m => m.UserId)
                    .First();
                var previousRole = successor.Role;
                successor.Role = TripRole.Owner;
                await JournalChapterMoves.ApplyRoleChangeAsync(
                    db, successor, previousRole, actingAdminId, DateTimeOffset.UtcNow, cancellationToken);
            }
        }

        if (soleMemberTripIds.Count > 0)
        {
            storageKeysToDelete = await db.Attachments
                .AsNoTracking()
                .Where(a => soleMemberTripIds.Contains(a.TripId) && a.StorageKey != null && a.StorageKey != "")
                .Select(a => a.StorageKey!)
                .ToListAsync(cancellationToken);

            shareTokensToInvalidate = await db.ShareLinks
                .AsNoTracking()
                .Where(s => soleMemberTripIds.Contains(s.TripId))
                .Select(s => s.Token)
                .ToListAsync(cancellationToken);

            var tripsToDelete = await db.Trips
                .Where(t => soleMemberTripIds.Contains(t.Id))
                .ToListAsync(cancellationToken);
            db.Trips.RemoveRange(tripsToDelete);
        }

        var now = DateTimeOffset.UtcNow;
        var broughtGroupItemsQuery = db.GroupPackingItems
            .Where(g => g.BroughtByUserId == targetUserId);
        var createdGroupItemsQuery = db.GroupPackingItems
            .Where(g => g.CreatedByUserId == targetUserId);
        var createdGroupCategoriesQuery = db.GroupPackingCategories
            .Where(c => c.CreatedByUserId == targetUserId);
        if (soleMemberTripIds.Count > 0)
        {
            broughtGroupItemsQuery = broughtGroupItemsQuery.Where(g => !soleMemberTripIds.Contains(g.TripId));
            createdGroupItemsQuery = createdGroupItemsQuery.Where(g => !soleMemberTripIds.Contains(g.TripId));
            createdGroupCategoriesQuery = createdGroupCategoriesQuery.Where(c => !soleMemberTripIds.Contains(c.TripId));
        }

        await broughtGroupItemsQuery.ExecuteUpdateAsync(s => s
            .SetProperty(g => g.BroughtByUserId, (Guid?)null)
            .SetProperty(g => g.BagId, (Guid?)null)
            .SetProperty(g => g.UpdatedAt, now),
            cancellationToken);

        await createdGroupItemsQuery.ExecuteUpdateAsync(s => s
            .SetProperty(g => g.CreatedByUserId, (Guid?)null),
            cancellationToken);

        await createdGroupCategoriesQuery.ExecuteUpdateAsync(s => s
            .SetProperty(c => c.CreatedByUserId, (Guid?)null),
            cancellationToken);

        db.TripMembers.RemoveRange(memberships);

        var logins = await db.ExternalLogins.Where(l => l.UserId == targetUserId).ToListAsync(cancellationToken);
        db.ExternalLogins.RemoveRange(logins);

        var tokens = await db.PasswordResetTokens.Where(t => t.UserId == targetUserId).ToListAsync(cancellationToken);
        db.PasswordResetTokens.RemoveRange(tokens);

        db.Users.Remove(user);
        await db.SaveChangesAsync(cancellationToken);
        return (storageKeysToDelete, shareTokensToInvalidate);
    }

    public async Task<ResetLinkDto> CreatePasswordResetLinkAsync(
        Guid targetUserId,
        string baseOrigin,
        CancellationToken cancellationToken = default)
    {
        await using var tx = await db.BeginSerializableTransactionAsync(cancellationToken);

        var user = await db.Users.FirstOrDefaultAsync(u => u.Id == targetUserId, cancellationToken)
            ?? throw new NotFoundException("User not found.");

        if (!user.IsActive)
        {
            throw new ValidationException("Cannot create a password reset link for an inactive account.");
        }

        var now = DateTimeOffset.UtcNow;
        await db.PasswordResetTokens
            .Where(t => t.UserId == user.Id && t.UsedAt == null)
            .ExecuteUpdateAsync(s => s.SetProperty(t => t.UsedAt, now), cancellationToken);

        var rawToken = tokenGenerator.GenerateUrlSafeToken(32);
        var expiresAt = now.AddHours(24);

        db.PasswordResetTokens.Add(new PasswordResetToken
        {
            Id = Guid.NewGuid(),
            UserId = user.Id,
            TokenHash = tokenGenerator.HashToken(rawToken),
            ExpiresAt = expiresAt,
            CreatedAt = now
        });

        await db.SaveChangesAsync(cancellationToken);
        await tx.CommitAsync(cancellationToken);

        var resetUrl = $"{baseOrigin.TrimEnd('/')}/reset-password/{Uri.EscapeDataString(rawToken)}";
        return new ResetLinkDto(resetUrl, expiresAt);
    }

    public async Task<User> ResolveOrProvisionOidcUserAsync(OidcUserInfo info, CancellationToken cancellationToken = default)
    {
        var settings = await settingsStore.GetAsync(cancellationToken);
        var issuer = NormalizeIssuer(string.IsNullOrWhiteSpace(info.Issuer) ? settings.OidcIssuerUrl : info.Issuer);

        var existingLink = await db.ExternalLogins
            .Include(l => l.User)
            .FirstOrDefaultAsync(
                l => l.Provider == "oidc" && l.Issuer == issuer && l.Subject == info.Subject,
                cancellationToken);

        var issuerBackfilled = false;
        if (existingLink is null && !string.IsNullOrEmpty(issuer))
        {
            // Backfill legacy rows with empty Issuer, while never matching a different non-empty Issuer.
            existingLink = await db.ExternalLogins
                .Include(l => l.User)
                .FirstOrDefaultAsync(
                    l => l.Provider == "oidc" && l.Issuer == "" && l.Subject == info.Subject,
                    cancellationToken);

            if (existingLink is not null)
            {
                existingLink.Issuer = issuer;
                issuerBackfilled = true;
            }
        }

        if (existingLink?.User is not null)
        {
            if (!existingLink.User.IsActive)
            {
                throw new ForbiddenException("This account is disabled.");
            }

            var needsDemotionCheck = IsAdminGroupConfigured(settings) &&
                !info.IsAdminFromGroup &&
                existingLink.User.Role == UserRole.Admin;

            if (needsDemotionCheck)
            {
                await using var tx = await db.BeginSerializableTransactionAsync(cancellationToken);
                var trackedUser = await db.Users.FirstAsync(u => u.Id == existingLink.User.Id, cancellationToken);
                if (trackedUser.Role == UserRole.Admin)
                {
                    var otherActiveAdmins = await db.Users.CountAsync(
                        u => u.Id != trackedUser.Id && u.Role == UserRole.Admin && u.IsActive,
                        cancellationToken);
                    if (otherActiveAdmins > 0)
                    {
                        trackedUser.Role = UserRole.User;
                        trackedUser.SecurityStamp = Guid.NewGuid().ToString("N");
                    }
                }
                await db.SaveChangesAsync(cancellationToken);
                await tx.CommitAsync(cancellationToken);
                return trackedUser;
            }

            var changed = issuerBackfilled;
            if (info.IsAdminFromGroup && existingLink.User.Role != UserRole.Admin)
            {
                existingLink.User.Role = UserRole.Admin;
                existingLink.User.SecurityStamp = Guid.NewGuid().ToString("N");
                changed = true;
            }

            if (changed)
            {
                await db.SaveChangesAsync(cancellationToken);
            }

            return existingLink.User;
        }

        var email = NormalizeEmail(info.Email);
        if (string.IsNullOrWhiteSpace(email))
        {
            throw new ForbiddenException("OIDC provider did not return an email address.");
        }

        var existingUser = await db.Users.FirstOrDefaultAsync(u => u.Email == email, cancellationToken);
        if (existingUser is not null)
        {
            // Auto-linking an OIDC identity to an existing account by email always requires
            // a verified email from the identity provider, otherwise an attacker-controlled IdP
            // claim could take over the account.
            if (!info.EmailVerified)
            {
                throw new ConflictException("An account with this email already exists. Automatic OIDC account linking requires a verified email address.");
            }
            if (!existingUser.IsActive)
            {
                throw new ForbiddenException("This account is disabled.");
            }

            var needsDemotionCheck = IsAdminGroupConfigured(settings) &&
                !info.IsAdminFromGroup &&
                existingUser.Role == UserRole.Admin;

            if (needsDemotionCheck)
            {
                await using var tx = await db.BeginSerializableTransactionAsync(cancellationToken);
                db.ExternalLogins.Add(new ExternalLogin
                {
                    Id = Guid.NewGuid(),
                    UserId = existingUser.Id,
                    Provider = "oidc",
                    Issuer = issuer,
                    Subject = info.Subject,
                    Email = email,
                    CreatedAt = DateTimeOffset.UtcNow
                });

                var otherActiveAdmins = await db.Users.CountAsync(
                    u => u.Id != existingUser.Id && u.Role == UserRole.Admin && u.IsActive,
                    cancellationToken);
                if (otherActiveAdmins > 0)
                {
                    existingUser.Role = UserRole.User;
                    existingUser.SecurityStamp = Guid.NewGuid().ToString("N");
                }

                await db.SaveChangesAsync(cancellationToken);
                await tx.CommitAsync(cancellationToken);
                return existingUser;
            }

            db.ExternalLogins.Add(new ExternalLogin
            {
                Id = Guid.NewGuid(),
                UserId = existingUser.Id,
                Provider = "oidc",
                Issuer = issuer,
                Subject = info.Subject,
                Email = email,
                CreatedAt = DateTimeOffset.UtcNow
            });

            if (info.IsAdminFromGroup && existingUser.Role != UserRole.Admin)
            {
                existingUser.Role = UserRole.Admin;
                existingUser.SecurityStamp = Guid.NewGuid().ToString("N");
            }

            await db.SaveChangesAsync(cancellationToken);
            return existingUser;
        }

        if (settings.OidcRequireVerifiedEmail && !info.EmailVerified)
        {
            throw new ForbiddenException("Cannot auto-provision OIDC account because email is not verified by the identity provider.");
        }

        await BootstrapLock.WaitAsync(cancellationToken);
        try
        {
            await using var tx = await db.BeginSerializableTransactionAsync(cancellationToken);

            var hasUsers = await db.Users.AnyAsync(cancellationToken);
            if (hasUsers && !settings.AllowOidcAutoProvision)
            {
                throw new ForbiddenException("OIDC auto-provisioning is disabled.");
            }

            var isFirst = !hasUsers;
            var user = new User
            {
                Id = Guid.NewGuid(),
                Email = email,
                DisplayName = string.IsNullOrWhiteSpace(info.DisplayName) ? email : info.DisplayName.Trim(),
                PasswordHash = null,
                Role = isFirst || info.IsAdminFromGroup ? UserRole.Admin : UserRole.User,
                IsBootstrapAdmin = isFirst,
                Locale = "en",
                IsActive = true,
                SecurityStamp = Guid.NewGuid().ToString("N"),
                CreatedAt = DateTimeOffset.UtcNow
            };

            db.Users.Add(user);
            db.ExternalLogins.Add(new ExternalLogin
            {
                Id = Guid.NewGuid(),
                UserId = user.Id,
                Provider = "oidc",
                Issuer = issuer,
                Subject = info.Subject,
                Email = email,
                CreatedAt = DateTimeOffset.UtcNow
            });

            await db.SaveChangesAsync(cancellationToken);
            await tx.CommitAsync(cancellationToken);
            return user;
        }
        finally
        {
            BootstrapLock.Release();
        }
    }

    private static bool IsAdminGroupConfigured(RuntimeSettings settings) =>
        !string.IsNullOrWhiteSpace(settings.OidcAdminGroupClaim) &&
        !string.IsNullOrWhiteSpace(settings.OidcAdminGroupValue);

    private static string NormalizeIssuer(string? issuer) =>
        (issuer ?? string.Empty).Trim().TrimEnd('/');

    private static string NormalizeEmail(string? email) =>
        (email ?? string.Empty).Trim().ToLowerInvariant();
}
