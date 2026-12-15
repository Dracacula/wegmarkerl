using System.Buffers.Binary;
using System.Text;
using Wegmarkerl.Businesslogic.Helpers;
using Xunit;

namespace Wegmarkerl.Businesslogic.Tests;

public sealed class ImageMetadataStripperWebpTests
{
    private const byte IccFlag = 0x20;
    private const byte ExifFlag = 0x08;
    private const byte XmpFlag = 0x04;

    private static readonly byte[] ImageData = [0x2F, 0x00, 0x00, 0x00, 0x10, 0x07, 0x10]; // odd length -> padded
    private static readonly byte[] IccData = Encoding.ASCII.GetBytes("ICC-PROFILE"); // odd length -> padded

    internal static byte[] BuildWebp(bool withExif, bool withXmp, string gps = "GPS_LAT_47.2692_LON_11.4041_SECRET")
    {
        var chunks = new List<byte[]>();
        byte flags = IccFlag;
        if (withExif) flags |= ExifFlag;
        if (withXmp) flags |= XmpFlag;

        var vp8x = new byte[10];
        vp8x[0] = flags;
        vp8x[4] = 0; // canvas width - 1 = 0 (1px)
        vp8x[7] = 0; // canvas height - 1 = 0
        chunks.Add(Chunk("VP8X", vp8x));
        chunks.Add(Chunk("ICCP", IccData));
        chunks.Add(Chunk("VP8L", ImageData));
        if (withExif)
        {
            chunks.Add(Chunk("EXIF", Encoding.ASCII.GetBytes("MM\0*\0\0\0\b" + gps)));
        }
        if (withXmp)
        {
            chunks.Add(Chunk("XMP ", Encoding.ASCII.GetBytes("<x:xmpmeta>XMP_GPS_SECRET</x:xmpmeta>")));
        }

        var body = chunks.SelectMany(c => c).ToArray();
        var result = new byte[12 + body.Length];
        Encoding.ASCII.GetBytes("RIFF").CopyTo(result, 0);
        BinaryPrimitives.WriteUInt32LittleEndian(result.AsSpan(4), (uint)(4 + body.Length));
        Encoding.ASCII.GetBytes("WEBP").CopyTo(result, 8);
        body.CopyTo(result, 12);
        return result;
    }

    private static byte[] Chunk(string fourCc, byte[] payload)
    {
        var padded = payload.Length + (payload.Length & 1);
        var chunk = new byte[8 + padded];
        Encoding.ASCII.GetBytes(fourCc).CopyTo(chunk, 0);
        BinaryPrimitives.WriteUInt32LittleEndian(chunk.AsSpan(4), (uint)payload.Length);
        payload.CopyTo(chunk, 8);
        return chunk;
    }

    private static List<string> ChunkTypes(byte[] webp)
    {
        var types = new List<string>();
        var pos = 12;
        while (pos + 8 <= webp.Length)
        {
            types.Add(Encoding.ASCII.GetString(webp, pos, 4));
            var size = (int)BinaryPrimitives.ReadUInt32LittleEndian(webp.AsSpan(pos + 4));
            pos += 8 + size + (size & 1);
        }
        Assert.Equal(webp.Length, pos);
        return types;
    }

    [Fact]
    public void Webp_StripsExifAndXmp_ClearsFlags_AndFixesRiffSize()
    {
        var original = BuildWebp(withExif: true, withXmp: true);
        Assert.Contains("GPS_LAT_47.2692", Encoding.ASCII.GetString(original));

        var stripped = ImageMetadataStripper.Strip(original, "image/webp");

        var text = Encoding.ASCII.GetString(stripped);
        Assert.DoesNotContain("GPS_LAT_47.2692", text);
        Assert.DoesNotContain("XMP_GPS_SECRET", text);
        Assert.Equal(new[] { "VP8X", "ICCP", "VP8L" }, ChunkTypes(stripped));
        Assert.Equal((uint)(stripped.Length - 8), BinaryPrimitives.ReadUInt32LittleEndian(stripped.AsSpan(4)));

        var flags = stripped[20];
        Assert.Equal(0, flags & ExifFlag);
        Assert.Equal(0, flags & XmpFlag);
        Assert.Equal(IccFlag, flags & IccFlag);

        // Image payload is byte-identical to the metadata-free encoding.
        Assert.Equal(BuildWebp(withExif: false, withXmp: false), stripped);
    }

    [Fact]
    public void Webp_WithoutMetadata_IsReturnedUnchanged()
    {
        var clean = BuildWebp(withExif: false, withXmp: false);
        Assert.Same(clean, ImageMetadataStripper.Strip(clean, "image/webp"));
        Assert.True(ImageMetadataStripper.IsSupportedImageContentType("image/webp; charset=binary"));
    }

    [Theory]
    [InlineData(0)]
    [InlineData(1)]
    public void Webp_Malformed_IsReturnedUnchanged(int variant)
    {
        var bytes = BuildWebp(withExif: true, withXmp: false);
        if (variant == 0)
        {
            // RIFF size larger than the file.
            BinaryPrimitives.WriteUInt32LittleEndian(bytes.AsSpan(4), (uint)bytes.Length * 2);
        }
        else
        {
            // Chunk size running past the RIFF end.
            BinaryPrimitives.WriteUInt32LittleEndian(bytes.AsSpan(16), 0x7FFFFFF0);
        }

        Assert.Same(bytes, ImageMetadataStripper.Strip(bytes, "image/webp"));
    }

    [Fact]
    public async Task StripIfSupportedAsync_StripsWebpStreams()
    {
        using var input = new MemoryStream(BuildWebp(withExif: true, withXmp: false));
        var (stream, shouldDispose) = await ImageMetadataStripper.StripIfSupportedAsync(input, "image/webp", 1024 * 1024);
        Assert.True(shouldDispose);
        using var ms = new MemoryStream();
        await stream.CopyToAsync(ms);
        await stream.DisposeAsync();
        Assert.DoesNotContain("GPS_LAT", Encoding.ASCII.GetString(ms.ToArray()));
    }
}
