using Wegmarkerl.Businesslogic.Helpers;
using Wegmarkerl.Businesslogic.Interfaces;
using Wegmarkerl.Entities.DTOs;

namespace Wegmarkerl.Businesslogic.Storage;

public sealed class LocalFileStorageOptions
{
    public string RootPath { get; set; } = "/data/uploads";
}

public sealed class LocalFileStorage : IFileStorage
{
    private static readonly Dictionary<string, string> AllowedMimeTypes = new(StringComparer.OrdinalIgnoreCase)
    {
        ["image/jpeg"] = ".jpg",
        ["image/png"] = ".png",
        ["image/webp"] = ".webp",
        ["image/gif"] = ".gif",
        ["application/pdf"] = ".pdf"
    };

    private const string DerivedFolder = "derived";

    private readonly string _rootFullPath;
    private readonly string _derivedFullPath;

    public LocalFileStorage(LocalFileStorageOptions options)
    {
        _rootFullPath = Path.GetFullPath(options.RootPath);
        _derivedFullPath = Path.Combine(_rootFullPath, DerivedFolder);
        Directory.CreateDirectory(_derivedFullPath);
    }

    public async Task<StoredFileResult> SaveAsync(
        Stream content,
        string fileName,
        string contentType,
        long maxBytes,
        CancellationToken cancellationToken = default)
    {
        var normalizedType = (contentType ?? string.Empty).Split(';')[0].Trim();
        if (!AllowedMimeTypes.TryGetValue(normalizedType, out var extension))
        {
            throw new ValidationException($"Unsupported file type '{normalizedType}'. Allowed types: JPEG, PNG, WebP, GIF, PDF.");
        }

        var storageKey = $"{Guid.NewGuid():N}{extension}";
        var fullPath = ResolveSafePath(storageKey);

        long totalBytes = 0;
        var buffer = new byte[81920];
        var headerBuffer = new byte[12];
        var headerFilled = 0;

        try
        {
            await using var fileStream = new FileStream(fullPath, FileMode.CreateNew, FileAccess.Write, FileShare.None, 81920, useAsync: true);
            int read;
            while ((read = await content.ReadAsync(buffer, cancellationToken)) > 0)
            {
                totalBytes += read;
                if (totalBytes > maxBytes)
                {
                    throw new ValidationException($"File exceeds the maximum allowed size of {maxBytes / (1024 * 1024)} MB.");
                }

                if (headerFilled < headerBuffer.Length)
                {
                    var toCopy = Math.Min(headerBuffer.Length - headerFilled, read);
                    Buffer.BlockCopy(buffer, 0, headerBuffer, headerFilled, toCopy);
                    headerFilled += toCopy;
                }

                await fileStream.WriteAsync(buffer.AsMemory(0, read), cancellationToken);
            }
        }
        catch
        {
            DeleteIfExists(fullPath);
            throw;
        }

        if (totalBytes == 0)
        {
            DeleteIfExists(fullPath);
            throw new ValidationException("Uploaded file is empty.");
        }

        if (!MatchesMagicBytes(normalizedType, headerBuffer.AsSpan(0, headerFilled)))
        {
            DeleteIfExists(fullPath);
            throw new ValidationException($"File content does not match the declared media type '{normalizedType}'.");
        }

        return new StoredFileResult(storageKey, normalizedType, totalBytes);
    }

    private static void DeleteIfExists(string fullPath)
    {
        if (File.Exists(fullPath))
        {
            File.Delete(fullPath);
        }
    }

    private static bool MatchesMagicBytes(string normalizedMimeType, ReadOnlySpan<byte> header)
    {
        if (normalizedMimeType.Equals("image/jpeg", StringComparison.OrdinalIgnoreCase))
        {
            return header.Length >= 3 && header[0] == 0xFF && header[1] == 0xD8 && header[2] == 0xFF;
        }

        if (normalizedMimeType.Equals("image/png", StringComparison.OrdinalIgnoreCase))
        {
            return header.Length >= 8 &&
                   header[0] == 0x89 && header[1] == 0x50 && header[2] == 0x4E && header[3] == 0x47 &&
                   header[4] == 0x0D && header[5] == 0x0A && header[6] == 0x1A && header[7] == 0x0A;
        }

        if (normalizedMimeType.Equals("image/gif", StringComparison.OrdinalIgnoreCase))
        {
            return header.Length >= 6 &&
                   header[0] == (byte)'G' && header[1] == (byte)'I' && header[2] == (byte)'F' &&
                   header[3] == (byte)'8' && (header[4] == (byte)'7' || header[4] == (byte)'9') &&
                   header[5] == (byte)'a';
        }

        if (normalizedMimeType.Equals("image/webp", StringComparison.OrdinalIgnoreCase))
        {
            return header.Length >= 12 &&
                   header[0] == (byte)'R' && header[1] == (byte)'I' && header[2] == (byte)'F' && header[3] == (byte)'F' &&
                   header[8] == (byte)'W' && header[9] == (byte)'E' && header[10] == (byte)'B' && header[11] == (byte)'P';
        }

        if (normalizedMimeType.Equals("application/pdf", StringComparison.OrdinalIgnoreCase))
        {
            return header.Length >= 5 &&
                   header[0] == (byte)'%' && header[1] == (byte)'P' && header[2] == (byte)'D' &&
                   header[3] == (byte)'F' && header[4] == (byte)'-';
        }

        return false;
    }

    public Task<Stream> OpenReadAsync(string storageKey, CancellationToken cancellationToken = default)
    {
        var fullPath = ResolveSafePath(storageKey);
        if (!File.Exists(fullPath))
        {
            throw new FileNotFoundException("Stored attachment file not found.", storageKey);
        }

        Stream stream = new FileStream(fullPath, FileMode.Open, FileAccess.Read, FileShare.Read, 81920, useAsync: true);
        return Task.FromResult(stream);
    }

    public Task DeleteAsync(string storageKey, CancellationToken cancellationToken = default)
    {
        DeleteIfExists(ResolveSafePath(storageKey));
        DeleteDerived(storageKey);
        return Task.CompletedTask;
    }

    public Stream? OpenDerived(string storageKey, string variant)
    {
        try
        {
            return new FileStream(DerivedPath(storageKey, variant), FileMode.Open, FileAccess.Read, FileShare.Read | FileShare.Delete, 81920, useAsync: true);
        }
        catch (Exception ex) when (ex is FileNotFoundException or DirectoryNotFoundException)
        {
            return null;
        }
    }

    public async Task SaveDerivedAsync(string storageKey, string variant, ReadOnlyMemory<byte> content, CancellationToken cancellationToken = default)
    {
        var path = DerivedPath(storageKey, variant);
        var partial = $"{path}.{Guid.NewGuid():N}.tmp";
        try
        {
            await File.WriteAllBytesAsync(partial, content, cancellationToken);
            File.Move(partial, path, overwrite: true);
        }
        finally
        {
            DeleteIfExists(partial);
        }

        // The original may have been deleted while this was being made: nothing else would ever remove it.
        if (!File.Exists(ResolveSafePath(storageKey)))
        {
            DeleteDerived(storageKey);
        }
    }

    private string DerivedPath(string storageKey, string variant)
    {
        ResolveSafePath(storageKey);
        ResolveSafePath(variant);
        return Path.Combine(_derivedFullPath, $"{storageKey}.{variant}");
    }

    private void DeleteDerived(string storageKey)
    {
        foreach (var path in Directory.EnumerateFiles(_derivedFullPath, $"{storageKey}.*"))
        {
            DeleteIfExists(path);
        }
    }

    private string ResolveSafePath(string storageKey)
    {
        if (string.IsNullOrWhiteSpace(storageKey) ||
            storageKey.Contains("..", StringComparison.Ordinal) ||
            storageKey.Contains('/') ||
            storageKey.Contains('\\'))
        {
            throw new ValidationException("Invalid storage key.");
        }

        var combined = Path.GetFullPath(Path.Combine(_rootFullPath, storageKey));
        var rootWithSep = _rootFullPath.EndsWith(Path.DirectorySeparatorChar)
            ? _rootFullPath
            : _rootFullPath + Path.DirectorySeparatorChar;

        if (!combined.StartsWith(rootWithSep, StringComparison.Ordinal))
        {
            throw new ValidationException("Path traversal detected.");
        }

        return combined;
    }
}
