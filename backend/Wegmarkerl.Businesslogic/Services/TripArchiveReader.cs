using System.IO.Compression;
using System.Text.Json;
using Wegmarkerl.Businesslogic.Helpers;

namespace Wegmarkerl.Businesslogic.Services;

internal static class TripArchiveReader
{
    private const string CorruptedMessage = "Invalid or corrupted trip ZIP archive.";
    private const int SmallestZipBytes = 22;

    public static ZipArchive Open(Stream zipStream)
    {
        // ZipArchive seeks before the start of a shorter stream and throws an IO error instead of InvalidDataException.
        if (zipStream.CanSeek && zipStream.Length < SmallestZipBytes)
        {
            throw new ValidationException(CorruptedMessage);
        }

        try
        {
            return new ZipArchive(zipStream, ZipArchiveMode.Read, leaveOpen: true);
        }
        catch (InvalidDataException)
        {
            throw new ValidationException(CorruptedMessage);
        }
    }

    public static async Task<ExportTripData> ReadTripAsync(ZipArchive archive, CancellationToken cancellationToken)
    {
        EnsureWithinSizeLimits(archive);

        var jsonEntry = archive.GetEntry("trip.json")
            ?? throw new ValidationException("Invalid trip archive: missing trip.json.");

        ExportBundle? bundle;
        await using (var entryStream = jsonEntry.Open())
        {
            using var boundedJson = await ReadBoundedStreamAsync(
                entryStream,
                TripArchiveFormat.MaxTripJsonBytes,
                "trip.json exceeds the maximum allowed size of 5 MB.",
                cancellationToken);
            try
            {
                bundle = await JsonSerializer.DeserializeAsync<ExportBundle>(boundedJson, TripArchiveFormat.JsonOptions, cancellationToken);
            }
            catch (JsonException)
            {
                throw new ValidationException("Invalid trip archive: malformed trip.json.");
            }
        }

        return bundle?.Trip
            ?? throw new ValidationException("Invalid trip archive: unreadable trip.json.");
    }

    private static void EnsureWithinSizeLimits(ZipArchive archive)
    {
        if (archive.Entries.Count > TripArchiveFormat.MaxZipEntries)
        {
            throw new ValidationException($"Trip archive contains too many entries (maximum {TripArchiveFormat.MaxZipEntries}).");
        }

        long declaredTotalBytes = 0;
        foreach (var entry in archive.Entries)
        {
            if (entry.Length < 0 || entry.Length > TripArchiveFormat.MaxTotalUncompressedBytes - declaredTotalBytes)
            {
                throw new ValidationException("Trip archive uncompressed size exceeds the maximum allowed limit.");
            }
            declaredTotalBytes += entry.Length;
        }
    }

    private static async Task<MemoryStream> ReadBoundedStreamAsync(
        Stream source,
        int maxBytes,
        string errorMessage,
        CancellationToken cancellationToken)
    {
        var ms = new MemoryStream();
        var buffer = new byte[16384];
        int totalRead = 0;
        int read;
        while ((read = await source.ReadAsync(buffer, cancellationToken)) > 0)
        {
            totalRead += read;
            if (totalRead > maxBytes)
            {
                ms.Dispose();
                throw new ValidationException(errorMessage);
            }
            ms.Write(buffer, 0, read);
        }
        ms.Position = 0;
        return ms;
    }
}
