using System.Net;
using System.Security.Cryptography;
using Xunit;

namespace Wegmarkerl.Mobile.Tests;

public sealed class UpdateFlowTests : IDisposable
{
    private const string Releases = "https://github.com/Dracacula/wegmarkerl/releases";
    private static readonly byte[] Apk = RandomNumberGenerator.GetBytes(300_000);
    private readonly string _folder = Path.Combine(Path.GetTempPath(), $"wegmarkerl-update-{Guid.NewGuid():N}");
    private readonly List<UpdateState> _seen = [];
    private readonly Installer _installer = new();
    private byte[] _served = Apk;
    private bool _online = true;
    private int _newest = 2;
    private int _downloads;
    private Action? _whileChecking;

    private UpdateFlow Flow() => new(
        new AppUpdate(new HttpClient(new FakeHttp(request =>
        {
            if (!_online) throw new HttpRequestException("offline");
            var isDescription = request.RequestUri!.AbsolutePath.EndsWith(".json", StringComparison.Ordinal);
            if (!isDescription) _downloads++;
            else _whileChecking?.Invoke();
            return isDescription
                ? FakeHttp.Json($$"""{"versionCode":{{_newest}},"versionName":"0.6.0","url":"{{Releases}}/download/v0.6.0/a.apk","sha256":"{{Convert.ToHexStringLower(SHA256.HashData(Apk))}}","size":{{Apk.Length}}}""")
                : new HttpResponseMessage(HttpStatusCode.OK) { Content = new ByteArrayContent(_served) };
        })), Releases, 1),
        _installer, _folder, _seen.Add);

    private UpdateStep[] Steps => [.. _seen.Select(s => s.Step).Aggregate(new List<UpdateStep>(), (all, step) =>
    {
        if (all.Count == 0 || all[^1] != step) all.Add(step);
        return all;
    })];

    [Fact]
    public async Task FromTheCheckToAndroidsQuestion()
    {
        var flow = Flow();
        await flow.CheckAsync(asked: false);
        await flow.InstallAsync();

        Assert.Equal([UpdateStep.Available, UpdateStep.Downloading, UpdateStep.Installing], Steps);
        Assert.InRange(_seen.Count, 4, 104);
        Assert.Equal("0.6.0", flow.State.Version);
        Assert.Equal(Apk, _installer.Received);
    }

    [Theory]
    [InlineData(true, new[] { UpdateStep.Available })]
    [InlineData(false, new[] { UpdateStep.InstallFailed })]
    public async Task AndroidsAnswer_OffersAgainOrSaysItFailed(bool declined, UpdateStep[] expected)
    {
        var flow = Flow();
        await flow.CheckAsync(asked: false);
        await flow.InstallAsync();
        _seen.Clear();

        flow.InstallEnded(declined);
        flow.InstallEnded(declined);
        Assert.Equal(expected, Steps);

        _online = false;
        await flow.InstallAsync();
        Assert.Equal(UpdateStep.Installing, flow.State.Step);
        Assert.Equal(1, _downloads);
    }

    [Theory]
    [InlineData(true, UpdateStep.Installing)]
    [InlineData(false, UpdateStep.Available)]
    public async Task WithoutAnAnswer_ItIsOfferedAgain_UnlessAndroidIsAlreadyInstalling(bool installing, UpdateStep expected)
    {
        var flow = Flow();
        await flow.CheckAsync(asked: false);
        await flow.InstallAsync();
        _installer.IsInstalling = installing;

        flow.StopWaitingForAnswer();

        Assert.Equal(expected, flow.State.Step);
    }

    [Fact]
    public async Task AQuietCheck_SaysNothingWithoutNews()
    {
        _newest = 1;
        var flow = Flow();
        await flow.CheckAsync(asked: false);
        _online = false;
        await flow.CheckAsync(asked: false);
        Assert.Empty(_seen);

        await flow.CheckAsync(asked: true);
        _online = true;
        await flow.CheckAsync(asked: true);
        Assert.Equal([UpdateStep.Checking, UpdateStep.CheckFailed, UpdateStep.Checking, UpdateStep.UpToDate], Steps);
    }

    [Fact]
    public async Task ALateAnswerOfAQuietCheck_DoesNotDisturbAnUpdateThatHasBegun()
    {
        var flow = Flow();
        await flow.CheckAsync(asked: false);
        _whileChecking = () => flow.InstallAsync().GetAwaiter().GetResult();

        await flow.CheckAsync(asked: false);

        Assert.Equal(UpdateStep.Installing, flow.State.Step);
        Assert.Equal([UpdateStep.Available, UpdateStep.Downloading, UpdateStep.Installing], Steps);
    }

    [Fact]
    public async Task WithoutPermission_NothingIsDownloaded_AndItGoesOnOnceAllowed()
    {
        _installer.IsAllowed = false;
        var flow = Flow();
        await flow.CheckAsync(asked: false);
        await flow.InstallAsync();
        Assert.Equal([UpdateStep.Available, UpdateStep.NeedsPermission], Steps);

        await flow.ContinueAfterSettingsAsync();
        Assert.Equal(UpdateStep.NeedsPermission, flow.State.Step);

        _installer.IsAllowed = true;
        await flow.ContinueAfterSettingsAsync();
        Assert.Equal(UpdateStep.Installing, flow.State.Step);
    }

    [Fact]
    public async Task Failures_CanBeTriedAgain()
    {
        var flow = Flow();
        await flow.CheckAsync(asked: false);

        _online = false;
        await flow.InstallAsync();
        Assert.Equal(UpdateStep.DownloadFailed, flow.State.Step);

        _online = true;
        _served = new byte[Apk.Length];
        await flow.InstallAsync();
        Assert.Equal(UpdateStep.DownloadDamaged, flow.State.Step);

        _served = Apk;
        _installer.Fails = true;
        await flow.InstallAsync();
        Assert.Equal(UpdateStep.InstallFailed, flow.State.Step);

        _installer.Fails = false;
        await flow.InstallAsync();
        Assert.Equal(UpdateStep.Installing, flow.State.Step);
    }

    [Fact]
    public async Task CancellingTheDownload_KeepsTheOffer()
    {
        UpdateFlow? flow = null;
        flow = new UpdateFlow(
            new AppUpdate(new HttpClient(new FakeHttp(request => request.RequestUri!.AbsolutePath.EndsWith(".json", StringComparison.Ordinal)
                ? FakeHttp.Json($$"""{"versionCode":2,"versionName":"0.6.0","url":"{{Releases}}/download/v0.6.0/a.apk","sha256":"{{new string('0', 64)}}","size":{{Apk.Length}}}""")
                : new HttpResponseMessage { Content = new ByteArrayContent(Apk) })), Releases, 1),
            _installer, _folder, state =>
            {
                _seen.Add(state);
                if (state is { Step: UpdateStep.Downloading, Received: > 0 }) flow!.Cancel();
            });
        await flow.CheckAsync(asked: false);
        await flow.InstallAsync();

        Assert.Equal([UpdateStep.Available, UpdateStep.Downloading, UpdateStep.Available], Steps);
        Assert.Null(_installer.Received);
        Assert.Empty(Directory.GetFiles(_folder));
    }

    private sealed class Installer : IApkInstaller
    {
        public bool IsAllowed { get; set; } = true;
        public bool IsInstalling { get; set; }
        public bool Fails { get; set; }
        public byte[]? Received { get; private set; }

        public Task StartAsync(string apk)
        {
            if (Fails) throw new IOException("no space");
            Received = File.ReadAllBytes(apk);
            return Task.CompletedTask;
        }
    }

    public void Dispose()
    {
        if (Directory.Exists(_folder)) Directory.Delete(_folder, recursive: true);
    }
}
