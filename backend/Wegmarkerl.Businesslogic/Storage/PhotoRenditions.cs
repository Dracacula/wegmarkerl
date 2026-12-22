using Microsoft.Extensions.Logging;
using SkiaSharp;
using Wegmarkerl.Businesslogic.Helpers;
using Wegmarkerl.Businesslogic.Interfaces;

namespace Wegmarkerl.Businesslogic.Storage;

public enum PhotoSize
{
    Thumb,
    Page
}

/// <summary>Smaller versions of stored photos, made on first request and kept beside the original.</summary>
public sealed class PhotoRenditions(IFileStorage storage, ILogger<PhotoRenditions> logger)
{
    public const string ContentType = "image/webp";
    public const string Extension = ".webp";

    private const int Quality = 80;
    private const long MaxDecodedPixels = 50_000_000;
    private const int MaxParallel = 2;

    private static readonly Dictionary<PhotoSize, int> LongEdges = new()
    {
        [PhotoSize.Thumb] = 640,
        [PhotoSize.Page] = 1280
    };

    /// <summary>Animated GIFs would lose their motion, so they are not in here.</summary>
    private static readonly HashSet<string> Resizable = new(StringComparer.OrdinalIgnoreCase) { "image/jpeg", "image/png", "image/webp" };

    private static readonly SKSamplingOptions Sampling = new(SKFilterMode.Linear, SKMipmapMode.Linear);

    private readonly SemaphoreSlim _slots = new(MaxParallel);

    public static PhotoSize? ParseSize(string? value) => value switch
    {
        null or "" => null,
        "thumb" => PhotoSize.Thumb,
        "page" => PhotoSize.Page,
        _ => throw new ValidationException("Unknown photo size. Use 'thumb' or 'page'.")
    };

    /// <summary>Null when the original has to be served instead: not a still photo, small enough already, or not readable.</summary>
    public async Task<Stream?> OpenAsync(string storageKey, string? contentType, PhotoSize size, CancellationToken cancellationToken)
    {
        if (contentType is null || !Resizable.Contains(contentType)) return null;

        var longEdge = LongEdges[size];
        var variant = $"{longEdge}{Extension}";
        if (storage.OpenDerived(storageKey, variant) is { } ready) return ready;

        await _slots.WaitAsync(cancellationToken);
        try
        {
            if (storage.OpenDerived(storageKey, variant) is { } madeMeanwhile) return madeMeanwhile;

            await using var original = await storage.OpenReadAsync(storageKey, cancellationToken);
            using var buffer = new MemoryStream();
            await original.CopyToAsync(buffer, cancellationToken);
            var smaller = Shrink(buffer.ToArray(), longEdge);
            if (smaller is null) return null;

            await KeepAsync(storageKey, variant, smaller, cancellationToken);
            return new MemoryStream(smaller, writable: false);
        }
        finally
        {
            _slots.Release();
        }
    }

    private async Task KeepAsync(string storageKey, string variant, byte[] content, CancellationToken cancellationToken)
    {
        try
        {
            await storage.SaveDerivedAsync(storageKey, variant, content, cancellationToken);
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            logger.LogWarning(ex, "A smaller photo version could not be stored; it is made again on the next request.");
        }
    }

    private static byte[]? Shrink(byte[] original, int longEdge)
    {
        using var data = SKData.CreateCopy(original);
        using var codec = SKCodec.Create(data);
        if (codec is null || codec.FrameCount > 1) return null;

        var full = codec.Info;
        var fullEdge = Math.Max(full.Width, full.Height);
        if (fullEdge <= longEdge) return null;

        var decodeSize = DecodeSize(codec, longEdge);
        if ((long)decodeSize.Width * decodeSize.Height > MaxDecodedPixels) return null;

        using var decoded = new SKBitmap(new SKImageInfo(decodeSize.Width, decodeSize.Height, SKColorType.Rgba8888, SKAlphaType.Premul, SKColorSpace.CreateSrgb()));
        if (codec.GetPixels(decoded.Info, decoded.GetPixels()) != SKCodecResult.Success) return null;

        var scale = (double)longEdge / fullEdge;
        var target = decoded.Info.WithSize(Math.Max(1, (int)Math.Round(full.Width * scale)), Math.Max(1, (int)Math.Round(full.Height * scale)));
        using var resized = decoded.Resize(target, Sampling);
        if (resized is null) return null;

        using var upright = Upright(resized, codec.EncodedOrigin);
        using var encoded = (upright ?? resized).Encode(SKEncodedImageFormat.Webp, Quality);
        return encoded?.ToArray();
    }

    /// <summary>The decoder ignores the rotation flag, which browsers follow in the original. Null when the picture is upright already.</summary>
    private static SKBitmap? Upright(SKBitmap picture, SKEncodedOrigin origin)
    {
        float w = picture.Width, h = picture.Height;
        SKMatrix? turn = origin switch
        {
            SKEncodedOrigin.TopRight => new SKMatrix(-1, 0, w, 0, 1, 0, 0, 0, 1),
            SKEncodedOrigin.BottomRight => new SKMatrix(-1, 0, w, 0, -1, h, 0, 0, 1),
            SKEncodedOrigin.BottomLeft => new SKMatrix(1, 0, 0, 0, -1, h, 0, 0, 1),
            SKEncodedOrigin.LeftTop => new SKMatrix(0, 1, 0, 1, 0, 0, 0, 0, 1),
            SKEncodedOrigin.RightTop => new SKMatrix(0, -1, h, 1, 0, 0, 0, 0, 1),
            SKEncodedOrigin.RightBottom => new SKMatrix(0, -1, h, -1, 0, w, 0, 0, 1),
            SKEncodedOrigin.LeftBottom => new SKMatrix(0, 1, 0, -1, 0, w, 0, 0, 1),
            _ => null
        };
        if (turn is null) return null;

        var onItsSide = origin >= SKEncodedOrigin.LeftTop;
        var result = new SKBitmap(onItsSide ? picture.Info.WithSize(picture.Height, picture.Width) : picture.Info);
        using var canvas = new SKCanvas(result);
        canvas.Clear(SKColors.Transparent);
        canvas.SetMatrix(turn.Value);
        canvas.DrawBitmap(picture, 0, 0);
        return result;
    }

    /// <summary>JPEG can be decoded at a fraction of its size, which keeps a 48 megapixel photo from filling the memory.</summary>
    private static SKSizeI DecodeSize(SKCodec codec, int longEdge)
    {
        foreach (var fraction in new[] { 0.125f, 0.25f, 0.5f })
        {
            var size = codec.GetScaledDimensions(fraction);
            if (Math.Max(size.Width, size.Height) >= longEdge) return size;
        }
        return new SKSizeI(codec.Info.Width, codec.Info.Height);
    }
}
