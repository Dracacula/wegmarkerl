using System.Text;
using Wegmarkerl.Businesslogic.Helpers;
using Xunit;

namespace Wegmarkerl.Businesslogic.Tests;

public sealed class ImageMetadataStripperGifTests
{
    private const string LocationMarker = "GPS_LAT_47.2692_LON_11.4041_SECRET";

    // Header + logical screen descriptor (1x1, global colour table of 2 entries) + colour table.
    private static readonly byte[] Head =
    [
        .. "GIF89a"u8, 0x01, 0x00, 0x01, 0x00, 0x80, 0x00, 0x00,
        0xFF, 0xFF, 0xFF, 0x00, 0x00, 0x00
    ];

    private static readonly byte[] GraphicControl = [0x21, 0xF9, 0x04, 0x01, 0x00, 0x00, 0x00, 0x00];

    private static readonly byte[] Frame =
    [
        0x2C, 0x00, 0x00, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00,
        0x02, 0x02, 0x44, 0x01, 0x00
    ];

    // Frame with a local colour table of 2 entries.
    private static readonly byte[] FrameWithLocalTable =
    [
        0x2C, 0x00, 0x00, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x80,
        0x00, 0x00, 0x00, 0xFF, 0x00, 0x00,
        0x02, 0x02, 0x44, 0x01, 0x00
    ];

    private static readonly byte[] NetscapeLoop =
    [
        0x21, 0xFF, 0x0B, .. "NETSCAPE2.0"u8, 0x03, 0x01, 0x00, 0x00, 0x00
    ];

    private static readonly byte[] Trailer = [0x3B];

    private static byte[] Comment(string text) =>
        [0x21, 0xFE, .. SubBlocks(Encoding.ASCII.GetBytes(text))];

    private static byte[] XmpApplication(string text) =>
        [0x21, 0xFF, 0x0B, .. "XMP DataXMP"u8, .. SubBlocks(Encoding.ASCII.GetBytes(text))];

    private static byte[] OddApplication(string text) =>
        [0x21, 0xFF, 0x05, .. "ABCDE"u8, .. SubBlocks(Encoding.ASCII.GetBytes(text))];

    private static byte[] SubBlocks(byte[] payload)
    {
        var result = new List<byte>();
        foreach (var chunk in payload.Chunk(255))
        {
            result.Add((byte)chunk.Length);
            result.AddRange(chunk);
        }
        result.Add(0x00);
        return [.. result];
    }

    private static byte[] Gif(params byte[][] blocks) => [.. Head, .. blocks.SelectMany(b => b)];

    private static bool Contains(byte[] data, string text) =>
        Encoding.ASCII.GetString(data).Contains(text, StringComparison.Ordinal);

    [Fact]
    public void Strip_Gif_RemovesCommentExtension()
    {
        var input = Gif(Comment(LocationMarker), GraphicControl, Frame, Trailer);

        var result = ImageMetadataStripper.Strip(input, "image/gif");

        Assert.False(Contains(result, LocationMarker));
        Assert.Equal(Gif(GraphicControl, Frame, Trailer), result);
    }

    [Fact]
    public void Strip_Gif_RemovesXmpAndOtherApplicationExtensions()
    {
        var longXmp = $"<x:xmpmeta>{new string('x', 400)}{LocationMarker}</x:xmpmeta>";
        var input = Gif(XmpApplication(longXmp), OddApplication(LocationMarker), Frame, Trailer);

        var result = ImageMetadataStripper.Strip(input, "image/gif");

        Assert.False(Contains(result, LocationMarker));
        Assert.Equal(Gif(Frame, Trailer), result);
    }

    [Fact]
    public void Strip_Gif_KeepsLoopExtensionAndFramesByteIdentical()
    {
        var input = Gif(NetscapeLoop, Comment(LocationMarker), GraphicControl, FrameWithLocalTable, GraphicControl, Frame, Trailer);

        var result = ImageMetadataStripper.Strip(input, "image/gif");

        Assert.Equal(Gif(NetscapeLoop, GraphicControl, FrameWithLocalTable, GraphicControl, Frame, Trailer), result);
    }

    [Fact]
    public void Strip_Gif_WithoutExtensions_IsUnchanged()
    {
        var input = Gif(GraphicControl, Frame, Trailer);

        Assert.Equal(input, ImageMetadataStripper.Strip(input, "image/gif"));
    }

    [Fact]
    public void Strip_Gif_DropsBytesAfterTrailer()
    {
        var input = Gif(Frame, Trailer, Encoding.ASCII.GetBytes(LocationMarker));

        var result = ImageMetadataStripper.Strip(input, "image/gif");

        Assert.Equal(Gif(Frame, Trailer), result);
    }

    [Fact]
    public void Strip_Gif_Truncated_Throws()
    {
        var input = Gif(Frame)[..^3];

        Assert.Throws<ValidationException>(() => ImageMetadataStripper.Strip(input, "image/gif"));
    }

    [Fact]
    public void Strip_Gif_MissingTrailer_Throws()
    {
        Assert.Throws<ValidationException>(() => ImageMetadataStripper.Strip(Gif(Frame), "image/gif"));
    }

    [Fact]
    public void Strip_Gif_UnknownBlockIntroducer_Throws()
    {
        Assert.Throws<ValidationException>(() => ImageMetadataStripper.Strip(Gif([0x99], Frame, Trailer), "image/gif"));
    }

    [Fact]
    public void Strip_Gif_HeaderOnly_Throws()
    {
        Assert.Throws<ValidationException>(() => ImageMetadataStripper.Strip("GIF89a\x01\x00\x01\x00"u8.ToArray(), "image/gif"));
    }

    [Fact]
    public async Task StripIfSupported_Gif_ReturnsStrippedStream()
    {
        using var input = new MemoryStream(Gif(Comment(LocationMarker), Frame, Trailer));

        var (stream, shouldDispose) = await ImageMetadataStripper.StripIfSupportedAsync(input, "image/gif", 1024 * 1024);

        Assert.True(shouldDispose);
        using var copy = new MemoryStream();
        await stream.CopyToAsync(copy);
        Assert.Equal(Gif(Frame, Trailer), copy.ToArray());
    }
}
