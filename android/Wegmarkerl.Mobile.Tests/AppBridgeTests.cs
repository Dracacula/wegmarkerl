using System.Text.Json;
using Xunit;

namespace Wegmarkerl.Mobile.Tests;

public sealed class AppBridgeTests
{
    private readonly RecordingShell _shell = new();

    private async Task<(bool Ok, JsonElement Result)?> AskAsync(string method, string parameters, bool fromPhonePages)
    {
        var answer = await new AppBridge(_shell).HandleAsync($$"""{"id":7,"method":"{{method}}","params":{{parameters}}}""", fromPhonePages);
        var json = JsonDocument.Parse(answer!).RootElement;
        Assert.Equal(7, json.GetProperty("id").GetInt32());
        return (json.GetProperty("ok").GetBoolean(), json.TryGetProperty("result", out var result) ? result : default);
    }

    [Theory]
    [InlineData("checkServer", """{"address":"nas"}""")]
    [InlineData("openServer", """{"origin":"https://other.example.com"}""")]
    [InlineData("usePhone", "{}")]
    [InlineData("backUp", "{}")]
    [InlineData("pickBackup", "{}")]
    [InlineData("restore", "{}")]
    [InlineData("discardBackup", "{}")]
    [InlineData("listTrips", "{}")]
    [InlineData("copyTrip", """{"id":"3f2504e0-4f89-11d3-9a0c-0305e82c3301"}""")]
    public async Task APageOfAServer_NeverReachesThePhonesTrips(string method, string parameters)
    {
        Assert.False((await AskAsync(method, parameters, fromPhonePages: false))!.Value.Ok);
        Assert.Empty(_shell.Calls);

        Assert.True((await AskAsync(method, parameters, fromPhonePages: true))!.Value.Ok);
        Assert.Single(_shell.Calls);
    }

    [Theory]
    [InlineData("state", "{}")]
    [InlineData("openPage", """{"page":"connect"}""")]
    [InlineData("setTheme", """{"dark":true,"canvas":"#10201b"}""")]
    [InlineData("declineCopy", "{}")]
    [InlineData("checkUpdate", "{}")]
    [InlineData("installUpdate", "{}")]
    [InlineData("cancelUpdate", "{}")]
    [InlineData("openInstallSettings", "{}")]
    [InlineData("openFile", """{"name":"Boarding pass.pdf","type":"application/pdf","content":"JVBERg=="}""")]
    public async Task EveryPage_MayShowTheStateAndUpdate(string method, string parameters)
    {
        Assert.True((await AskAsync(method, parameters, fromPhonePages: false))!.Value.Ok);
        Assert.Single(_shell.Calls);
    }

    [Theory]
    [InlineData("openPage", """{"page":"../admin"}""")]
    [InlineData("openPage", "{}")]
    [InlineData("setTheme", "{}")]
    [InlineData("openFile", """{"name":"x.pdf","type":"application/pdf","content":"not base64!"}""")]
    [InlineData("copyTrip", """{"id":"no-id"}""")]
    [InlineData("somethingNew", "{}")]
    public async Task ARequestThatMakesNoSense_IsAnsweredWithNo(string method, string parameters)
    {
        Assert.False((await AskAsync(method, parameters, fromPhonePages: true))!.Value.Ok);
        Assert.Empty(_shell.Calls);
    }

    [Theory]
    [InlineData("start", true)]
    [InlineData("backup", true)]
    [InlineData("../api/admin/backup", false)]
    [InlineData("backup?x=1", false)]
    [InlineData("", false)]
    [InlineData(null, false)]
    public void OnlyTheAppsOwnPages_CanBeAskedForFromOutside(string? page, bool known) => Assert.Equal(known, AppBridge.IsPage(page));

    [Theory]
    [InlineData("application/pdf", true)]
    [InlineData("image/jpeg", true)]
    [InlineData("IMAGE/PNG", true)]
    [InlineData("application/vnd.android.package-archive", false)]
    [InlineData("application/octet-stream", false)]
    [InlineData("text/html", false)]
    [InlineData("", false)]
    public void OnlyTickets_AreHandedToOtherApps(string type, bool allowed) => Assert.Equal(allowed, TicketFile.CanBeOpened(type));

    [Theory]
    [InlineData("")]
    [InlineData("hello")]
    [InlineData("[1]")]
    [InlineData("null")]
    [InlineData("{}")]
    [InlineData(null)]
    public async Task ForeignMessages_GetNoAnswer(string? message) =>
        Assert.Null(await new AppBridge(_shell).HandleAsync(message, fromPhonePages: true));

    [Fact]
    public async Task AFailureNobodyExpected_IsStillAnswered_SoThePageDoesNotWaitForever()
    {
        _shell.Failure = new UnauthorizedAccessException("no access");
        var reported = new List<Exception>();

        var answer = await new AppBridge(_shell, reported.Add).HandleAsync("""{"id":7,"method":"listTrips","params":{}}""", fromPhonePages: true);

        Assert.Equal("""{"id":7,"ok":false}""", answer);
        Assert.Equal([_shell.Failure], reported);
    }

    [Fact]
    public async Task TheState_ArrivesInTheFormThePagesRead()
    {
        var state = (await AskAsync("state", "{}", fromPhonePages: false))!.Value.Result;

        Assert.Equal("server", state.GetProperty("mode").GetString());
        Assert.Equal("https://reise.example.com", state.GetProperty("serverOrigin").GetString());
        Assert.Equal(3, state.GetProperty("phoneTrips").GetInt32());
        Assert.Equal("downloadFailed", state.GetProperty("update").GetProperty("step").GetString());
        Assert.Equal(
            """{"event":"update","data":{"step":"upToDate","version":null,"received":0,"total":0}}""",
            AppBridge.Event("update", new UpdateState(UpdateStep.UpToDate)));
    }

    private sealed class RecordingShell : IAppShell
    {
        public List<string> Calls { get; } = [];
        public Exception? Failure { get; set; }

        private T Note<T>(T result, [System.Runtime.CompilerServices.CallerMemberName] string call = "")
        {
            if (Failure is not null) throw Failure;
            Calls.Add(call);
            return result;
        }

        public AppState State() => Note(new AppState(AppMode.Server, "https://reise.example.com", "0.5.0", 3, true, new UpdateState(UpdateStep.DownloadFailed)));
        public void OpenPage(string page) => Note(0);
        public void SetTheme(bool dark, string canvas) => Note(0);
        public void DeclineCopy() => Note(0);
        public Task CheckUpdateAsync() => Note(Task.CompletedTask);
        public Task InstallUpdateAsync() => Note(Task.CompletedTask);
        public void CancelUpdate() => Note(0);
        public void OpenInstallSettings() => Note(0);
        public Task<bool> OpenFileAsync(string name, string type, byte[] content) => Note(Task.FromResult(content.Length > 0));
        public Task<ProbeResult> CheckServerAsync(string address) => Note(Task.FromResult(new ProbeResult(ProbeOutcome.Found)));
        public void OpenServer(string origin) => Note(0);
        public void UsePhone() => Note(0);
        public Task<SaveOutcome> BackUpAsync() => Note(Task.FromResult(SaveOutcome.Saved));
        public Task<PickedBackup> PickBackupAsync() => Note(Task.FromResult(PickedBackup.Nothing));
        public Task RestoreAsync() => Note(Task.CompletedTask);
        public void DiscardBackup() => Note(0);
        public Task<IReadOnlyList<CopyTrip>> ListTripsAsync() => Note(Task.FromResult<IReadOnlyList<CopyTrip>>([]));
        public Task<CopyOutcome> CopyTripAsync(Guid id) => Note(Task.FromResult(CopyOutcome.Copied));
    }
}
