using Microsoft.EntityFrameworkCore;
using Wegmarkerl.DataAccess.Interfaces;
using Wegmarkerl.Entities;

namespace Wegmarkerl.Businesslogic.Services;

internal static class ShareLinkRevoker
{
    public static async Task<RevokedShareLinks> MarkAsync(
        IQueryable<ShareLink> activeLinks,
        ShareTokenCache shareTokens,
        DateTimeOffset now,
        CancellationToken cancellationToken)
    {
        var links = await activeLinks.ToListAsync(cancellationToken);
        foreach (var link in links)
        {
            link.RevokedAt = now;
        }

        return new RevokedShareLinks(shareTokens, links.Select(l => l.Token).ToList());
    }

    public static async Task RevokeAsync(
        IWegmarkerlDbContext db,
        ShareTokenCache shareTokens,
        ShareLink link,
        CancellationToken cancellationToken)
    {
        if (link.RevokedAt is null)
        {
            link.RevokedAt = DateTimeOffset.UtcNow;
            await db.SaveChangesAsync(cancellationToken);
        }

        new RevokedShareLinks(shareTokens, [link.Token]).Publish();
    }
}

internal sealed class RevokedShareLinks(ShareTokenCache shareTokens, IReadOnlyList<string> tokens)
{
    // Call only after the revocation is committed: the token cache must never run ahead of the database.
    public void Publish()
    {
        foreach (var token in tokens)
        {
            shareTokens.RememberInvalid(token);
        }
    }
}
