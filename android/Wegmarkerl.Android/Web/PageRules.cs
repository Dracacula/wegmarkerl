using Android.Content;
using Android.Webkit;
using Uri = Android.Net.Uri;

namespace Wegmarkerl.Android.Web;

/// <summary>Decides for every page the web view wants to open: stay in the app, or leave to the phone's browser.</summary>
internal sealed class PageRules(MainActivity activity) : WebViewClient
{
    public override bool ShouldOverrideUrlLoading(WebView? view, IWebResourceRequest? request)
    {
        if (view is null || request?.Url is not { } target || !request.IsForMainFrame) return false;
        if (target.Scheme is not ("http" or "https"))
        {
            activity.OpenOutside(target);
            return true;
        }
        if (MainActivity.OriginOf(target) is { } origin && (origin == activity.PhoneOrigin || origin == activity.ServerOrigin)) return false;

        // Signing in with an identity provider: the server redirects there, and its pages stay here until it sends the person back.
        var here = Uri.Parse(view.Url ?? string.Empty) is { Host: not null } current ? MainActivity.OriginOf(current) : null;
        var signingIn = activity.ServerOrigin is not null && target.Scheme == "https" &&
                        (here == activity.ServerOrigin ? request.IsRedirect : here is not null && here != activity.PhoneOrigin);
        if (signingIn) return false;

        activity.OpenOutside(target);
        return true;
    }

    public override void OnPageCommitVisible(WebView? view, string? url)
    {
        base.OnPageCommitVisible(view, url);
        activity.PageIsVisible();
    }

    public override void OnReceivedError(WebView? view, IWebResourceRequest? request, WebResourceError? error)
    {
        base.OnReceivedError(view, request, error);
        if (request is { IsForMainFrame: true, Url: { } url }) activity.PageFailed(url);
    }

    public override void OnReceivedHttpError(WebView? view, IWebResourceRequest? request, WebResourceResponse? response)
    {
        base.OnReceivedHttpError(view, request, response);
        // A proxy that answers for a server which is down.
        if (request is { IsForMainFrame: true, Url: { } url } && response?.StatusCode is 502 or 503 or 504 or 530) activity.PageFailed(request!.Url!);
    }

    public override void OnReceivedSslError(WebView? view, SslErrorHandler? handler, global::Android.Net.Http.SslError? error)
    {
        handler?.Cancel();
        if (error?.Url is { } url && Uri.Parse(url) is { } failed && MainActivity.OriginOf(failed) == activity.ServerOrigin) activity.PageFailed(failed);
    }

    public override bool OnRenderProcessGone(WebView? view, RenderProcessGoneDetail? detail)
    {
        // Android took the memory back. Without this answer it would end the whole app.
        activity.Recreate();
        return true;
    }
}
