using Wegmarkerl.Businesslogic.Routing;
using Xunit;

namespace Wegmarkerl.Businesslogic.Tests;

public sealed class RoutingCallBudgetTests
{
    private static RoutingCallBudget Budget(int perUser, int global) =>
        new(new RoutingCallBudgetOptions { PermitLimit = perUser, GlobalPermitLimit = global, Window = TimeSpan.FromHours(1) });

    [Fact]
    public void TryConsume_GlobalLimit_SharedAcrossUsers()
    {
        using var budget = Budget(perUser: 10, global: 3);
        var alice = Guid.NewGuid();
        var bob = Guid.NewGuid();

        Assert.True(budget.TryConsume(alice, 2));
        Assert.True(budget.TryConsume(bob));
        Assert.False(budget.TryConsume(bob));
        Assert.False(budget.TryConsume(Guid.NewGuid()));
    }

    [Fact]
    public void TryConsume_PerUserLimit_DoesNotAffectOtherUsers()
    {
        using var budget = Budget(perUser: 2, global: 100);
        var alice = Guid.NewGuid();

        Assert.True(budget.TryConsume(alice, 2));
        Assert.False(budget.TryConsume(alice));
        Assert.True(budget.TryConsume(Guid.NewGuid(), 2));
    }

    [Fact]
    public void TryConsume_CountAboveLimit_ReturnsFalseWithoutThrowing()
    {
        using var budget = Budget(perUser: 5, global: 10);
        var alice = Guid.NewGuid();

        Assert.False(budget.TryConsume(alice, 6));
        Assert.False(budget.TryConsume(null, 11));
        Assert.True(budget.TryConsume(alice, 5));
    }

    [Fact]
    public void TryConsume_BatchThatDoesNotFit_ConsumesNothingGlobally()
    {
        using var budget = Budget(perUser: 100, global: 5);

        Assert.True(budget.TryConsume(Guid.NewGuid(), 3));
        Assert.False(budget.TryConsume(Guid.NewGuid(), 3));
        Assert.True(budget.TryConsume(Guid.NewGuid(), 2));
    }

    [Fact]
    public void TryConsume_NullUser_ChargesOnlyGlobal()
    {
        using var budget = Budget(perUser: 1, global: 3);

        Assert.True(budget.TryConsume(null, 2));
        Assert.True(budget.TryConsume(Guid.NewGuid()));
        Assert.False(budget.TryConsume(null));
    }

    [Fact]
    public void TryConsume_ZeroCount_AlwaysSucceeds()
    {
        using var budget = Budget(perUser: 1, global: 1);
        var alice = Guid.NewGuid();
        Assert.True(budget.TryConsume(alice));

        Assert.True(budget.TryConsume(alice, 0));
    }
}
