using System.Net;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text.Json;

namespace Wegmarkerl.Mobile;

/// <summary>What the release pipeline publishes next to the APK (see scripts/build-android.sh).</summary>
public sealed record AppRelease(int VersionCode, string VersionName, string Url, string Sha256, long Size);

public enum DownloadProblem
{
    Connection,
    /// <summary>The file is not the one the release describes.</summary>
    Damaged
}

public sealed class DownloadException(DownloadProblem problem, Exception? inner = null) : Exception(problem.ToString(), inner)
{
    public DownloadProblem Problem { get; } = problem;
}

/// <summary>Finds and downloads a newer app. Android itself then refuses an APK that is not signed with the same key.</summary>
public sealed class AppUpdate(HttpClient http, string releasesUrl, int installedVersionCode)
{
    public const string ManifestName = "wegmarkerl-android.json";
    private const long MaxApkBytes = 300L * 1024 * 1024;

    /// <summary>The newer release, or null when this app is the newest. Throws <see cref="HttpRequestException"/> without a connection.</summary>
    public async Task<AppRelease?> FindAsync(CancellationToken cancellationToken = default)
    {
        AppRelease? release;
        try
        {
            release = await http.GetFromJsonAsync<AppRelease>(
                $"{releasesUrl}/latest/download/{ManifestName}", JsonSerializerOptions.Web, cancellationToken);
        }
        catch (HttpRequestException e) when (e.StatusCode == HttpStatusCode.NotFound)
        {
            // The newest release came without an app.
            return null;
        }
        catch (Exception e) when (e is JsonException or NotSupportedException)
        {
            throw new HttpRequestException("The release description cannot be read.", e);
        }

        var valid = release is { Sha256.Length: 64, Size: > 0 and <= MaxApkBytes } &&
                    release.Url.StartsWith($"{releasesUrl}/download/", StringComparison.Ordinal);
        if (!valid) throw new HttpRequestException("The release description is incomplete.");
        return release!.VersionCode > installedVersionCode ? release : null;
    }

    /// <summary>Leaves <paramref name="target"/> in place only when it is complete and matches the release.</summary>
    public async Task DownloadAsync(
        AppRelease release,
        string target,
        IProgress<long>? received = null,
        CancellationToken cancellationToken = default)
    {
        var complete = false;
        try
        {
            using var response = await http.GetAsync(release.Url, HttpCompletionOption.ResponseHeadersRead, cancellationToken);
            response.EnsureSuccessStatusCode();

            using var hash = IncrementalHash.CreateHash(HashAlgorithmName.SHA256);
            await using (var source = await response.Content.ReadAsStreamAsync(cancellationToken))
            await using (var file = File.Create(target))
            {
                var buffer = new byte[81_920];
                long total = 0;
                int read;
                while ((read = await source.ReadAsync(buffer, cancellationToken)) > 0)
                {
                    total += read;
                    if (total > release.Size) throw new DownloadException(DownloadProblem.Damaged);
                    hash.AppendData(buffer, 0, read);
                    await file.WriteAsync(buffer.AsMemory(0, read), cancellationToken);
                    received?.Report(total);
                }
            }

            if (!string.Equals(Convert.ToHexString(hash.GetHashAndReset()), release.Sha256, StringComparison.OrdinalIgnoreCase))
            {
                throw new DownloadException(DownloadProblem.Damaged);
            }
            complete = true;
        }
        catch (Exception e) when (e is HttpRequestException or IOException)
        {
            throw new DownloadException(DownloadProblem.Connection, e);
        }
        finally
        {
            if (!complete) File.Delete(target);
        }
    }
}
