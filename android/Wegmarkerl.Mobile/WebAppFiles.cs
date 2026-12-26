using System.IO.Compression;

namespace Wegmarkerl.Mobile;

/// <summary>The web app the APK brings, unpacked once per installation because the server reads it from a folder.</summary>
public sealed class WebAppFiles(string root, string installation)
{
    public string Folder { get; } = Path.Combine(root, installation);
    public bool AreCurrent => Directory.Exists(Folder);

    public async Task UnpackAsync(Stream zip, CancellationToken cancellationToken = default)
    {
        var partial = Folder + ".partial";
        if (Directory.Exists(root)) Directory.Delete(root, recursive: true);
        Directory.CreateDirectory(partial);
        // Android's asset streams cannot seek, which reading a ZIP needs.
        using var buffer = new MemoryStream();
        await zip.CopyToAsync(buffer, cancellationToken);
        await using (var archive = new ZipArchive(buffer, ZipArchiveMode.Read))
        {
            await archive.ExtractToDirectoryAsync(partial, cancellationToken);
        }
        // The folder gets its name last, so a start that was cut off unpacks again.
        Directory.Move(partial, Folder);
    }
}
