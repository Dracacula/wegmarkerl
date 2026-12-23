using Microsoft.EntityFrameworkCore;
using Wegmarkerl.Businesslogic.Helpers;
using Wegmarkerl.Businesslogic.Interfaces;
using Wegmarkerl.Businesslogic.Rules;
using Wegmarkerl.DataAccess.Interfaces;
using Wegmarkerl.Entities;
using Wegmarkerl.Entities.DTOs;
using Wegmarkerl.Entities.Enums;
using Wegmarkerl.Entities.Helpers;

namespace Wegmarkerl.Businesslogic.Services;

internal static class ShareLinkFactory
{
    private const int MaxLabelLength = 200;

    public static string NormalizeLabel(string? raw, string fallback)
    {
        var label = string.IsNullOrWhiteSpace(raw) ? fallback : raw.Trim();
        if (label.Length > MaxLabelLength)
        {
            throw new ValidationException($"Share label must be at most {MaxLabelLength} characters.");
        }

        return label;
    }

    public static DateTimeOffset? RequireFutureExpiry(DateTimeOffset? expiresAt, DateTimeOffset now)
    {
        var expiresAtUtc = expiresAt?.ToUniversalTime();
        if (expiresAtUtc.HasValue && expiresAtUtc.Value <= now)
        {
            throw new ValidationException("Expiry date must be in the future.");
        }

        return expiresAtUtc;
    }

    public static ShareLink NewLink(
        ITokenGenerator tokenGenerator,
        Guid tripId,
        Guid createdByUserId,
        string label,
        ShareScopeType scopeType,
        DateTimeOffset createdAt,
        DateTimeOffset? expiresAt) =>
        new()
        {
            Id = Guid.NewGuid(),
            TripId = tripId,
            Token = tokenGenerator.GenerateUrlSafeToken(32),
            Label = label,
            ScopeType = scopeType,
            ExpiresAt = expiresAt,
            CreatedByUserId = createdByUserId,
            CreatedAt = createdAt
        };

    public static async Task<ShareLinkDto> ToDtoWithCreatorAsync(
        IWegmarkerlDbContext db,
        ShareLink link,
        string? baseOrigin,
        CancellationToken cancellationToken)
    {
        var creatorName = await db.Users
            .AsNoTracking()
            .Where(u => u.Id == link.CreatedByUserId)
            .Select(u => u.DisplayName)
            .FirstOrDefaultAsync(cancellationToken);

        return DtoMapper.ToDto(link, baseOrigin, creatorName);
    }

    public static async Task<IReadOnlyList<ShareLinkDto>> ToActiveDtosNewestFirstAsync(
        IWegmarkerlDbContext db,
        IEnumerable<ShareLink> links,
        DateTimeOffset now,
        string? baseOrigin,
        CancellationToken cancellationToken)
    {
        var activeLinks = links
            .Where(s => ShareScopeRules.IsActive(s, now))
            .OrderByDescending(s => s.CreatedAt)
            .ToList();
        if (activeLinks.Count == 0)
        {
            return [];
        }

        var creatorIds = activeLinks
            .Select(l => l.CreatedByUserId)
            .Distinct()
            .ToList();

        var displayNamesByUserId = await db.Users
            .AsNoTracking()
            .Where(u => creatorIds.Contains(u.Id))
            .ToDictionaryAsync(u => u.Id, u => u.DisplayName, cancellationToken);

        return activeLinks
            .Select(l => DtoMapper.ToDto(
                l,
                baseOrigin,
                displayNamesByUserId.TryGetValue(l.CreatedByUserId, out var name) ? name : null))
            .ToList();
    }
}
