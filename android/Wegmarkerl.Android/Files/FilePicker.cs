using Android.App;
using Android.Content;
using Android.Provider;
using Android.Webkit;
using AndroidX.Core.Content;

namespace Wegmarkerl.Android.Files;

/// <summary>Waits for Android's own file dialogs and answers with what was chosen.</summary>
internal sealed class FilePicker(Activity activity)
{
    /// <summary>Always the same number, so the answer is still recognised when nobody waits for it any more.</summary>
    public const int NewFileRequest = 99;

    private readonly Dictionary<int, TaskCompletionSource<Intent?>> _waiting = [];
    private int _nextRequest = 100;

    public Task<Intent?> AskAsync(Intent intent)
    {
        var request = intent.Action == Intent.ActionCreateDocument ? NewFileRequest : _nextRequest++;
        var answer = new TaskCompletionSource<Intent?>();
        _waiting[request] = answer;
        try
        {
            activity.StartActivityForResult(intent, request);
        }
        catch (ActivityNotFoundException)
        {
            _waiting.Remove(request);
            answer.SetResult(null);
        }
        return answer.Task;
    }

    /// <returns>Whether someone was waiting for it.</returns>
    public bool OnResult(int request, Result result, Intent? data)
    {
        if (!_waiting.Remove(request, out var answer)) return false;
        answer.SetResult(result == Result.Ok ? data ?? new Intent() : null);
        return true;
    }

    /// <summary>For a file field in a page. Offers the camera next to the files when the field takes photos.</summary>
    public async Task<global::Android.Net.Uri[]?> ChooseForPageAsync(WebChromeClient.FileChooserParams field)
    {
        var types = field.GetAcceptTypes()?.Where(t => !string.IsNullOrWhiteSpace(t)).SelectMany(t => t.Split(',')).ToArray() ?? [];
        var mimeTypes = types.Where(t => t.Contains('/')).ToArray();
        var picturesOnly = mimeTypes.Length > 0 && mimeTypes.All(t => t.StartsWith("image/", StringComparison.OrdinalIgnoreCase));
        // Asked for content of mixed types, Android calls its file list "Media picker", where nobody looks for a PDF.
        var files = new Intent(picturesOnly ? Intent.ActionGetContent : Intent.ActionOpenDocument).AddCategory(Intent.CategoryOpenable)!;
        files.SetType(mimeTypes.Length == 1 ? mimeTypes[0] : "*/*");
        if (mimeTypes.Length > 1) files.PutExtra(Intent.ExtraMimeTypes, mimeTypes);
        files.PutExtra(Intent.ExtraAllowMultiple, field.Mode == ChromeFileChooserMode.OpenMultiple);

        var chooser = Intent.CreateChooser(files, field.Title)!;
        global::Android.Net.Uri? photo = null;
        if (types.Length == 0 || types.Any(t => t.StartsWith("image/", StringComparison.OrdinalIgnoreCase)))
        {
            photo = NewPhoto();
            var camera = new Intent(MediaStore.ActionImageCapture);
            camera.PutExtra(MediaStore.ExtraOutput, photo);
            camera.AddFlags(ActivityFlags.GrantWriteUriPermission | ActivityFlags.GrantReadUriPermission);
            chooser.PutExtra(Intent.ExtraInitialIntents, new[] { camera });
        }

        var result = await AskAsync(chooser);
        if (result is null) return null;
        if (result.ClipData is { ItemCount: > 0 } several)
        {
            return [.. Enumerable.Range(0, several.ItemCount).Select(i => several.GetItemAt(i)?.Uri).OfType<global::Android.Net.Uri>().Where(IsShared)];
        }
        if (result.Data is { } one) return IsShared(one) ? [one] : null;
        // The camera answers without data; its photo is in the file it was given.
        return photo is not null && HasContent(photo) ? [photo] : null;
    }

    /// <summary>A plain path could point into this app's own private folder, which only this app can read.</summary>
    private static bool IsShared(global::Android.Net.Uri chosen) => chosen.Scheme == ContentResolver.SchemeContent;

    private global::Android.Net.Uri NewPhoto()
    {
        var folder = Path.Combine(activity.CacheDir!.AbsolutePath, "camera");
        if (Directory.Exists(folder)) Directory.Delete(folder, recursive: true);
        Directory.CreateDirectory(folder);
        var file = new Java.IO.File(Path.Combine(folder, $"{DateTime.Now:yyyy-MM-dd_HH-mm-ss}.jpg"));
        return FileProvider.GetUriForFile(activity, $"{activity.PackageName}.files", file)!;
    }

    private bool HasContent(global::Android.Net.Uri uri)
    {
        try
        {
            using var file = activity.ContentResolver!.OpenFileDescriptor(uri, "r");
            return file?.StatSize > 0;
        }
        catch (Java.IO.FileNotFoundException)
        {
            return false;
        }
    }
}
