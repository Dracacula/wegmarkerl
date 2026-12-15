using System.Threading.RateLimiting;

namespace Wegmarkerl.API.Middleware;

/// <summary>
/// One Google tile budget per share link, shared by every viewer and IP, so a leaked link
/// cannot multiply billed tile requests across many addresses. Only consulted for tokens
/// that already passed the active-share check, so partitions stay bounded.
/// </summary>
public sealed class ShareTileRateLimiter : IDisposable
{
    private readonly PartitionedRateLimiter<string> _limiter;

    public ShareTileRateLimiter(IConfiguration configuration)
    {
        var permits = Math.Max(1, configuration.GetValue("Wegmarkerl:ShareTilesPerMinute", 1200));
        _limiter = PartitionedRateLimiter.Create<string, string>(token =>
            RateLimitPartition.GetFixedWindowLimiter(token, _ => new FixedWindowRateLimiterOptions
            {
                PermitLimit = permits,
                Window = TimeSpan.FromMinutes(1),
                QueueLimit = 0
            }));
    }

    public bool TryAcquire(string shareToken)
    {
        using var lease = _limiter.AttemptAcquire(shareToken);
        return lease.IsAcquired;
    }

    public void Dispose() => _limiter.Dispose();
}
