using Wegmarkerl.Businesslogic.Security;
using Xunit;

namespace Wegmarkerl.Businesslogic.Tests;

public sealed class LoginThrottleTests
{
    private sealed class ManualTime : TimeProvider
    {
        public DateTimeOffset Now { get; set; } = new(2026, 12, 15, 12, 0, 0, TimeSpan.Zero);
        public override DateTimeOffset GetUtcNow() => Now;
    }

    private static (LoginThrottle Throttle, ManualTime Time) Create(int perSource = 3, int perAccount = 10)
    {
        var time = new ManualTime();
        var throttle = new LoginThrottle(
            new LoginThrottleOptions { MaxFailures = perSource, MaxAccountFailures = perAccount, Window = TimeSpan.FromMinutes(15) },
            time);
        return (throttle, time);
    }

    [Fact]
    public void GuesserOnOtherNetwork_DoesNotLockOutTheOwnersNetwork_BelowAccountCeiling()
    {
        var (throttle, _) = Create();
        for (var i = 0; i < 3; i++)
        {
            throttle.RegisterFailure("alice@x.test", "203.0.113.9");
        }

        Assert.True(throttle.IsLockedOut("alice@x.test", "203.0.113.9"));
        Assert.False(throttle.IsLockedOut("alice@x.test", "198.51.100.7"));
    }

    [Fact]
    public void DistributedGuessing_HitsThePerAccountCeiling_ForEverySource()
    {
        var (throttle, _) = Create(perSource: 3, perAccount: 10);
        for (var i = 0; i < 10; i++)
        {
            throttle.RegisterFailure("alice@x.test", $"2001:db8:{i}::/64");
        }

        Assert.True(throttle.IsLockedOut("alice@x.test", "198.51.100.7"));
        Assert.False(throttle.IsLockedOut("bob@x.test", "198.51.100.7"));
    }

    [Fact]
    public void FloodingWithRandomEmails_CannotEvictAVictimsCounter()
    {
        var (throttle, _) = Create();
        for (var i = 0; i < 3; i++)
        {
            throttle.RegisterFailure("alice@x.test", "203.0.113.9");
        }

        for (var i = 0; i < 200_000; i++)
        {
            throttle.RegisterFailure($"random-{i}@x.test", $"10.{i % 250}.0.1");
        }

        Assert.True(throttle.IsLockedOut("alice@x.test", "203.0.113.9"));
    }

    [Fact]
    public void Success_ResetsOnlyThatSource_AndWindowExpiryClearsEverything()
    {
        var (throttle, time) = Create(perSource: 3, perAccount: 5);
        throttle.RegisterFailure("alice@x.test", "a");
        throttle.RegisterFailure("alice@x.test", "a");
        throttle.RegisterFailure("alice@x.test", "b");
        throttle.RegisterFailure("alice@x.test", "b");

        throttle.Reset("alice@x.test", "a");
        Assert.False(throttle.IsLockedOut("alice@x.test", "a"));

        // The per-account ceiling keeps counting across a success: 4 + 1 = 5.
        throttle.RegisterFailure("alice@x.test", "c");
        Assert.True(throttle.IsLockedOut("alice@x.test", "a"));

        time.Now = time.Now.AddMinutes(15);
        Assert.False(throttle.IsLockedOut("alice@x.test", "a"));
        Assert.False(throttle.IsLockedOut("alice@x.test", "b"));
    }
}
