using System.Text.Json;
using System.Text.Json.Serialization;

namespace Wegmarkerl.Mobile;

public sealed record AppState(
    AppMode Mode,
    string? ServerOrigin,
    string AppVersion,
    int PhoneTrips,
    bool OfferCopy,
    UpdateState Update);

public sealed record CopyTrip(Guid Id, string Title, DateOnly? StartDate, DateOnly? EndDate, bool Copied);

public enum SaveOutcome
{
    Saved,
    Cancelled,
    Failed
}

public sealed record PickedBackup(BackupInfo? Info, BackupProblem? Problem)
{
    public static readonly PickedBackup Nothing = new(null, null);
}

/// <summary>What the app does for its pages. Implemented by the Android activity.</summary>
public interface IAppShell
{
    AppState State();
    void OpenPage(string page);
    void SetTheme(bool dark, string canvas);
    void DeclineCopy();
    Task CheckUpdateAsync();
    Task InstallUpdateAsync();
    void CancelUpdate();
    void OpenInstallSettings();
    /// <summary>Shows a file the page has in its offline store, such as a boarding pass.</summary>
    Task<bool> OpenFileAsync(string name, string type, byte[] content);

    Task<ProbeResult> CheckServerAsync(string address);
    void OpenServer(string origin);
    void UsePhone();
    Task<SaveOutcome> BackUpAsync();
    Task<PickedBackup> PickBackupAsync();
    Task RestoreAsync();
    void DiscardBackup();
    Task<IReadOnlyList<CopyTrip>> ListTripsAsync();
    Task<CopyOutcome> CopyTripAsync(Guid id);
}

/// <summary>
/// Messages between the web pages and the app. A connected server's page is somebody else's code: it may show the
/// state, open the app's own screens and start an update, but it can never read, copy or replace what is on the phone.
/// </summary>
public sealed class AppBridge(IAppShell shell, Action<Exception>? failed = null)
{
    public const string ObjectName = "wegmarkerlApp";
    private static readonly string[] Pages = ["start", "connect", "unreachable", "copy", "backup"];
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web)
    {
        Converters = { new JsonStringEnumConverter(JsonNamingPolicy.CamelCase) }
    };

    private sealed record Request(int Id, string Method, JsonElement Params);

    /// <summary>The answer to send back, or null for a message that is none of ours.</summary>
    public async Task<string?> HandleAsync(string? message, bool fromPhonePages)
    {
        Request? request;
        try
        {
            request = JsonSerializer.Deserialize<Request>(message ?? string.Empty, Json);
        }
        catch (JsonException)
        {
            return null;
        }
        if (request?.Method is null) return null;

        try
        {
            var result = await (ForEveryPage(request) ?? (fromPhonePages ? ForPhonePages(request) : null) ?? throw new NotSupportedException());
            return JsonSerializer.Serialize(new { request.Id, Ok = true, Result = result }, Json);
        }
        catch (Exception e) when (e is not OutOfMemoryException)
        {
            // Whatever went wrong, the page waits for an answer.
            failed?.Invoke(e);
            return JsonSerializer.Serialize(new { request.Id, Ok = false }, Json);
        }
    }

    public static bool IsPage(string? page) => Pages.Contains(page);

    public static string Event(string name, object data) => JsonSerializer.Serialize(new { Event = name, Data = data }, Json);

    private Task<object?>? ForEveryPage(Request request)
    {
        switch (request.Method)
        {
            case "state": return Value(shell.State());
            case "openPage":
                var page = Text(request, "page");
                return IsPage(page) ? Done(() => shell.OpenPage(page)) : null;
            case "setTheme": return Done(() => shell.SetTheme(request.Params.GetProperty("dark").GetBoolean(), Text(request, "canvas")));
            case "declineCopy": return Done(shell.DeclineCopy);
            case "checkUpdate": return Done(shell.CheckUpdateAsync());
            case "installUpdate": return Done(shell.InstallUpdateAsync());
            case "cancelUpdate": return Done(shell.CancelUpdate);
            case "openInstallSettings": return Done(shell.OpenInstallSettings);
            case "openFile": return Value(shell.OpenFileAsync(Text(request, "name"), Text(request, "type"), request.Params.GetProperty("content").GetBytesFromBase64()));
            default: return null;
        }
    }

    private Task<object?>? ForPhonePages(Request request) => request.Method switch
    {
        "checkServer" => Value(shell.CheckServerAsync(Text(request, "address"))),
        "openServer" => Done(() => shell.OpenServer(Text(request, "origin"))),
        "usePhone" => Done(shell.UsePhone),
        "backUp" => Value(shell.BackUpAsync()),
        "pickBackup" => Value(shell.PickBackupAsync()),
        "restore" => Done(shell.RestoreAsync()),
        "discardBackup" => Done(shell.DiscardBackup),
        "listTrips" => Value(shell.ListTripsAsync()),
        "copyTrip" => Value(shell.CopyTripAsync(request.Params.GetProperty("id").GetGuid())),
        _ => null
    };

    private static string Text(Request request, string name) => request.Params.GetProperty(name).GetString() ?? string.Empty;

    private static Task<object?> Value(object? value) => Task.FromResult(value);

    private static async Task<object?> Value<T>(Task<T> work) => await work;

    private static Task<object?> Done(Action work)
    {
        work();
        return Task.FromResult<object?>(null);
    }

    private static async Task<object?> Done(Task work)
    {
        await work;
        return null;
    }
}
