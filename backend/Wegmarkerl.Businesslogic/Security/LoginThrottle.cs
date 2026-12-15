namespace Wegmarkerl.Businesslogic.Security;

public sealed class LoginThrottleOptions
{
    /// <summary>Failed logins per (normalized email, client network) before that source is refused.</summary>
    public int MaxFailures { get; init; } = 10;

    /// <summary>Failed logins per normalized email from all sources before every attempt is refused.</summary>
    public int MaxAccountFailures { get; init; } = 100;

    /// <summary>Fixed window, starting at the first failure, after which a counter resets.</summary>
    public TimeSpan Window { get; init; } = TimeSpan.FromMinutes(15);
}

/// <summary>
/// Password-login throttle with two fixed-window counters:
/// per (email, client network) so a guesser cannot lock the real user out from elsewhere, and a higher
/// per-email ceiling that caps distributed guessing. Keyed on the normalized email whether or not an
/// account exists, so it never reveals account existence. Counters live in fixed-size hashed tables
/// owned by this class: flooding with random emails cannot evict a victim's counter, and memory stays
/// bounded. Hash collisions can only add failures, never remove them.
/// </summary>
public sealed class LoginThrottle(LoginThrottleOptions options, TimeProvider? timeProvider = null)
{
    private const int TableSize = 1 << 16;

    private struct Slot
    {
        public long WindowStart;
        public int Failures;
    }

    private readonly Slot[] _perSource = new Slot[TableSize];
    private readonly Slot[] _perAccount = new Slot[TableSize];
    private readonly object _gate = new();
    private readonly TimeProvider _time = timeProvider ?? TimeProvider.System;
    private readonly long _windowTicks = (options.Window > TimeSpan.Zero ? options.Window : TimeSpan.FromMinutes(15)).Ticks;

    public bool IsLockedOut(string normalizedEmail, string? clientKey)
    {
        var now = _time.GetUtcNow().UtcTicks;
        lock (_gate)
        {
            return Current(ref _perSource[SourceIndex(normalizedEmail, clientKey)], now) >= Math.Max(1, options.MaxFailures)
                || Current(ref _perAccount[AccountIndex(normalizedEmail)], now) >= Math.Max(1, options.MaxAccountFailures);
        }
    }

    public void RegisterFailure(string normalizedEmail, string? clientKey)
    {
        var now = _time.GetUtcNow().UtcTicks;
        lock (_gate)
        {
            Increment(ref _perSource[SourceIndex(normalizedEmail, clientKey)], now);
            Increment(ref _perAccount[AccountIndex(normalizedEmail)], now);
        }
    }

    /// <summary>
    /// After a successful login only this source's counter resets; the per-email ceiling keeps
    /// counting so a concurrent guesser does not get a fresh budget whenever the owner signs in.
    /// </summary>
    public void Reset(string normalizedEmail, string? clientKey)
    {
        lock (_gate)
        {
            _perSource[SourceIndex(normalizedEmail, clientKey)] = default;
        }
    }

    private int Current(ref Slot slot, long now) =>
        slot.Failures > 0 && now - slot.WindowStart < _windowTicks ? slot.Failures : 0;

    private void Increment(ref Slot slot, long now)
    {
        if (slot.Failures == 0 || now - slot.WindowStart >= _windowTicks)
        {
            slot.WindowStart = now;
            slot.Failures = 0;
        }

        if (slot.Failures < int.MaxValue)
        {
            slot.Failures++;
        }
    }

    private static int SourceIndex(string email, string? clientKey) =>
        Index($"{email}\n{clientKey ?? "unknown"}");

    private static int AccountIndex(string email) => Index(email);

    // string.GetHashCode is randomized per process, so collisions cannot be targeted offline.
    private static int Index(string key) => StringComparer.Ordinal.GetHashCode(key) & (TableSize - 1);
}
