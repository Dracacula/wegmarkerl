using Microsoft.Data.Sqlite;

namespace Wegmarkerl.Mobile;

/// <summary>Where the phone keeps its trips. Everything a backup must hold lives below <see cref="Live"/>.</summary>
public sealed class PhoneData(string root)
{
    public const string DatabaseName = "wegmarkerl.db";
    public const string UploadsName = "uploads";
    public const string KeysName = "keys";

    public string Root { get; } = root;
    public string Live => Path.Combine(Root, "phone");
    public string Database => Path.Combine(Live, DatabaseName);
    public string Uploads => Path.Combine(Live, UploadsName);
    public string Keys => Path.Combine(Live, KeysName);

    internal string RestoreStaging => Path.Combine(Root, "restore-staging");
    internal const string BackupCopyPrefix = "backup-";
    internal string BeforeRestore => Path.Combine(Root, "phone-before-restore");
    private string Discarded => Path.Combine(Root, "discarded");

    /// <summary>A backup has replaced the trips, and the app has not started with it yet.</summary>
    internal bool IsRestoreUnproven => Directory.Exists(BeforeRestore);

    internal void KeepRestored()
    {
        if (IsRestoreUnproven) Discard(BeforeRestore);
    }

    internal void UndoRestore()
    {
        if (Directory.Exists(Live)) Discard(Live);
        Directory.Move(BeforeRestore, Live);
    }

    /// <summary>
    /// Renames first: Android may end the app at any time, and what is left of a half deleted folder would pass for the
    /// phone's trips at the next start.
    /// </summary>
    private void Discard(string folder)
    {
        DeleteDiscarded();
        Directory.Move(folder, Discarded);
        DeleteDiscarded();
    }

    private void DeleteDiscarded()
    {
        if (Directory.Exists(Discarded)) Directory.Delete(Discarded, recursive: true);
    }

    /// <summary>Puts the folders in order before the server opens them, also after a restore that was cut off.</summary>
    public void Prepare()
    {
        if (IsRestoreUnproven && !Directory.Exists(Live)) UndoRestore();

        // Android may end the app in the middle of a backup or before a restore is confirmed.
        DeleteDiscarded();
        if (Directory.Exists(RestoreStaging)) Directory.Delete(RestoreStaging, recursive: true);
        if (Directory.Exists(Root)) foreach (var copy in Directory.GetFiles(Root, $"{BackupCopyPrefix}*")) File.Delete(copy);

        Directory.CreateDirectory(Uploads);
        Directory.CreateDirectory(Keys);
    }

    /// <summary>Needs no running server, so a start with a connected server stays quick.</summary>
    public int CountTrips()
    {
        if (!File.Exists(Database)) return 0;
        return CountTrips(Database);
    }

    internal static int CountTrips(string database)
    {
        using var connection = new SqliteConnection($"Data Source={database};Mode=ReadOnly;Pooling=False");
        connection.Open();
        using var command = connection.CreateCommand();
        command.CommandText = "SELECT COUNT(*) FROM trips";
        return Convert.ToInt32(command.ExecuteScalar());
    }
}
