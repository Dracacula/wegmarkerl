using Wegmarkerl.Businesslogic.Rules;
using Wegmarkerl.Entities.Enums;
using Xunit;
using static Wegmarkerl.Entities.Enums.JournalMemberState;
using static Wegmarkerl.Entities.Enums.TripRole;

namespace Wegmarkerl.Businesslogic.Tests;

public sealed class JournalMembershipRulesTests
{
    [Theory]
    [InlineData(true, Owner, None, true)]
    [InlineData(true, Editor, Joined, true)]
    [InlineData(true, Editor, Invited, false)]
    [InlineData(true, Editor, Left, false)]
    [InlineData(true, Viewer, Joined, false)]
    [InlineData(false, Owner, None, false)]
    [InlineData(false, Editor, Joined, false)]
    public void IsInSharedChapter_NeedsSharingAndOwnerOrJoinedEditor(
        bool sharing, TripRole role, JournalMemberState state, bool expected) =>
        Assert.Equal(expected, JournalMembershipRules.IsInSharedChapter(sharing, role, state));

    [Theory]
    [InlineData(true, Owner, Editor, None, Joined)]
    [InlineData(true, Viewer, Editor, None, Invited)]
    [InlineData(true, Editor, Viewer, Joined, None)]
    [InlineData(true, Editor, Owner, Declined, None)]
    [InlineData(true, Editor, Editor, Declined, Declined)]
    [InlineData(false, Owner, Editor, None, None)]
    [InlineData(false, Viewer, Editor, None, None)]
    public void StateAfterRoleChange_FollowsTheNewRole(
        bool sharing, TripRole from, TripRole to, JournalMemberState current, JournalMemberState expected) =>
        Assert.Equal(expected, JournalMembershipRules.StateAfterRoleChange(sharing, from, to, current));
}
