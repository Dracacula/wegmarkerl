using System.Net.Http.Headers;
using Android.App;
using Android.Content;
using Android.Provider;
using Android.Webkit;
using AndroidX.Core.Content;
using Wegmarkerl.Mobile;

namespace Wegmarkerl.Android.Files;

/// <summary>What a browser does with files and a web view does not: save downloads and open tickets.</summary>
internal sealed class FileActions(Activity activity, HttpClient http)
{
    private const int NameLimit = 120;

    /// <summary>Saves to the phone's Downloads folder.</summary>
    public async Task<bool> SaveToDownloadsAsync(string url, string? contentDisposition, string? mimeType)
    {
        var resolver = activity.ContentResolver!;
        global::Android.Net.Uri? target = null;
        try
        {
            using var response = await GetAsync(url);
            var type = response.Content.Headers.ContentType?.MediaType ?? mimeType ?? "application/octet-stream";
            var name = FileName(response.Content.Headers.ContentDisposition, url, contentDisposition, type);

            var values = new ContentValues();
            values.Put(MediaStore.IMediaColumns.DisplayName, name);
            values.Put(MediaStore.IMediaColumns.MimeType, type);
            values.Put(MediaStore.IMediaColumns.IsPending, 1);
            target = resolver.Insert(MediaStore.Downloads.ExternalContentUri, values) ?? throw new IOException("Downloads folder is not available.");
            await using (var output = resolver.OpenOutputStream(target)!) await response.Content.CopyToAsync(output);

            var done = new ContentValues();
            done.Put(MediaStore.IMediaColumns.IsPending, 0);
            resolver.Update(target, done, null, null);
            return true;
        }
        catch (Exception e) when (IsExpected(e))
        {
            if (target is not null) resolver.Delete(target, null, null);
            return false;
        }
    }

    /// <summary>Opens a ticket or photo with the app the person uses for it.</summary>
    public async Task<bool> OpenAsync(string url)
    {
        try
        {
            using var response = await GetAsync(url);
            var type = response.Content.Headers.ContentType?.MediaType ?? "application/octet-stream";
            var name = FileName(response.Content.Headers.ContentDisposition, url, null, type);
            await using var content = await response.Content.ReadAsStreamAsync();
            return await OpenAsync(name, type, content);
        }
        catch (Exception e) when (IsExpected(e))
        {
            return false;
        }
    }

    public async Task<bool> OpenAsync(string name, string type, Stream content)
    {
        if (!TicketFile.CanBeOpened(type)) return false;
        try
        {
            var folder = Path.Combine(activity.CacheDir!.AbsolutePath, "open");
            if (Directory.Exists(folder)) Directory.Delete(folder, recursive: true);
            Directory.CreateDirectory(folder);
            var path = Path.Combine(folder, SafeName(name));
            await using (var file = File.Create(path)) await content.CopyToAsync(file);

            var view = new Intent(Intent.ActionView);
            view.SetDataAndType(FileProvider.GetUriForFile(activity, $"{activity.PackageName}.files", new Java.IO.File(path)), type);
            view.AddFlags(ActivityFlags.GrantReadUriPermission);
            activity.StartActivity(view);
            return true;
        }
        catch (Exception e) when (IsExpected(e) || e is ActivityNotFoundException)
        {
            return false;
        }
    }

    private async Task<HttpResponseMessage> GetAsync(string url)
    {
        using var request = new HttpRequestMessage(HttpMethod.Get, url);
        if (CookieManager.Instance?.GetCookie(url) is { Length: > 0 } cookies) request.Headers.Add("Cookie", cookies);
        var response = await http.SendAsync(request, HttpCompletionOption.ResponseHeadersRead);
        if (response.IsSuccessStatusCode) return response;
        response.Dispose();
        throw new HttpRequestException($"The file answered {(int)response.StatusCode}.");
    }

    private static string FileName(ContentDispositionHeaderValue? header, string url, string? disposition, string type)
    {
        var name = (header?.FileNameStar ?? header?.FileName)?.Trim('"');
        return SafeName(string.IsNullOrWhiteSpace(name) ? URLUtil.GuessFileName(url, disposition, type) : name);
    }

    private static string SafeName(string? name)
    {
        var safe = string.Concat(Path.GetFileName(name ?? string.Empty).Where(c => !Path.GetInvalidFileNameChars().Contains(c) && c is not (':' or '\\' or '"'))).Trim('.', ' ');
        if (safe.Length == 0) return "wegmarkerl";
        var ending = Path.GetExtension(safe);
        return safe.Length <= NameLimit ? safe : safe[..(NameLimit - ending.Length)] + ending;
    }

    private static bool IsExpected(Exception e) =>
        e is HttpRequestException or IOException or OperationCanceledException
            or Java.IO.IOException or Java.Lang.IllegalStateException or Java.Lang.IllegalArgumentException or Java.Lang.SecurityException;
}

[ContentProvider(["${applicationId}.files"], Name = "io.github.dracacula.wegmarkerl.Files", Exported = false, GrantUriPermissions = true)]
[MetaData("android.support.FILE_PROVIDER_PATHS", Resource = "@xml/file_paths")]
internal sealed class SharedFiles : FileProvider;
