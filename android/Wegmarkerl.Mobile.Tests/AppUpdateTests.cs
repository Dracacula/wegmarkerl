using System.Net;
using System.Security.Cryptography;
using Xunit;

namespace Wegmarkerl.Mobile.Tests;

public sealed class AppUpdateTests : IDisposable
{
    private const string Releases = "https://github.com/Dracacula/wegmarkerl/releases";
    private static readonly byte[] Apk = RandomNumberGenerator.GetBytes(200_000);
    private static readonly string Hash = Convert.ToHexStringLower(SHA256.HashData(Apk));
    private readonly string _target = Path.GetTempFileName();

    private static string Manifest(int code = 5_001_000, string? url = null, string? sha = null, long? size = null) => $$"""
        {"versionCode":{{code}},"versionName":"0.5.1","url":"{{url ?? $"{Releases}/download/v0.5.1/wegmarkerl-0.5.1.apk"}}","sha256":"{{sha ?? Hash}}","size":{{size ?? Apk.Length}}}
        """;

    private static AppUpdate Update(string manifest, byte[]? apk = null, int installed = 5_000_000) =>
        new(new HttpClient(new FakeHttp(request => request.RequestUri!.AbsolutePath.EndsWith(".json", StringComparison.Ordinal)
            ? FakeHttp.Json(manifest)
            : new HttpResponseMessage { Content = new ByteArrayContent(apk ?? Apk) })), Releases, installed);

    [Theory]
    [InlineData(4_999_999, true)]
    [InlineData(5_000_999, true)]
    [InlineData(5_001_000, false)]
    [InlineData(5_002_000, false)]
    public async Task OffersOnlyANewerVersion(int installed, bool offered)
    {
        var release = await Update(Manifest(), installed: installed).FindAsync();

        Assert.Equal(offered ? "0.5.1" : null, release?.VersionName);
    }

    [Fact]
    public async Task ANewestReleaseWithoutAnApp_IsNoUpdate()
    {
        var update = new AppUpdate(new HttpClient(new FakeHttp(_ => new HttpResponseMessage(HttpStatusCode.NotFound))), Releases, 1);

        Assert.Null(await update.FindAsync());
    }

    [Theory]
    [InlineData("https://example.com/wegmarkerl.apk")]
    [InlineData("http://github.com/Dracacula/wegmarkerl/releases/download/v1/x.apk")]
    [InlineData("https://github.com/Dracacula/wegmarkerl/releases.example.com/x.apk")]
    public async Task ADownloadFromAnywhereElse_IsRefused(string url) =>
        await Assert.ThrowsAsync<HttpRequestException>(() => Update(Manifest(url: url)).FindAsync());

    [Theory]
    [InlineData("<html>")]
    [InlineData("{}")]
    [InlineData("null")]
    [InlineData("""{"versionCode":"x"}""")]
    public async Task AnUnreadableDescription_IsAFailedCheck_NotUpToDate(string manifest) =>
        await Assert.ThrowsAsync<HttpRequestException>(() => Update(manifest).FindAsync());

    [Fact]
    public async Task Download_ReportsProgress_AndLeavesTheCompleteFile()
    {
        var update = Update(Manifest());
        var progress = new List<long>();

        await update.DownloadAsync((await update.FindAsync())!, _target, new Received(progress.Add));

        Assert.Equal(Apk, await File.ReadAllBytesAsync(_target));
        Assert.Equal(Apk.Length, progress[^1]);
        Assert.Equal(progress.Order(), progress);
    }

    [Theory]
    [InlineData(200_001)]
    [InlineData(199_999)]
    [InlineData(200_000)]
    public async Task AFileThatIsNotTheReleasedOne_IsDeleted(int length)
    {
        var other = new byte[length];
        var update = Update(Manifest(), other);

        var error = await Assert.ThrowsAsync<DownloadException>(async () => await update.DownloadAsync((await update.FindAsync())!, _target));

        Assert.Equal(DownloadProblem.Damaged, error.Problem);
        Assert.False(File.Exists(_target));
    }

    [Fact]
    public async Task ACancelledOrFailedDownload_LeavesNothingBehind()
    {
        var update = Update(Manifest());
        var release = (await update.FindAsync())!;
        using var cancel = new CancellationTokenSource();
        await Assert.ThrowsAnyAsync<OperationCanceledException>(() =>
            update.DownloadAsync(release, _target, new Received(_ => cancel.Cancel()), cancel.Token));
        Assert.False(File.Exists(_target));

        var broken = new AppUpdate(new HttpClient(new FakeHttp(_ => new HttpResponseMessage(HttpStatusCode.BadGateway))), Releases, 1);
        var error = await Assert.ThrowsAsync<DownloadException>(() => broken.DownloadAsync(release, _target));
        Assert.Equal(DownloadProblem.Connection, error.Problem);
        Assert.False(File.Exists(_target));
    }

    private sealed class Received(Action<long> report) : IProgress<long>
    {
        public void Report(long value) => report(value);
    }

    public void Dispose() => File.Delete(_target);
}
