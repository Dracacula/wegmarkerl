using System.Globalization;
using System.Net;
using Android.Content;
using Wegmarkerl.Mobile;

namespace Wegmarkerl.Android;

/// <summary>What outlives a screen: Android may recreate the activity while the process and the server go on.</summary>
internal sealed class AppHost
{
    private const string ReleasesUrl = "https://github.com/Dracacula/wegmarkerl/releases";
    private static readonly TimeSpan UpdateCheckEvery = TimeSpan.FromHours(12);
    private static AppHost? _current;
    private readonly SemaphoreSlim _starting = new(1, 1);
    private readonly Context _context;
    private readonly string _webRoot;
    private readonly string _installed;
    private DateTime _lastUpdateCheck;

    private AppHost(Context context)
    {
        _context = context;
        var files = context.FilesDir!.AbsolutePath;
        var package = context.PackageManager!.GetPackageInfo(context.PackageName!, 0)!;
        Version = package.VersionName ?? "0.0.0";
        VersionCode = (int)package.LongVersionCode;
        _installed = package.LastUpdateTime.ToString(CultureInfo.InvariantCulture);
        Data = new PhoneData(files);
        Settings = AppSettings.Load(Path.Combine(files, "app.json"));
        Http = new HttpClient(new SocketsHttpHandler
        {
            UseCookies = false,
            AutomaticDecompression = DecompressionMethods.All,
            ConnectTimeout = TimeSpan.FromSeconds(8)
        })
        { Timeout = TimeSpan.FromMinutes(10) };
        Http.DefaultRequestHeaders.UserAgent.ParseAdd($"WegmarkerlAndroid/{VersionCode}");
        var updates = Path.Combine(context.CacheDir!.AbsolutePath, "update");
        // The APK this version was installed from, or a download that was cut off.
        if (Directory.Exists(updates)) Directory.Delete(updates, recursive: true);
        _webRoot = Path.Combine(context.NoBackupFilesDir!.AbsolutePath, "web");
        Updates = new UpdateFlow(
            new AppUpdate(Http, ReleasesUrl, VersionCode),
            new Updates.ApkInstaller(context),
            updates,
            state => UpdateChanged?.Invoke(state));
    }

    public static AppHost For(Context context) => _current ??= new AppHost(context.ApplicationContext!);
    public static AppHost? Current => _current;

    public string Version { get; }
    public int VersionCode { get; }
    public PhoneData Data { get; }
    public AppSettings Settings { get; }
    public HttpClient Http { get; }
    public UpdateFlow Updates { get; }
    public PhoneServer? Server { get; private set; }
    public PhoneBackup Backup => new(Data, Version, TimeProvider.System);
    public event Action<UpdateState>? UpdateChanged;

    /// <summary>Quietly, on a start and when the app comes back after a longer time.</summary>
    public void LookForUpdate()
    {
        if (DateTime.UtcNow - _lastUpdateCheck < UpdateCheckEvery) return;
        _lastUpdateCheck = DateTime.UtcNow;
        _ = Task.Run(() => Updates.CheckAsync(asked: false));
    }

    public async Task<PhoneServer> StartServerAsync()
    {
        await _starting.WaitAsync();
        try
        {
            return Server ??= await StartAsync();
        }
        finally
        {
            _starting.Release();
        }
    }

    /// <summary>Stops, replaces and starts in one go, so that nothing starts the server in between.</summary>
    /// <exception cref="BackupException">The app cannot start with this backup, and the trips from before are back.</exception>
    public async Task RestoreAsync()
    {
        await _starting.WaitAsync();
        try
        {
            if (Server is not null) await Server.DisposeAsync();
            Server = null;
            Backup.Apply();
            Server = await StartAsync();
            if (Server.RestoreUndone) throw new BackupException(BackupProblem.Unreadable);
        }
        finally
        {
            _starting.Release();
        }
    }

    private async Task<PhoneServer> StartAsync()
    {
        var web = new WebAppFiles(_webRoot, _installed);
        if (!web.AreCurrent)
        {
            await using var packed = _context.Assets!.Open("web.zip");
            await web.UnpackAsync(packed);
        }
        var language = Java.Util.Locale.Default.Language ?? "en";
        var server = await PhoneServer.StartAsync(new PhoneServerOptions(
            Data, web.Folder, Version, language, _context.GetString(Resource.String.owner_name)!, Settings.PhonePort, new LogcatLogs()));
        if (Settings.PhonePort != server.Port)
        {
            Settings.PhonePort = server.Port;
            Settings.Save();
        }
        return server;
    }
}
