using Android;
using Android.App;
using Android.Content;
using Android.Content.PM;
using Android.Content.Res;
using Android.Graphics;
using Android.OS;
using Android.Provider;
using Android.Runtime;
using Android.Views;
using Android.Webkit;
using Android.Widget;
using AndroidX.Activity;
using AndroidX.Core.View;
using AndroidX.WebKit;
using Wegmarkerl.Android.Files;
using Wegmarkerl.Android.Web;
using Wegmarkerl.Mobile;
using ActivityFlags = Android.Content.ActivityFlags;
using Uri = Android.Net.Uri;

namespace Wegmarkerl.Android;

[Activity(
    Name = "io.github.dracacula.wegmarkerl.MainActivity",
    MainLauncher = true,
    Exported = true,
    LaunchMode = LaunchMode.SingleTask,
    Theme = "@style/Theme.Wegmarkerl",
    WindowSoftInputMode = SoftInput.AdjustResize,
    // The page keeps its place and unsaved text when the phone is turned or the theme changes.
    ConfigurationChanges = ConfigChanges.Orientation | ConfigChanges.ScreenSize | ConfigChanges.SmallestScreenSize |
                           ConfigChanges.ScreenLayout | ConfigChanges.Density | ConfigChanges.FontScale | ConfigChanges.UiMode |
                           ConfigChanges.Keyboard | ConfigChanges.KeyboardHidden | ConfigChanges.Navigation | ConfigChanges.LayoutDirection)]
[MetaData("android.app.shortcuts", Resource = "@xml/shortcuts")]
public sealed partial class MainActivity : ComponentActivity
{
    private const string PageExtra = "page";
    private const string ShownOriginState = "shown-origin";
    private const int LocationRequest = 1;
    private const int NothingReceivedYet = 10;
    private const int FirstWebViewWithKeyboardRoom = 139;
    private static readonly TimeSpan LongestSplash = TimeSpan.FromSeconds(20);
    private static readonly TimeSpan ServerAnswersWithin = TimeSpan.FromSeconds(8);
    private static readonly TimeSpan InstallerAnswersWithin = TimeSpan.FromSeconds(10);

    private AppHost _host = null!;
    private AppBridge _bridge = null!;
    private FrameLayout _root = null!;
    private WebView _web = null!;
    private FileActions _files = null!;
    private string? _pageOrigin;
    private IReadOnlyList<string> _bridgedOrigins = [];
    private Action<bool>? _locationAnswer;
    private bool _splash = true;
    /// <summary>The first page from this address leaves nothing behind it for the Back button.</summary>
    private string? _forgetBefore;
    private Java.Lang.IRunnable _noInstallAnswer = null!;
    private int _serverLoads;

    internal FilePicker Picker { get; private set; } = null!;
    internal string? PhoneOrigin => _host.Server?.Origin;
    internal string? ServerOrigin => _host.Settings.Mode == AppMode.Server ? _host.Settings.ServerOrigin : null;

    protected override void OnCreate(Bundle? savedInstanceState)
    {
        base.OnCreate(savedInstanceState);
        _host = AppHost.For(this);
        _bridge = new AppBridge(this, e => global::Android.Util.Log.Warn(LogcatLogs.Tag, $"A request from the page failed: {e}"));
        _files = new FileActions(this, _host.SignedInHttp);
        Picker = new FilePicker(this);

        _noInstallAnswer = new Java.Lang.Runnable(_host.Updates.StopWaitingForAnswer);

        BuildScreen();
        OnBackPressedDispatcher.AddCallback(this, new BackThroughPages(this));
        _host.UpdateChanged += SendUpdate;

        // Android hands out the first intent again when it brings the app back later.
        _ = OpenFirstPageAsync(savedInstanceState is null ? Intent : null, savedInstanceState);
    }

    protected override void OnResume()
    {
        base.OnResume();
        _web.OnResume();
        _host.LookForUpdate();
        _ = Task.Run(_host.Updates.ContinueAfterSettingsAsync);
        if (_host.Updates.State.Step == UpdateStep.Installing) _root.PostDelayed(_noInstallAnswer, (long)InstallerAnswersWithin.TotalMilliseconds);
    }

    protected override void OnPause()
    {
        _web.OnPause();
        _root.RemoveCallbacks(_noInstallAnswer);
        // Otherwise a sign-in from the last half minute is lost when Android ends the app.
        CookieManager.Instance!.Flush();
        base.OnPause();
    }

    protected override void OnDestroy()
    {
        _host.UpdateChanged -= SendUpdate;
        _root.RemoveAllViews();
        _web.Destroy();
        base.OnDestroy();
    }

    protected override void OnSaveInstanceState(Bundle outState)
    {
        base.OnSaveInstanceState(outState);
        _web.SaveState(outState);
        outState.PutString(ShownOriginState, ShownOrigin);
    }

    protected override void OnNewIntent(Intent? intent)
    {
        base.OnNewIntent(intent);
        if (PageAskedFor(intent) is { } page) OpenPage(page);
    }

    public override void OnConfigurationChanged(Configuration newConfig)
    {
        base.OnConfigurationChanged(newConfig);
        // The web view reads the system's text size only when it is created.
        _web.Settings.TextZoom = (int)Math.Round(newConfig.FontScale * 100);
    }

    protected override void OnActivityResult(int requestCode, [GeneratedEnum] Result resultCode, Intent? data)
    {
        base.OnActivityResult(requestCode, resultCode, data);
        if (Picker.OnResult(requestCode, resultCode, data)) return;
        // Android ended the app while the person chose a place. The new file is empty and must not look like a backup.
        if (requestCode != FilePicker.NewFileRequest || data?.Data is not { } empty) return;
        DeleteUnfinished(empty);
        Say(Resource.String.backup_not_saved);
    }

    // ---- Screen -----------------------------------------------------------------------------------------------------

    private void BuildScreen()
    {
        _web = new WebView(this);
        var settings = _web.Settings;
        settings.JavaScriptEnabled = true;
        settings.DomStorageEnabled = true;
        settings.AllowFileAccess = false;
        settings.AllowContentAccess = false;
        settings.MixedContentMode = MixedContentHandling.NeverAllow;
        settings.SetSupportMultipleWindows(true);
        settings.SetGeolocationEnabled(true);
        CookieManager.Instance!.SetAcceptThirdPartyCookies(_web, false);
        _web.SetWebViewClient(new PageRules(this));
        _web.SetWebChromeClient(new PageRequests(this));
        _web.Download += async (_, e) => await SaveDownloadAsync(e);
#if INSPECTABLE_WEBVIEW
        WebView.SetWebContentsDebuggingEnabled(true);
#endif

        _root = new FrameLayout(this);
        _root.AddView(_web, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MatchParent, ViewGroup.LayoutParams.MatchParent));
        SetContentView(_root);
        WindowCompat.SetDecorFitsSystemWindows(Window!, false);
        ViewCompat.SetOnApplyWindowInsetsListener(_root, new RoomForSystemBars(WebMakesRoomForKeyboard));
        Paint(IsNight, GetColor(Resource.Color.canvas));

        _root.ViewTreeObserver!.AddOnPreDrawListener(new SplashUntilReady(this));
        _root.PostDelayed(() => _splash = false, (long)LongestSplash.TotalMilliseconds);
    }

    /// <summary>Older web views leave the field behind the keyboard, so for them the whole page gets smaller.</summary>
    private bool WebMakesRoomForKeyboard =>
        WebViewCompat.GetCurrentWebViewPackage(this)?.VersionName?.Split('.')[0] is { } major &&
        int.TryParse(major, out var version) && version >= FirstWebViewWithKeyboardRoom;

    private bool IsNight => (Resources!.Configuration!.UiMode & global::Android.Content.Res.UiMode.NightMask) == global::Android.Content.Res.UiMode.NightYes;

    private void Paint(bool dark, int canvas)
    {
        _root.SetBackgroundColor(new Color(canvas));
        _web.SetBackgroundColor(new Color(canvas));
        var bars = WindowCompat.GetInsetsController(Window!, _root)!;
        bars.AppearanceLightStatusBars = !dark;
        bars.AppearanceLightNavigationBars = !dark;
    }

    internal void PageIsVisible()
    {
        _splash = false;
        if (_forgetBefore is null || ShownOrigin != _forgetBefore) return;
        _forgetBefore = null;
        _web.ClearHistory();
    }

    // ---- Which page -------------------------------------------------------------------------------------------------

    private async Task OpenFirstPageAsync(Intent? intent, Bundle? saved)
    {
        try
        {
            var asked = PageAskedFor(intent);
            if (_host.Settings.Mode == AppMode.Server && asked is null)
            {
                AllowPages();
                if (!ShowAgain(saved, ServerOrigin)) LoadServer();
                return;
            }

            await StartPhoneAsync();
            if (asked is not null) LoadPhonePage(asked);
            else if (_host.Settings.Mode == AppMode.New) LoadPhonePage("start");
            else if (!ShowAgain(saved, PhoneOrigin)) _web.LoadUrl(_host.Server!.Origin);
        }
        catch (Exception e) when (e is not OutOfMemoryException)
        {
            ShowStartFailure(e);
        }
    }

    /// <summary>Any app may start this one with whatever it likes in the intent.</summary>
    private static string? PageAskedFor(Intent? intent) => intent?.GetStringExtra(PageExtra) is { } page && AppBridge.IsPage(page) ? page : null;

    private string? ShownOrigin => _web.Url is { } url && Uri.Parse(url) is { } shown ? OriginOf(shown) : null;

    /// <summary>Only a page whose address is still in use: another app may be listening on an earlier port by now.</summary>
    private bool ShowAgain(Bundle? saved, string? origin) =>
        saved is not null && saved.GetString(ShownOriginState) == origin && _web.RestoreState(saved) is not null;

    private async Task StartPhoneAsync()
    {
        var server = await Task.Run(_host.StartServerAsync);
        var cookies = CookieManager.Instance!;
        cookies.SetCookie(server.Origin, server.AccessCookie);
        AllowPages();
    }

    /// <summary>The access key opens everything on the phone, so a server's page may not point the app at the phone's address.</summary>
    internal bool IsForShownPage(Uri target) => OriginOf(target) is { } origin && IsOurs(origin) && (origin != PhoneOrigin || ShownOrigin == PhoneOrigin);

    internal bool IsOurs(string? origin) => origin is not null && (origin == PhoneOrigin || origin == ServerOrigin);

    /// <summary>
    /// Only pages from the phone and from the connected server get the bridge at all. Renewing it cuts off the page
    /// on screen for good, so that happens only for a new address, whose page is loaded next.
    /// </summary>
    private void AllowPages()
    {
        if (!WebViewFeature.IsFeatureSupported(WebViewFeature.WebMessageListener)) return;
        var origins = new[] { PhoneOrigin, ServerOrigin }.OfType<string>().ToList();
        if (origins.All(_bridgedOrigins.Contains)) return;
        WebViewCompat.RemoveWebMessageListener(_web, AppBridge.ObjectName);
        WebViewCompat.AddWebMessageListener(_web, AppBridge.ObjectName, origins, new Messages(this));
        _bridgedOrigins = origins;
    }

    /// <summary>
    /// Reaches the page only while it is still the one from <paramref name="origin"/>. A reply proxy would crash the
    /// web view once its page is gone.
    /// </summary>
    private void Tell(string origin, string message) =>
        RunOnUiThread(() =>
        {
            if (!IsDestroyed && IsOurs(origin)) _web.PostWebMessage(new WebMessage(message), Uri.Parse(origin)!);
        });

    private void LoadServer()
    {
        var load = ++_serverLoads;
        _web.LoadUrl(_host.Settings.ServerOrigin!);
        // Without this limit a server that swallows the request keeps the person waiting for minutes.
        _root.PostDelayed(() =>
        {
            if (load != _serverLoads || _web.Progress > NothingReceivedYet || ServerOrigin is null || Uri.Parse(_web.Url ?? ServerOrigin) is not { } url || OriginOf(url) != ServerOrigin) return;
            _web.StopLoading();
            PageFailed(url);
        }, (long)ServerAnswersWithin.TotalMilliseconds);
    }

    private void LoadPhonePage(string page) => _web.LoadUrl($"{_host.Server!.Origin}/app/{page}");

    internal void PageFailed(Uri url)
    {
        if (OriginOf(url) != ServerOrigin || ServerOrigin is null) return;
        OpenPage("unreachable", forgetBefore: true);
    }

    private void ShowStartFailure(Exception error)
    {
        global::Android.Util.Log.Error(LogcatLogs.Tag, $"The app could not start: {error}");
        _splash = false;
        new AlertDialog.Builder(this)
            .SetTitle(Resource.String.start_failed_title)!
            .SetMessage(Resource.String.start_failed_text)!
            .SetPositiveButton(Resource.String.try_again, (_, _) => _ = OpenFirstPageAsync(null, null))!
            .SetNegativeButton(Resource.String.close, (_, _) => Finish())!
            .SetCancelable(false)!
            .Show();
    }

    internal static string? OriginOf(Uri url) =>
        url is { Scheme: { } scheme, EncodedAuthority: { Length: > 0 } authority } ? $"{scheme}://{authority}".ToLowerInvariant() : null;

    // ---- Leaving the app --------------------------------------------------------------------------------------------

    internal void OpenNewWindow(Uri target)
    {
        var ours = IsForShownPage(target);
        if (ours && target.Path?.StartsWith("/api/", StringComparison.Ordinal) == true) _ = OpenFileAsync(target.ToString()!);
        else if (ours && OriginOf(target) == PhoneOrigin) _web.LoadUrl(target.ToString()!);
        else OpenOutside(target);
    }

    internal void OpenOutside(Uri target)
    {
        if (target.Scheme is not ("https" or "http" or "mailto" or "tel" or "geo")) return;
        try
        {
            StartActivity(new Intent(Intent.ActionView, target).AddFlags(ActivityFlags.NewTask));
        }
        catch (ActivityNotFoundException)
        {
            Say(Resource.String.no_app_for_this);
        }
    }

    private async Task OpenFileAsync(string url)
    {
        if (!await _files.OpenAsync(url)) Say(Resource.String.file_not_opened);
    }

    private async Task SaveDownloadAsync(DownloadEventArgs e)
    {
        if (e.Url is not { } url || Uri.Parse(url) is not { } target) return;
        if (!IsForShownPage(target))
        {
            OpenOutside(target);
            return;
        }
        // A PDF shown inside a page. The web view cannot do that and reports it as a download.
        var isAttachment = e.ContentDisposition?.StartsWith("attachment", StringComparison.OrdinalIgnoreCase) == true;
        if (e.Mimetype == "application/pdf" && !isAttachment)
        {
            await OpenFileAsync(url);
            return;
        }
        var saved = await _files.SaveToDownloadsAsync(url, e.ContentDisposition, e.Mimetype);
        Say(saved ? Resource.String.saved_to_downloads : Resource.String.file_not_saved);
    }

    private void Say(int text) => RunOnUiThread(() => Toast.MakeText(this, text, ToastLength.Long)!.Show());

    // ---- Location ---------------------------------------------------------------------------------------------------

    internal void AskForLocation(Action<bool> answer)
    {
        if (CheckSelfPermission(Manifest.Permission.AccessFineLocation) == Permission.Granted ||
            CheckSelfPermission(Manifest.Permission.AccessCoarseLocation) == Permission.Granted)
        {
            answer(true);
            return;
        }
        _locationAnswer?.Invoke(false);
        _locationAnswer = answer;
        RequestPermissions([Manifest.Permission.AccessFineLocation, Manifest.Permission.AccessCoarseLocation], LocationRequest);
    }

    public override void OnRequestPermissionsResult(int requestCode, string[] permissions, [GeneratedEnum] Permission[] grantResults)
    {
        base.OnRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode != LocationRequest) return;
        _locationAnswer?.Invoke(grantResults.Contains(Permission.Granted));
        _locationAnswer = null;
    }

    // ---- Small Android listeners ------------------------------------------------------------------------------------

    private sealed class Messages(MainActivity activity) : Java.Lang.Object, WebViewCompat.IWebMessageListener
    {
        public async void OnPostMessage(WebView? view, WebMessageCompat? message, Uri? sourceOrigin, bool isMainFrame, JavaScriptReplyProxy? replyProxy)
        {
            if (!isMainFrame || message is null || sourceOrigin is null || OriginOf(sourceOrigin) is not { } origin || !activity.IsOurs(origin)) return;
            activity._pageOrigin = origin;
            var answer = await activity._bridge.HandleAsync(message.Data, fromPhonePages: origin == activity.PhoneOrigin);
            if (answer is not null) activity.Tell(origin, answer);
        }
    }

    private sealed class BackThroughPages(MainActivity activity) : OnBackPressedCallback(true)
    {
        public override void HandleOnBackPressed()
        {
            if (activity._web.CanGoBack()) activity._web.GoBack();
            else activity.MoveTaskToBack(true);
        }
    }

    private sealed class RoomForSystemBars(bool webMakesRoomForKeyboard) : Java.Lang.Object, IOnApplyWindowInsetsListener
    {
        public WindowInsetsCompat OnApplyWindowInsets(View? view, WindowInsetsCompat? insets)
        {
            var types = WindowInsetsCompat.Type.SystemBars() | WindowInsetsCompat.Type.DisplayCutout();
            if (!webMakesRoomForKeyboard) types |= WindowInsetsCompat.Type.Ime();
            var room = insets!.GetInsets(types)!;
            view!.SetPadding(room.Left, room.Top, room.Right, room.Bottom);
            // The rest is the keyboard. The web view scrolls to the field like Chrome does, and the page keeps its size.
            return insets.Inset(room)!;
        }
    }

    private sealed class SplashUntilReady(MainActivity activity) : Java.Lang.Object, ViewTreeObserver.IOnPreDrawListener
    {
        public bool OnPreDraw()
        {
            if (activity._splash) return false;
            activity._root.ViewTreeObserver!.RemoveOnPreDrawListener(this);
            return true;
        }
    }
}
