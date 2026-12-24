using Android.OS;
using Android.Util;
using Android.Webkit;
using Uri = Android.Net.Uri;

namespace Wegmarkerl.Android.Web;

/// <summary>What pages ask the browser for: new windows, files, the location.</summary>
internal sealed class PageRequests(MainActivity activity) : WebChromeClient
{
    public override bool OnCreateWindow(WebView? view, bool isDialog, bool isUserGesture, Message? resultMsg)
    {
        if (view is null || resultMsg?.Obj is not WebView.WebViewTransport transport || !isUserGesture) return false;

        // The address of the new window is only known once it starts to load, so a hidden view catches it.
        var catcher = new WebView(activity);
        catcher.SetWebViewClient(new NewWindow(activity));
        transport.WebView = catcher;
        resultMsg.SendToTarget();
        return true;
    }

    public override bool OnShowFileChooser(WebView? webView, IValueCallback? filePathCallback, FileChooserParams? fileChooserParams)
    {
        if (filePathCallback is null || fileChooserParams is null) return false;
        _ = AnswerAsync();
        return true;

        async Task AnswerAsync()
        {
            Uri[]? chosen = null;
            try
            {
                chosen = await activity.Picker.ChooseForPageAsync(fileChooserParams);
            }
            catch (Exception e) when (e is not OutOfMemoryException)
            {
                Log.Error(LogcatLogs.Tag, $"Choosing a file failed: {e}");
            }
            // The page never opens another file dialog when this one stays without an answer.
            // WebView casts the answer to Uri[]; a plain object array fails there.
            filePathCallback.OnReceiveValue(chosen is null ? null : Java.Lang.Object.FromArray(chosen));
        }
    }

    public override void OnGeolocationPermissionsShowPrompt(string? origin, GeolocationPermissions.ICallback? callback)
    {
        if (origin is null || callback is null) return;
        var ours = Uri.Parse(origin) is { } asking && MainActivity.OriginOf(asking) is { } name && (name == activity.PhoneOrigin || name == activity.ServerOrigin);
        if (!ours)
        {
            callback.Invoke(origin, false, false);
            return;
        }
        activity.AskForLocation(allowed => callback.Invoke(origin, allowed, false));
    }

    private sealed class NewWindow(MainActivity activity) : WebViewClient
    {
        public override bool ShouldOverrideUrlLoading(WebView? view, IWebResourceRequest? request)
        {
            if (request?.Url is { } target) activity.OpenNewWindow(target);
            // Not through the view itself: a view that was never on screen keeps what is posted to it forever.
            if (view is not null) activity.Window!.DecorView.Post(view.Destroy);
            return true;
        }
    }
}
