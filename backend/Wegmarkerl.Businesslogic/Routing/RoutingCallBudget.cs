using System.Threading.RateLimiting;

namespace Wegmarkerl.Businesslogic.Routing;

public sealed class RoutingCallBudgetOptions
{
    /// <summary>Outbound routing-provider calls one user may trigger per window.</summary>
    public int PermitLimit { get; init; } = 60;

    /// <summary>Outbound routing-provider calls the whole instance may make per window.</summary>
    public int GlobalPermitLimit { get; init; } = 60;

    public TimeSpan Window { get; init; } = TimeSpan.FromMinutes(1);
}

/// <summary>
/// Budget for outbound routing-provider calls: per user, so an editor cannot burn the instance
/// owner's (possibly paid) routing quota, and instance-wide, so all users together stay within a
/// provider's fair-use limits (the OSRM demo server allows about one request per second).
/// Permits are not refunded: a batch the global budget refuses still spends the user's permits.
/// </summary>
public sealed class RoutingCallBudget : IDisposable
{
    private readonly int _userPermits;
    private readonly int _globalPermits;
    private readonly PartitionedRateLimiter<Guid> _perUser;
    private readonly FixedWindowRateLimiter _global;

    public RoutingCallBudget(RoutingCallBudgetOptions options)
    {
        _userPermits = Math.Max(1, options.PermitLimit);
        _globalPermits = Math.Max(1, options.GlobalPermitLimit);
        var window = options.Window > TimeSpan.Zero ? options.Window : TimeSpan.FromMinutes(1);
        _perUser = PartitionedRateLimiter.Create<Guid, Guid>(userId =>
            RateLimitPartition.GetFixedWindowLimiter(userId, _ => new FixedWindowRateLimiterOptions
            {
                PermitLimit = _userPermits,
                Window = window,
                QueueLimit = 0
            }));
        _global = new FixedWindowRateLimiter(new FixedWindowRateLimiterOptions
        {
            PermitLimit = _globalPermits,
            Window = window,
            QueueLimit = 0
        });
    }

    /// <summary>
    /// Takes <paramref name="count"/> permits from the user's budget (when a user is given) and
    /// from the instance budget. Returns false, taking nothing more, as soon as one cannot cover it.
    /// </summary>
    public bool TryConsume(Guid? userId, int count = 1)
    {
        if (count <= 0)
        {
            return true;
        }

        if (count > _globalPermits || (userId.HasValue && count > _userPermits))
        {
            return false;
        }

        if (userId is { } id)
        {
            using var userLease = _perUser.AttemptAcquire(id, count);
            if (!userLease.IsAcquired)
            {
                return false;
            }
        }

        using var globalLease = _global.AttemptAcquire(count);
        return globalLease.IsAcquired;
    }

    public void Dispose()
    {
        _perUser.Dispose();
        _global.Dispose();
    }
}
