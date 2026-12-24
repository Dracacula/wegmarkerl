namespace Wegmarkerl.Entities.Enums;

public enum JournalMemberState
{
    None,
    Invited,
    Joined,
    Declined,
    Left,
    Removed
}

public enum JournalChapterState
{
    Active,
    Waiting,
    Archived
}

public enum JournalCopyReason
{
    Left,
    Removed,
    SharingOff
}
