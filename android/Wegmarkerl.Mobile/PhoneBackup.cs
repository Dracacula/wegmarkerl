using System.IO.Compression;
using System.Text.Json;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Wegmarkerl.DataAccess;
using Wegmarkerl.DataAccess.Persistence;

namespace Wegmarkerl.Mobile;

public sealed record BackupInfo(int Format, string AppVersion, DateTimeOffset CreatedAt, int Trips);

public enum BackupProblem
{
    /// <summary>Not a Wegmarkerl backup, or cut off.</summary>
    Unreadable,
    /// <summary>Made by a newer app: this one does not know its data yet.</summary>
    Newer
}

public sealed class BackupException(BackupProblem problem, Exception? inner = null) : Exception(problem.ToString(), inner)
{
    public BackupProblem Problem { get; } = problem;
}

/// <summary>One file with everything the phone holds: the database, the photos and tickets, the key for stored settings.</summary>
public sealed class PhoneBackup(PhoneData data, string appVersion, TimeProvider time)
{
    private const int CurrentFormat = 1;
    private const string InfoName = "wegmarkerl-backup.json";
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web) { WriteIndented = true };

    /// <summary>Works while the server runs: the database is copied in one consistent state.</summary>
    public async Task WriteAsync(Stream target, CancellationToken cancellationToken = default)
    {
        var copy = Path.Combine(data.Root, $"{PhoneData.BackupCopyPrefix}{Guid.NewGuid():N}.db");
        try
        {
            await using (var connection = new SqliteConnection($"Data Source={data.Database};Pooling=False"))
            {
                await connection.OpenAsync(cancellationToken);
                await using var command = connection.CreateCommand();
                command.CommandText = "VACUUM INTO $copy";
                command.Parameters.AddWithValue("$copy", copy);
                await command.ExecuteNonQueryAsync(cancellationToken);
            }

            await using var archive = new ZipArchive(target, ZipArchiveMode.Create, leaveOpen: true);
            var info = new BackupInfo(CurrentFormat, appVersion, time.GetUtcNow(), PhoneData.CountTrips(copy));
            await using (var entry = await archive.CreateEntry(InfoName).OpenAsync(cancellationToken))
            {
                await JsonSerializer.SerializeAsync(entry, info, Json, cancellationToken);
            }
            await AddFileAsync(archive, copy, PhoneData.DatabaseName, CompressionLevel.Fastest, cancellationToken);
            await AddFolderAsync(archive, data.Keys, PhoneData.KeysName, cancellationToken);
            await AddFolderAsync(archive, data.Uploads, PhoneData.UploadsName, cancellationToken);
        }
        finally
        {
            File.Delete(copy);
        }
    }

    /// <summary>Unpacks and checks the backup next to the live data, which stays untouched until <see cref="Apply"/>.</summary>
    public async Task<BackupInfo> StageAsync(Stream source, CancellationToken cancellationToken = default)
    {
        Discard();
        try
        {
            Directory.CreateDirectory(data.RestoreStaging);
            BackupInfo info;
            await using (var archive = new ZipArchive(source, ZipArchiveMode.Read, leaveOpen: true))
            {
                info = await ReadInfoAsync(archive, cancellationToken);
                // Checks every path against the folder, so an entry can never land outside of it.
                await archive.ExtractToDirectoryAsync(data.RestoreStaging, cancellationToken);
            }
            DropWhatDoesNotBelong();
            await CheckDatabaseAsync(Path.Combine(data.RestoreStaging, PhoneData.DatabaseName), cancellationToken);
            return info;
        }
        catch (Exception e) when (e is InvalidDataException or JsonException or SqliteException or IOException or NotSupportedException)
        {
            Discard();
            throw new BackupException(BackupProblem.Unreadable, e);
        }
        catch
        {
            Discard();
            throw;
        }
    }

    /// <summary>The server reads its settings from this folder, so a backup must not bring any of its own.</summary>
    private void DropWhatDoesNotBelong()
    {
        foreach (var path in Directory.GetFileSystemEntries(data.RestoreStaging))
        {
            if (Path.GetFileName(path) is PhoneData.DatabaseName or PhoneData.UploadsName or PhoneData.KeysName) continue;
            if (Directory.Exists(path)) Directory.Delete(path, recursive: true);
            else File.Delete(path);
        }
    }

    /// <summary>Replaces the live data with the staged backup. The server must be stopped.</summary>
    public void Apply()
    {
        if (!Directory.Exists(data.RestoreStaging)) throw new InvalidOperationException("No backup was staged.");

        // PhoneData.Prepare brings the old folder back if the phone goes off between the two moves.
        if (Directory.Exists(data.BeforeRestore)) Directory.Delete(data.BeforeRestore, recursive: true);
        if (Directory.Exists(data.Live)) Directory.Move(data.Live, data.BeforeRestore);
        Directory.Move(data.RestoreStaging, data.Live);
        if (Directory.Exists(data.BeforeRestore)) Directory.Delete(data.BeforeRestore, recursive: true);
    }

    public void Discard()
    {
        if (Directory.Exists(data.RestoreStaging)) Directory.Delete(data.RestoreStaging, recursive: true);
    }

    private static async Task<BackupInfo> ReadInfoAsync(ZipArchive archive, CancellationToken cancellationToken)
    {
        var entry = archive.GetEntry(InfoName) ?? throw new BackupException(BackupProblem.Unreadable);
        await using var stream = await entry.OpenAsync(cancellationToken);
        var info = await JsonSerializer.DeserializeAsync<BackupInfo>(stream, Json, cancellationToken)
            ?? throw new BackupException(BackupProblem.Unreadable);
        if (info.Format > CurrentFormat) throw new BackupException(BackupProblem.Newer);
        return info;
    }

    private static async Task CheckDatabaseAsync(string path, CancellationToken cancellationToken)
    {
        if (!File.Exists(path)) throw new BackupException(BackupProblem.Unreadable);

        var options = new DbContextOptionsBuilder<WegmarkerlDbContext>()
            .UseSqlite($"Data Source={path};Pooling=False", o => o.MigrationsAssembly(DependencyInjection.SqliteMigrationsAssembly))
            .Options;
        await using var db = new WegmarkerlDbContext(options);

        var applied = (await db.Database.GetAppliedMigrationsAsync(cancellationToken)).ToList();
        if (applied.Count == 0) throw new BackupException(BackupProblem.Unreadable);
        if (applied.Except(db.Database.GetMigrations()).Any()) throw new BackupException(BackupProblem.Newer);

        var check = await db.Database.SqlQueryRaw<string>("SELECT quick_check AS Value FROM pragma_quick_check LIMIT 1").ToListAsync(cancellationToken);
        if (check is not ["ok"]) throw new BackupException(BackupProblem.Unreadable);
    }

    private static async Task AddFolderAsync(ZipArchive archive, string folder, string name, CancellationToken cancellationToken)
    {
        foreach (var file in Directory.EnumerateFiles(folder, "*", SearchOption.AllDirectories))
        {
            var entryName = $"{name}/{Path.GetRelativePath(folder, file).Replace(Path.DirectorySeparatorChar, '/')}";
            try
            {
                // Photos are compressed already.
                await AddFileAsync(archive, file, entryName, CompressionLevel.NoCompression, cancellationToken);
            }
            catch (FileNotFoundException)
            {
                // Deleted in the app since the listing; the database copy no longer needs it or shows it as missing.
            }
        }
    }

    private static async Task AddFileAsync(
        ZipArchive archive,
        string file,
        string entryName,
        CompressionLevel level,
        CancellationToken cancellationToken)
    {
        await using var source = new FileStream(file, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);
        await using var entry = await archive.CreateEntry(entryName, level).OpenAsync(cancellationToken);
        await source.CopyToAsync(entry, cancellationToken);
    }
}
