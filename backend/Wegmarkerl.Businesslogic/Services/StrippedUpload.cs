using Wegmarkerl.Businesslogic.Helpers;
using Wegmarkerl.Businesslogic.Interfaces;
using Wegmarkerl.Entities.DTOs;

namespace Wegmarkerl.Businesslogic.Services;

internal static class StrippedUpload
{
    /// The only way user files reach storage: images lose their EXIF/GPS metadata first.
    public static async Task<StoredFileResult> SaveStrippedAsync(
        this IFileStorage storage,
        Stream content,
        string fileName,
        string contentType,
        long maxBytes,
        CancellationToken cancellationToken)
    {
        var (streamToSave, shouldDispose) = await ImageMetadataStripper.StripIfSupportedAsync(
            content,
            contentType,
            maxBytes,
            cancellationToken);
        try
        {
            return await storage.SaveAsync(streamToSave, fileName, contentType, maxBytes, cancellationToken);
        }
        finally
        {
            if (shouldDispose)
            {
                await streamToSave.DisposeAsync();
            }
        }
    }
}
