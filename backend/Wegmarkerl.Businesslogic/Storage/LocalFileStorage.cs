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

    private static bool MatchesMagicBytes(string normalizedMimeType, ReadOnlySpan<byte> header) =>
        normalizedMimeType.ToLowerInvariant() switch
        {
            "image/jpeg" => header.StartsWith((ReadOnlySpan<byte>)[0xFF, 0xD8, 0xFF]),
            "image/png" => header.StartsWith((ReadOnlySpan<byte>)[0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]),
            "image/gif" => header.StartsWith("GIF87a"u8) || header.StartsWith("GIF89a"u8),
            "image/webp" => header.Length >= 12 && header.StartsWith("RIFF"u8) && header[8..].StartsWith("WEBP"u8),
            "application/pdf" => header.StartsWith("%PDF-"u8),
            _ => false
        };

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
