using System.Buffers.Binary;
using System.Text;
using Wegmarkerl.Businesslogic.Helpers;
using Xunit;

namespace Wegmarkerl.Businesslogic.Tests;

public sealed class ImageMetadataStripperOrientationTests
{
    private const string Secret = "GPS_LAT_47.2692_SECRET";
    private static readonly byte[] Picture = [0xFF, 0xDB, 0, 4, 1, 2, 0xFF, 0xDA, 0, 4, 1, 2, 0x11, 0x22, 0xFF, 0xD9];

    private static byte[] Segment(byte marker, byte[] payload)
    {
        var length = payload.Length + 2;
        return [0xFF, marker, (byte)(length >> 8), (byte)length, .. payload];
    }

    /// <summary>An EXIF block with a camera name, a rotation and a secret after the directory.</summary>
    private static byte[] Exif(ushort orientation, bool littleEndian, ushort type = 3, uint directoryAt = 8)
    {
        var tiff = new byte[8 + 2 + 24 + 4];
        void U16(int at, ushort v) { if (littleEndian) BinaryPrimitives.WriteUInt16LittleEndian(tiff.AsSpan(at), v); else BinaryPrimitives.WriteUInt16BigEndian(tiff.AsSpan(at), v); }
        void U32(int at, uint v) { if (littleEndian) BinaryPrimitives.WriteUInt32LittleEndian(tiff.AsSpan(at), v); else BinaryPrimitives.WriteUInt32BigEndian(tiff.AsSpan(at), v); }
        tiff[0] = tiff[1] = (byte)(littleEndian ? 'I' : 'M');
        U16(2, 42); U32(4, directoryAt); U16(8, 2);
        U16(10, 0x010F); U16(12, 2); U32(14, 4);
        U16(22, 0x0112); U16(24, type); U32(26, 1); U16(30, orientation);
        return Segment(0xE1, [.. "Exif\0\0"u8, .. tiff, .. Encoding.ASCII.GetBytes(Secret)]);
    }

    private static byte[] Jpeg(params byte[][] segments) => [0xFF, 0xD8, .. segments.SelectMany(s => s), .. Picture];
    private static byte[] Kept(byte orientation) =>
        Segment(0xE1, [.. "Exif\0\0"u8, (byte)'M', (byte)'M', 0, 42, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, orientation, 0, 0, 0, 0, 0, 0]);
    private static byte[] Strip(byte[] jpeg) => ImageMetadataStripper.Strip(jpeg, "image/jpeg");

    [Theory]
    [InlineData(2, true)]
    [InlineData(3, false)]
    [InlineData(6, true)]
    [InlineData(6, false)]
    [InlineData(8, true)]
    public void Rotation_is_all_that_is_kept_of_the_metadata(ushort orientation, bool littleEndian)
    {
        var stripped = Strip(Jpeg(Exif(orientation, littleEndian), Segment(0xFE, Encoding.ASCII.GetBytes(Secret))));

        Assert.Equal(Jpeg(Kept((byte)orientation)), stripped);
        Assert.Equal(stripped, Strip(stripped));
    }

    [Theory]
    [InlineData(1)]
    [InlineData(0)]
    [InlineData(9)]
    [InlineData(65535)]
    public void An_upright_or_senseless_rotation_leaves_no_metadata(ushort orientation) =>
        Assert.Equal(Jpeg(), Strip(Jpeg(Exif(orientation, true))));

    [Fact]
    public void Broken_metadata_is_dropped_whole()
    {
        Assert.Equal(Jpeg(), Strip(Jpeg(Exif(6, true, type: 4))));
        Assert.Equal(Jpeg(), Strip(Jpeg(Exif(6, true, directoryAt: uint.MaxValue))));
        Assert.Equal(Jpeg(), Strip(Jpeg(Exif(6, true, directoryAt: 60))));
        Assert.Equal(Jpeg(), Strip(Jpeg(Segment(0xE1, "Exif\0\0II"u8.ToArray()))));
        Assert.Equal(Jpeg(), Strip(Jpeg(Segment(0xE1, "http://ns.adobe.com/xap/1.0/\0<x/>"u8.ToArray()))));
    }

    [Fact]
    public void Only_the_first_rotation_counts() =>
        Assert.Equal(Jpeg(Kept(6)), Strip(Jpeg(Exif(6, true), Exif(3, true))));
}
