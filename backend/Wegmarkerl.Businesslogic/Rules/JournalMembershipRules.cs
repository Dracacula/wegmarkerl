using Wegmarkerl.Entities.DTOs;
using Wegmarkerl.Entities.Enums;

namespace Wegmarkerl.Businesslogic.Rules;

public static class JournalMembershipRules
{
    public const int MaxArchivedChapters = 50;

    public static bool IsInSharedChapter(bool sharingEnabled, TripRole role, JournalMemberState state) =>
        sharingEnabled
        && (role == TripRole.Owner || (role == TripRole.Editor && state == JournalMemberState.Joined));

    public static JournalMemberState InitialState(bool sharingEnabled, TripRole role) =>
        sharingEnabled && role == TripRole.Editor ? JournalMemberState.Invited : JournalMemberState.None;

    public static JournalMemberState StateAfterRoleChange(
        bool sharingEnabled,
        TripRole from,
        TripRole to,
        JournalMemberState current) => (from, to) switch
        {
            _ when from == to => current,
            (TripRole.Owner, TripRole.Editor) when sharingEnabled => JournalMemberState.Joined,
            _ => InitialState(sharingEnabled, to)
        };

    /// Null when the answer does not fit the state.
    public static JournalMemberState? StateAfterAnswer(JournalMemberState current, JournalMembershipAnswer answer) =>
        (answer, current) switch
        {
            (JournalMembershipAnswer.Accept, JournalMemberState.Invited) => JournalMemberState.Joined,
            (JournalMembershipAnswer.Decline, JournalMemberState.Invited) => JournalMemberState.Declined,
            (JournalMembershipAnswer.LeaveWithCopy, JournalMemberState.Joined) => JournalMemberState.Left,
            (JournalMembershipAnswer.LeaveWithoutCopy, JournalMemberState.Joined) => JournalMemberState.Left,
            (JournalMembershipAnswer.Return, JournalMemberState.Left) => JournalMemberState.Joined,
            _ => null
        };

    /// Null when the action does not fit the state.
    public static JournalMemberState? StateAfterAction(JournalMemberState current, JournalPersonAction action) =>
        (action, current) switch
        {
            (JournalPersonAction.Invite, not (JournalMemberState.Invited or JournalMemberState.Joined)) => JournalMemberState.Invited,
            (JournalPersonAction.Withdraw, JournalMemberState.Invited) => JournalMemberState.None,
            (JournalPersonAction.Remove, JournalMemberState.Joined) => JournalMemberState.Removed,
            _ => null
        };
}
