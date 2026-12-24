using Microsoft.EntityFrameworkCore;
using Wegmarkerl.DataAccess.Interfaces;
using Wegmarkerl.Entities;
using Wegmarkerl.Entities.Enums;

namespace Wegmarkerl.Businesslogic.Services;

public sealed record SingleUserOptions(string? DisplayName, string? Locale);

/// <summary>The one person who owns everything when the server runs without accounts.</summary>
public sealed class SingleUserOwner(IWegmarkerlDbContext db, SingleUserOptions options, TimeProvider timeProvider)
{
    // ".invalid" can never be a real address, so nothing is ever sent to it.
    private const string Email = "owner@wegmarkerl.invalid";
    private const string FallbackName = "Me";

    public async Task<User> EnsureAsync(CancellationToken cancellationToken = default)
    {
        var owner = await db.Users
            .OrderByDescending(u => u.IsBootstrapAdmin)
            .FirstOrDefaultAsync(u => u.IsActive && u.Role == UserRole.Admin, cancellationToken);
        if (owner is not null) return owner;

        owner = new User
        {
            Id = Guid.NewGuid(),
            Email = Email,
            DisplayName = string.IsNullOrWhiteSpace(options.DisplayName) ? FallbackName : options.DisplayName.Trim(),
            Role = UserRole.Admin,
            Locale = options.Locale?.StartsWith("de", StringComparison.OrdinalIgnoreCase) == true ? "de" : "en",
            IsBootstrapAdmin = true,
            CreatedAt = timeProvider.GetUtcNow()
        };
        db.Users.Add(owner);
        await db.SaveChangesAsync(cancellationToken);
        return owner;
    }
}
