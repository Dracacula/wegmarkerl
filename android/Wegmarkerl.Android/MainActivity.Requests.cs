using Android.App;
using Android.Content;
using Android.Graphics;
using Android.Provider;
using Android.Webkit;
using Wegmarkerl.Mobile;
using Uri = Android.Net.Uri;

namespace Wegmarkerl.Android;

/// <summary>What pages may ask the app for. <see cref="AppBridge"/> decides which page may ask for what.</summary>
public sealed partial class MainActivity : IAppShell
{
    AppState IAppShell.State()
    {
        var settings = _host.Settings;
        var trips = _host.Data.CountTrips();
        var offerCopy = settings.Mode == AppMode.Server && trips > 0 && !settings.CopyOfferedFor.Contains(settings.ServerOrigin!);
        return new AppState(settings.Mode, settings.ServerOrigin, _host.Version, trips, offerCopy, _host.Updates.State);
    }

    public async void OpenPage(string page)
    {
        try
        {
            await StartPhoneAsync();
            LoadPhonePage(page);
        }
        catch (Exception e) when (e is not OutOfMemoryException)
        {
            ShowStartFailure(e);
        }
    }

    void IAppShell.SetTheme(bool dark, string canvas)
    {
        if (canvas.Length == 7 && canvas[0] == '#' && canvas.Skip(1).All(char.IsAsciiHexDigit)) Paint(dark, Color.ParseColor(canvas));
    }

    void IAppShell.DeclineCopy()
    {
        if (ServerOrigin is null) return;
        _host.Settings.CopyOfferedFor.Add(ServerOrigin);
        _host.Settings.Save();
    }

    Task IAppShell.CheckUpdateAsync() => _host.Updates.CheckAsync(asked: true);

    Task IAppShell.InstallUpdateAsync()
    {
        // The page follows the progress through events, so it does not wait for the whole download.
        _ = Task.Run(_host.Updates.InstallAsync);
        return Task.CompletedTask;
    }

    void IAppShell.CancelUpdate() => _host.Updates.Cancel();

    void IAppShell.OpenInstallSettings() =>
        StartActivity(new Intent(Settings.ActionManageUnknownAppSources, Uri.Parse($"package:{PackageName}")));

    async Task<bool> IAppShell.OpenFileAsync(string name, string type, byte[] content)
    {
        // Only what a ticket can be. Anything else could start an app the person did not expect.
        var opened = (type == "application/pdf" || type.StartsWith("image/", StringComparison.Ordinal)) &&
                     await _files.OpenAsync(name, type, new MemoryStream(content));
        if (!opened) Say(Resource.String.file_not_opened);
        return opened;
    }

    Task<ProbeResult> IAppShell.CheckServerAsync(string address) => new ServerProbe(_host.Http).CheckAsync(address);

    void IAppShell.OpenServer(string origin)
    {
        if (!System.Uri.TryCreate(origin, UriKind.Absolute, out var address) || !ServerAddress.IsAllowed(address)) return;
        _host.Settings.Mode = AppMode.Server;
        _host.Settings.ServerOrigin = address.GetLeftPart(UriPartial.Authority);
        _host.Settings.Save();
        AllowPages();
        LoadServer();
        ForgetPagesBefore();
    }

    /// <summary>The asking page is already one of the phone's own and opens the trip list itself.</summary>
    void IAppShell.UsePhone()
    {
        _host.Settings.Mode = AppMode.Phone;
        _host.Settings.Save();
        AllowPages();
        _web.ClearHistory();
    }

    async Task<SaveOutcome> IAppShell.BackUpAsync()
    {
        var create = new Intent(Intent.ActionCreateDocument).AddCategory(Intent.CategoryOpenable)!.SetType("application/zip")!;
        create.PutExtra(Intent.ExtraTitle, $"Wegmarkerl {DateTime.Now:yyyy-MM-dd}.zip");
        if ((await Picker.AskAsync(create))?.Data is not { } target) return SaveOutcome.Cancelled;

        try
        {
            await Task.Run(async () =>
            {
                await using var output = ContentResolver!.OpenOutputStream(target, "wt") ?? throw new IOException("No access to the chosen file.");
                await _host.Backup.WriteAsync(output);
            });
            return SaveOutcome.Saved;
        }
        catch (Exception e) when (e is IOException or Java.Lang.SecurityException or Microsoft.Data.Sqlite.SqliteException)
        {
            global::Android.Util.Log.Warn(LogcatLogs.Tag, $"Backup not written: {e}");
            // Half a backup must not look like one.
            try
            {
                DocumentsContract.DeleteDocument(ContentResolver!, target);
            }
            catch (Exception notDeleted) when (notDeleted is Java.IO.FileNotFoundException or Java.Lang.UnsupportedOperationException or Java.Lang.SecurityException)
            {
                global::Android.Util.Log.Warn(LogcatLogs.Tag, $"Unfinished backup left behind: {notDeleted.Message}");
            }
            return SaveOutcome.Failed;
        }
    }

    async Task<PickedBackup> IAppShell.PickBackupAsync()
    {
        var open = new Intent(Intent.ActionOpenDocument).AddCategory(Intent.CategoryOpenable)!.SetType("*/*")!;
        if ((await Picker.AskAsync(open))?.Data is not { } source) return PickedBackup.Nothing;

        var copy = System.IO.Path.Combine(CacheDir!.AbsolutePath, "restore.zip");
        try
        {
            return await Task.Run(async () =>
            {
                await using (var input = ContentResolver!.OpenInputStream(source) ?? throw new IOException("No access to the chosen file."))
                await using (var file = File.Create(copy)) await input.CopyToAsync(file);
                await using var zip = File.OpenRead(copy);
                return new PickedBackup(await _host.Backup.StageAsync(zip), null);
            });
        }
        catch (BackupException e)
        {
            return new PickedBackup(null, e.Problem);
        }
        catch (Exception e) when (e is IOException or Java.Lang.SecurityException)
        {
            return new PickedBackup(null, BackupProblem.Unreadable);
        }
        finally
        {
            File.Delete(copy);
        }
    }

    async Task IAppShell.RestoreAsync()
    {
        var before = _host.Server?.Origin;
        try
        {
            await Task.Run(async () =>
            {
                await _host.StopServerAsync();
                _host.Backup.Apply();
            });
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            global::Android.Util.Log.Error(LogcatLogs.Tag, $"Backup not restored: {e}");
            throw new InvalidOperationException("The backup was not restored.", e);
        }
        finally
        {
            await StartPhoneAsync();
            // Normally the port stays the same and the page goes on by itself.
            if (_host.Server!.Origin != before) _web.LoadUrl(_host.Server.Origin);
        }
    }

    void IAppShell.DiscardBackup() => _host.Backup.Discard();

    async Task<IReadOnlyList<CopyTrip>> IAppShell.ListTripsAsync()
    {
        var server = _host.Settings.ServerOrigin ?? string.Empty;
        return [.. (await Copier().ListAsync()).Select(t => new CopyTrip(t.Id, t.Title, t.StartDate, t.EndDate, _host.Settings.WasCopied(server, t.Id)))];
    }

    async Task<CopyOutcome> IAppShell.CopyTripAsync(Guid id)
    {
        if (ServerOrigin is not { } server) return CopyOutcome.SignedOut;
        var outcome = await Task.Run(() => Copier().CopyAsync(id));
        if (outcome == CopyOutcome.Copied)
        {
            _host.Settings.RememberCopy(server, id);
            _host.Settings.CopyOfferedFor.Add(server);
            _host.Settings.Save();
        }
        return outcome;
    }

    private TripCopier Copier()
    {
        var server = _host.Settings.ServerOrigin ?? "https://no-server.invalid";
        return new TripCopier(_host.Server!.Services, _host.Http, server, () => CookieManager.Instance!.GetCookie(server));
    }

    private void SendUpdate(UpdateState state) => RunOnUiThread(() =>
    {
        try
        {
            _page?.PostMessage(AppBridge.Event("update", state));
        }
        catch (Java.Lang.IllegalStateException)
        {
            // That page is gone; the next one asks for the state itself.
        }
    });
}
