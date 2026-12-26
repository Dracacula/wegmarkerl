using System.IO.Compression;
using System.Net.Http.Headers;
using System.Text;
using Microsoft.Data.Sqlite;
using Xunit;

namespace Wegmarkerl.Mobile.Tests;

public sealed class PhoneBackupTests : IDisposable
{
    private static readonly byte[] Png = Convert.FromBase64String(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==");

    private readonly PhoneFolder _phone = new();
    private readonly PhoneFolder _newPhone = new();

    private static PhoneBackup BackupOf(PhoneFolder phone) => new(phone.Data, "1.2.3", TimeProvider.System);

    private static async Task<byte[]> WriteAsync(PhoneFolder phone)
    {
        using var file = new MemoryStream();
        await BackupOf(phone).WriteAsync(file);
        return file.ToArray();
    }

    private static async Task AddPhotoAsync(PhoneServer server, Guid tripId)
    {
        using var client = await PhoneFolder.SignedInClientAsync(server);
        var photo = new ByteArrayContent(Png);
        photo.Headers.ContentType = new MediaTypeHeaderValue("image/png");
        using var form = new MultipartFormDataContent
        {
            { new StringContent("Trip"), "ownerType" },
            { new StringContent(tripId.ToString()), "ownerId" },
            { new StringContent("Image"), "kind" },
            { new StringContent("Hafen"), "label" },
            { photo, "file", "hafen.png" }
        };
        (await client.PostAsync($"/api/trips/{tripId}/attachments", form)).EnsureSuccessStatusCode();
    }

    [Fact]
    public async Task WhatACutOffBackupOrRestoreLeftBehind_IsGoneAfterTheNextStart()
    {
        byte[] backup;
        await using (var server = await _phone.StartAsync())
        {
            await PhoneFolder.CreateTripAsync(server, "Triest");
            backup = await WriteAsync(_phone);
        }
        await BackupOf(_phone).StageAsync(new MemoryStream(backup));
        await File.WriteAllTextAsync(Path.Combine(_phone.Data.Root, "backup-0123.db"), "half a copy");

        await using var again = await _phone.StartAsync();

        Assert.Equal(["phone"], Directory.GetFileSystemEntries(_phone.Data.Root).Select(Path.GetFileName));
        Assert.Equal(["Triest"], await PhoneFolder.TripTitlesAsync(again));
    }

    [Fact]
    public async Task ABackupWrittenWhileTheAppRuns_BringsTripsAndPhotosToANewPhone()
    {
        byte[] backup;
        await using (var server = await _phone.StartAsync())
        {
            await AddPhotoAsync(server, await PhoneFolder.CreateTripAsync(server, "Triest"));
            await PhoneFolder.CreateTripAsync(server, "Laibach");
            backup = await WriteAsync(_phone);
        }
        await using (var server = await _newPhone.StartAsync()) await PhoneFolder.CreateTripAsync(server, "Wird ersetzt");

        var restore = BackupOf(_newPhone);
        var info = await restore.StageAsync(new MemoryStream(backup));
        Assert.Equal((2, "1.2.3"), (info.Trips, info.AppVersion));
        restore.Apply();

        await using var restored = await _newPhone.StartAsync();
        Assert.Equal(["Laibach", "Triest"], await PhoneFolder.TripTitlesAsync(restored));
        Assert.Equal(
            Directory.GetFiles(_phone.Data.Uploads).Select(f => Convert.ToHexString(File.ReadAllBytes(f))),
            Directory.GetFiles(_newPhone.Data.Uploads).Select(f => Convert.ToHexString(File.ReadAllBytes(f))));
        Assert.NotEmpty(Directory.GetFiles(_newPhone.Data.Uploads));
        Assert.Equal(["phone"], Directory.GetFileSystemEntries(_newPhone.Data.Root).Select(Path.GetFileName));
    }

    public static TheoryData<string, BackupProblem> BadFiles => new()
    {
        { "empty", BackupProblem.Unreadable },
        { "photo", BackupProblem.Unreadable },
        { "other-zip", BackupProblem.Unreadable },
        { "cut-off", BackupProblem.Unreadable },
        { "no-database", BackupProblem.Unreadable },
        { "damaged-database", BackupProblem.Unreadable },
        { "leaves-the-folder", BackupProblem.Unreadable },
        { "newer-format", BackupProblem.Newer },
        { "newer-database", BackupProblem.Newer }
    };

    [Theory]
    [MemberData(nameof(BadFiles))]
    public async Task AFileThatCannotBeRestored_IsRefused_AndTheTripsStay(string kind, BackupProblem expected)
    {
        byte[] good;
        await using (var server = await _phone.StartAsync())
        {
            await PhoneFolder.CreateTripAsync(server, "Bleibt");
            good = await WriteAsync(_phone);
        }

        var bad = kind switch
        {
            "empty" => [],
            "photo" => Png,
            "other-zip" => Rewrite(good, keep: _ => false, add: archive => Add(archive, "notes.txt", "hello")),
            "cut-off" => good[..(good.Length / 2)],
            "no-database" => Rewrite(good, keep: name => name != PhoneData.DatabaseName),
            "damaged-database" => Rewrite(good, keep: name => name != PhoneData.DatabaseName, add: archive => Add(archive, PhoneData.DatabaseName, "broken")),
            "leaves-the-folder" => Rewrite(good, keep: _ => true, add: archive => Add(archive, "../../outside.txt", "x")),
            "newer-format" => Rewrite(good, keep: name => name != "wegmarkerl-backup.json",
                add: archive => Add(archive, "wegmarkerl-backup.json", """{"format":2,"appVersion":"9.0.0","createdAt":"2027-01-01T00:00:00Z","trips":1}""")),
            _ => WithNewerDatabase(good)
        };

        var restore = BackupOf(_phone);
        var error = await Assert.ThrowsAsync<BackupException>(() => restore.StageAsync(new MemoryStream(bad)));

        Assert.Equal(expected, error.Problem);
        Assert.Equal(["phone"], Directory.GetFileSystemEntries(_phone.Data.Root).Select(Path.GetFileName));
        await using var again = await _phone.StartAsync();
        Assert.Equal(["Bleibt"], await PhoneFolder.TripTitlesAsync(again));
    }

    [Fact]
    public async Task WhatDoesNotBelongInABackup_IsNotKept()
    {
        byte[] backup;
        await using (var server = await _phone.StartAsync())
        {
            await PhoneFolder.CreateTripAsync(server, "Triest");
            backup = await WriteAsync(_phone);
        }
        var crafted = Rewrite(backup, keep: _ => true, add: archive =>
        {
            Add(archive, "appsettings.json", """{"Wegmarkerl":{"AllowPrivateProviderUrls":true}}""");
            Add(archive, "more/appsettings.json", "{}");
        });

        var restore = BackupOf(_newPhone);
        await restore.StageAsync(new MemoryStream(crafted));
        restore.Apply();

        Assert.Equal(["keys", PhoneData.DatabaseName], Directory.GetFileSystemEntries(_newPhone.Data.Live).Select(Path.GetFileName).Order());
        await using var restored = await _newPhone.StartAsync();
        Assert.Equal(["Triest"], await PhoneFolder.TripTitlesAsync(restored));
    }

    [Fact]
    public async Task ARestoreCutOffBetweenTheFolders_BringsTheOldTripsBack()
    {
        await using (var server = await _phone.StartAsync()) await PhoneFolder.CreateTripAsync(server, "Bleibt");
        Directory.Move(_phone.Data.Live, Path.Combine(_phone.Data.Root, "phone-before-restore"));

        await using var again = await _phone.StartAsync();

        Assert.Equal(["Bleibt"], await PhoneFolder.TripTitlesAsync(again));
    }

    [Fact]
    public async Task ABackupTheAppCannotStartWith_BringsTheOldTripsBack()
    {
        byte[] backup;
        await using (var server = await _phone.StartAsync())
        {
            await PhoneFolder.CreateTripAsync(server, "Triest");
            backup = WithDatabaseChange(await WriteAsync(_phone), "DROP TABLE users");
        }
        await using (var server = await _newPhone.StartAsync()) await PhoneFolder.CreateTripAsync(server, "Bleibt");
        var restore = BackupOf(_newPhone);
        await restore.StageAsync(new MemoryStream(backup));
        restore.Apply();

        await using var again = await _newPhone.StartAsync();

        Assert.True(again.RestoreUndone);
        Assert.Equal(["Bleibt"], await PhoneFolder.TripTitlesAsync(again));
        Assert.Equal(["phone"], Directory.GetFileSystemEntries(_newPhone.Data.Root).Select(Path.GetFileName));
    }

    [Fact]
    public async Task ABrokenBackupThatIsOnlyHalfRemoved_StillBringsTheOldTripsBack()
    {
        byte[] backup;
        await using (await _phone.StartAsync()) backup = WithDatabaseChange(await WriteAsync(_phone), "DROP TABLE users");
        await using (var server = await _newPhone.StartAsync()) await PhoneFolder.CreateTripAsync(server, "Bleibt");
        var restore = BackupOf(_newPhone);
        await restore.StageAsync(new MemoryStream(backup));
        restore.Apply();
        // Stands for Android ending the app in the middle of the removal: everything else is gone, this file is not.
        var stuck = Directory.CreateDirectory(Path.Combine(_newPhone.Data.Uploads, "stuck")).FullName;
        await File.WriteAllTextAsync(Path.Combine(stuck, "photo.jpg"), "photo");
        const UnixFileMode readOnly = UnixFileMode.UserRead | UnixFileMode.UserExecute;
        File.SetUnixFileMode(stuck, readOnly);
        await Assert.ThrowsAnyAsync<Exception>(() => _newPhone.StartAsync());
        foreach (var left in Directory.GetDirectories(_newPhone.Data.Root, "stuck", SearchOption.AllDirectories))
        {
            File.SetUnixFileMode(left, readOnly | UnixFileMode.UserWrite);
        }

        await using var again = await _newPhone.StartAsync();

        Assert.Equal(["Bleibt"], await PhoneFolder.TripTitlesAsync(again));
        Assert.Equal(["phone"], Directory.GetFileSystemEntries(_newPhone.Data.Root).Select(Path.GetFileName));
    }

    [Fact]
    public async Task TheOldTrips_AreKeptUntilTheAppHasStartedWithTheBackup()
    {
        byte[] backup;
        await using (var server = await _phone.StartAsync())
        {
            await PhoneFolder.CreateTripAsync(server, "Triest");
            backup = await WriteAsync(_phone);
        }
        await using (var server = await _newPhone.StartAsync()) await PhoneFolder.CreateTripAsync(server, "Alt");
        var restore = BackupOf(_newPhone);
        await restore.StageAsync(new MemoryStream(backup));

        restore.Apply();
        Assert.Equal(["phone", "phone-before-restore"], Directory.GetFileSystemEntries(_newPhone.Data.Root).Select(Path.GetFileName).Order());

        await using var again = await _newPhone.StartAsync();
        Assert.False(again.RestoreUndone);
        Assert.Equal(["Triest"], await PhoneFolder.TripTitlesAsync(again));
        Assert.Equal(["phone"], Directory.GetFileSystemEntries(_newPhone.Data.Root).Select(Path.GetFileName));
    }

    private static byte[] Rewrite(byte[] zip, Func<string, bool> keep, Action<ZipArchive>? add = null)
    {
        using var result = new MemoryStream();
        result.Write(zip);
        using (var archive = new ZipArchive(result, ZipArchiveMode.Update, leaveOpen: true))
        {
            foreach (var entry in archive.Entries.Where(e => !keep(e.FullName)).ToList()) entry.Delete();
            add?.Invoke(archive);
        }
        return result.ToArray();
    }

    private static void Add(ZipArchive archive, string name, string text)
    {
        using var stream = archive.CreateEntry(name).Open();
        stream.Write(Encoding.UTF8.GetBytes(text));
    }

    private byte[] WithNewerDatabase(byte[] zip) =>
        WithDatabaseChange(zip, """INSERT INTO "__EFMigrationsHistory" VALUES ('20990101000000_FromTheFuture', '20.0.0')""");

    private byte[] WithDatabaseChange(byte[] zip, string sql)
    {
        var path = Path.Combine(_newPhone.Data.Root, "changed.db");
        Directory.CreateDirectory(_newPhone.Data.Root);
        using (var archive = new ZipArchive(new MemoryStream(zip))) archive.GetEntry(PhoneData.DatabaseName)!.ExtractToFile(path);
        using (var connection = new SqliteConnection($"Data Source={path};Pooling=False"))
        {
            connection.Open();
            using var command = connection.CreateCommand();
            command.CommandText = $"PRAGMA foreign_keys = OFF; {sql}";
            command.ExecuteNonQuery();
        }
        var changed = Rewrite(zip, name => name != PhoneData.DatabaseName, archive => archive.CreateEntryFromFile(path, PhoneData.DatabaseName));
        File.Delete(path);
        return changed;
    }

    public void Dispose()
    {
        _phone.Dispose();
        _newPhone.Dispose();
    }
}
