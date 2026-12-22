using System.Buffers.Binary;

namespace Wegmarkerl.Businesslogic.Helpers;

/// <summary>Reads the rotation out of a JPEG's EXIF block and writes a block that holds nothing else.</summary>
internal static class ExifOrientation
{
    private const ushort OrientationTag = 0x0112;
    private const ushort ShortType = 3;
    private const int HeaderLength = 8;
    private const int EntryLength = 12;
    private const int ValueOffset = 8;

    private static ReadOnlySpan<byte> Signature => "Exif\0\0"u8;

    /// <summary>2 to 8, or null for an upright picture and for anything that is not a well-formed rotation.</summary>
    public static byte? Read(ReadOnlySpan<byte> app1)
    {
        if (!app1.StartsWith(Signature)) return null;
        var tiff = app1[Signature.Length..];
        if (tiff.Length < HeaderLength) return null;

        bool littleEndian;
        if (tiff.StartsWith("II*\0"u8)) littleEndian = true;
        else if (tiff.StartsWith("MM\0*"u8)) littleEndian = false;
        else return null;

        var directory = littleEndian ? BinaryPrimitives.ReadUInt32LittleEndian(tiff[4..]) : BinaryPrimitives.ReadUInt32BigEndian(tiff[4..]);
        if (directory > tiff.Length - 2) return null;

        var count = ReadShort(tiff[(int)directory..], littleEndian);
        var entries = tiff[((int)directory + 2)..];
        for (var i = 0; i < count && entries.Length >= EntryLength; i++, entries = entries[EntryLength..])
        {
            if (ReadShort(entries, littleEndian) != OrientationTag) continue;
            if (ReadShort(entries[2..], littleEndian) != ShortType) return null;
            var value = ReadShort(entries[ValueOffset..], littleEndian);
            return value is >= 2 and <= 8 ? (byte)value : null;
        }
        return null;
    }

    /// <summary>A whole APP1 segment, marker included.</summary>
    public static byte[] Segment(byte orientation) =>
    [
        0xFF, 0xE1, 0, 34, .. Signature,
        (byte)'M', (byte)'M', 0, 42, 0, 0, 0, HeaderLength,
        0, 1, OrientationTag >> 8, OrientationTag & 0xFF, 0, (byte)ShortType, 0, 0, 0, 1, 0, orientation, 0, 0,
        0, 0, 0, 0
    ];

    private static ushort ReadShort(ReadOnlySpan<byte> at, bool littleEndian) =>
        littleEndian ? BinaryPrimitives.ReadUInt16LittleEndian(at) : BinaryPrimitives.ReadUInt16BigEndian(at);
}
