using System.Buffers.Binary;

namespace Wegmarkerl.Businesslogic.Helpers;

/// <summary>
/// Byte-level metadata stripper for JPEG (APP1 EXIF/XMP, APP13 IPTC, COM),
/// PNG (eXIf, tEXt, zTXt, iTXt), WebP (RIFF EXIF / XMP chunks) and GIF (comment and application
/// extensions other than animation looping) with zero external dependencies.
/// Of a JPEG's EXIF only the rotation is kept, in a newly written block.
/// Leaves other file types and malformed/tiny synthetic JPEG/PNG/WebP inputs untouched; malformed
/// GIFs are rejected because their metadata blocks cannot be located safely.
/// </summary>
public static class ImageMetadataStripper
{
    private static readonly byte[] PngSignature = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A];

    public static bool IsSupportedImageContentType(string? contentType)
    {
        var normalized = NormalizeContentType(contentType);
        return normalized.Equals("image/jpeg", StringComparison.OrdinalIgnoreCase) ||
               normalized.Equals("image/png", StringComparison.OrdinalIgnoreCase) ||
               normalized.Equals("image/webp", StringComparison.OrdinalIgnoreCase) ||
               normalized.Equals("image/gif", StringComparison.OrdinalIgnoreCase);
    }

    public static async Task<(Stream Stream, bool ShouldDispose)> StripIfSupportedAsync(
        Stream input,
        string? contentType,
        long maxBytes,
        CancellationToken cancellationToken = default)
    {
        if (!IsSupportedImageContentType(contentType))
        {
            return (input, false);
        }

        using var bufferStream = new MemoryStream();
        var chunk = new byte[81920];
        long totalRead = 0;
        int read;
        while ((read = await input.ReadAsync(chunk, cancellationToken)) > 0)
        {
            totalRead += read;
            if (totalRead > maxBytes)
            {
                throw new ValidationException($"File exceeds the maximum allowed size of {maxBytes / (1024 * 1024)} MB.");
            }
            bufferStream.Write(chunk, 0, read);
        }

        var original = bufferStream.ToArray();
        var stripped = Strip(original, contentType);
        return (new MemoryStream(stripped, writable: false), true);
    }

    public static byte[] Strip(byte[] data, string? contentType)
    {
        if (data.Length == 0)
        {
            return data;
        }

        var normalized = NormalizeContentType(contentType);
        if (normalized.Equals("image/jpeg", StringComparison.OrdinalIgnoreCase))
        {
            return StripJpeg(data);
        }

        if (normalized.Equals("image/png", StringComparison.OrdinalIgnoreCase))
        {
            return StripPng(data);
        }

        if (normalized.Equals("image/webp", StringComparison.OrdinalIgnoreCase))
        {
            return StripWebp(data);
        }

        if (normalized.Equals("image/gif", StringComparison.OrdinalIgnoreCase))
        {
            return StripGif(data);
        }

        return data;
    }

    /// <summary>
    /// Walks the GIF block structure and drops Comment Extensions and Application Extensions
    /// (XMP and others) except the NETSCAPE2.0 / ANIMEXTS1.0 looping block. Everything else is
    /// copied byte for byte; bytes after the trailer are dropped.
    /// </summary>
    private static byte[] StripGif(byte[] data)
    {
        const int headerAndScreenDescriptor = 13;
        if (data.Length < headerAndScreenDescriptor ||
            data[0] != (byte)'G' || data[1] != (byte)'I' || data[2] != (byte)'F')
        {
            throw InvalidGif();
        }

        using var output = new MemoryStream(data.Length);
        var pos = headerAndScreenDescriptor + ColorTableLength(data[10]);
        Require(data, pos);
        output.Write(data, 0, pos);

        while (true)
        {
            Require(data, pos + 1);
            var start = pos;
            switch (data[pos])
            {
                case 0x2C: // Image descriptor, optional local colour table, LZW minimum code size, data.
                    Require(data, pos + 11);
                    pos += 10 + ColorTableLength(data[pos + 9]) + 1;
                    pos = SkipSubBlocks(data, pos);
                    output.Write(data, start, pos - start);
                    break;

                case 0x21: // Extension: introducer, label, sub-blocks.
                    Require(data, pos + 2);
                    var label = data[pos + 1];
                    var keep = label switch
                    {
                        0xFE => false,
                        0xFF => IsLoopingApplicationBlock(data, pos + 2),
                        _ => true
                    };
                    pos = SkipSubBlocks(data, pos + 2);
                    if (keep)
                    {
                        output.Write(data, start, pos - start);
                    }
                    break;

                case 0x3B: // Trailer.
                    output.WriteByte(0x3B);
                    return output.ToArray();

                default:
                    throw InvalidGif();
            }
        }

        static int ColorTableLength(byte packed) => (packed & 0x80) != 0 ? 3 << ((packed & 0x07) + 1) : 0;

        static int SkipSubBlocks(byte[] data, int pos)
        {
            while (true)
            {
                Require(data, pos + 1);
                var length = data[pos];
                pos += 1 + length;
                if (length == 0)
                {
                    return pos;
                }
            }
        }

        static bool IsLoopingApplicationBlock(byte[] data, int pos)
        {
            if (pos + 12 > data.Length || data[pos] != 11)
            {
                return false;
            }

            var identifier = data.AsSpan(pos + 1, 11);
            return identifier.SequenceEqual("NETSCAPE2.0"u8) || identifier.SequenceEqual("ANIMEXTS1.0"u8);
        }

        static void Require(byte[] data, int length)
        {
            if (length > data.Length)
            {
                throw InvalidGif();
            }
        }

        static ValidationException InvalidGif() => new("Invalid GIF image.");
    }

    private const byte VP8XExifFlag = 0x08;
    private const byte VP8XXmpFlag = 0x04;

    /// <summary>
    /// Removes the "EXIF" and "XMP " chunks from a RIFF/WebP container, clears the matching
    /// VP8X feature flags and rewrites the RIFF size. Image data and ICC profiles are kept.
    /// </summary>
    private static byte[] StripWebp(byte[] data)
    {
        if (data.Length < 12 ||
            !MatchesChunkType(data.AsSpan(0, 4), 'R', 'I', 'F', 'F') ||
            !MatchesChunkType(data.AsSpan(8, 4), 'W', 'E', 'B', 'P'))
        {
            return data;
        }

        // Only walk the bytes the RIFF header declares; ignore trailing garbage beyond it.
        var riffEnd = 8L + BinaryPrimitives.ReadUInt32LittleEndian(data.AsSpan(4, 4));
        if (riffEnd > data.Length || riffEnd < 12)
        {
            return data;
        }

        using var output = new MemoryStream(data.Length);
        output.Write(data, 0, 12);

        var pos = 12L;
        var strippedAny = false;
        var vp8xFlagsOffset = -1L;

        while (pos < riffEnd)
        {
            if (pos + 8 > riffEnd)
            {
                return data;
            }

            var type = data.AsSpan((int)pos, 4);
            var payloadLength = (long)BinaryPrimitives.ReadUInt32LittleEndian(data.AsSpan((int)pos + 4, 4));
            var paddedLength = payloadLength + (payloadLength & 1);
            var totalChunkLength = 8 + paddedLength;
            if (pos + 8 + payloadLength > riffEnd)
            {
                return data;
            }

            // The pad byte of the last chunk may be missing in sloppy encoders.
            if (pos + totalChunkLength > riffEnd)
            {
                totalChunkLength = riffEnd - pos;
            }

            if (MatchesChunkType(type, 'E', 'X', 'I', 'F') || MatchesChunkType(type, 'X', 'M', 'P', ' '))
            {
                strippedAny = true;
                pos += totalChunkLength;
                continue;
            }

            if (MatchesChunkType(type, 'V', 'P', '8', 'X') && payloadLength >= 10 && vp8xFlagsOffset < 0)
            {
                vp8xFlagsOffset = output.Position + 8;
            }

            output.Write(data, (int)pos, (int)totalChunkLength);
            pos += totalChunkLength;
        }

        if (!strippedAny)
        {
            return data;
        }

        var result = output.ToArray();
        if (vp8xFlagsOffset >= 0)
        {
            result[vp8xFlagsOffset] &= unchecked((byte)~(VP8XExifFlag | VP8XXmpFlag));
        }

        BinaryPrimitives.WriteUInt32LittleEndian(result.AsSpan(4, 4), (uint)(result.Length - 8));
        return result;
    }

    private static byte[] StripJpeg(byte[] data)
    {
        if (data.Length < 4 || data[0] != 0xFF || data[1] != 0xD8)
        {
            return data;
        }

        using var output = new MemoryStream(data.Length);
        output.WriteByte(0xFF);
        output.WriteByte(0xD8);

        var pos = 2;
        var strippedAny = false;
        var orientationKept = false;

        while (pos < data.Length)
        {
            if (data[pos] != 0xFF)
            {
                return data;
            }

            while (pos < data.Length && data[pos] == 0xFF)
            {
                pos++;
            }

            if (pos >= data.Length)
            {
                return data;
            }

            var marker = data[pos++];
            if (marker == 0x00)
            {
                return data;
            }

            // EOI
            if (marker == 0xD9)
            {
                output.WriteByte(0xFF);
                output.WriteByte(0xD9);
                break;
            }

            // Standalone markers without length (SOI, TEM, RST0..RST7)
            if (marker == 0xD8 || marker == 0x01 || (marker >= 0xD0 && marker <= 0xD7))
            {
                output.WriteByte(0xFF);
                output.WriteByte(marker);
                continue;
            }

            if (pos + 2 > data.Length)
            {
                return data;
            }

            var segmentLength = (data[pos] << 8) | data[pos + 1];
            if (segmentLength < 2 || pos + segmentLength > data.Length)
            {
                return data;
            }

            // Start of Scan (SOS): copy header and entropy-coded scan data until next marker
            if (marker == 0xDA)
            {
                output.WriteByte(0xFF);
                output.WriteByte(marker);
                output.Write(data, pos, segmentLength);
                pos += segmentLength;

                var scanStart = pos;
                while (pos < data.Length)
                {
                    if (data[pos] != 0xFF)
                    {
                        pos++;
                        continue;
                    }

                    var ffStart = pos;
                    while (pos < data.Length && data[pos] == 0xFF)
                    {
                        pos++;
                    }

                    if (pos >= data.Length)
                    {
                        break;
                    }

                    var next = data[pos];
                    if (next == 0x00 || (next >= 0xD0 && next <= 0xD7))
                    {
                        pos++;
                        continue;
                    }

                    pos = ffStart;
                    break;
                }

                output.Write(data, scanStart, pos - scanStart);
                continue;
            }

            // Strip APP1 (EXIF/XMP), APP13 (IPTC), and COM (comments); without its rotation a phone photo would lie on its side
            if (marker is 0xE1 or 0xED or 0xFE)
            {
                if (marker == 0xE1 && !orientationKept &&
                    ExifOrientation.Read(data.AsSpan(pos + 2, segmentLength - 2)) is { } orientation)
                {
                    output.Write(ExifOrientation.Segment(orientation));
                    orientationKept = true;
                }

                strippedAny = true;
                pos += segmentLength;
                continue;
            }

            // Keep APP0 (JFIF), APP2 (ICC), DQT, DHT, SOF*, DRI, etc. intact
            output.WriteByte(0xFF);
            output.WriteByte(marker);
            output.Write(data, pos, segmentLength);
            pos += segmentLength;
        }

        return strippedAny ? output.ToArray() : data;
    }

    private static byte[] StripPng(byte[] data)
    {
        if (data.Length <= PngSignature.Length || !data.AsSpan(0, PngSignature.Length).SequenceEqual(PngSignature))
        {
            return data;
        }

        using var output = new MemoryStream(data.Length);
        output.Write(PngSignature, 0, PngSignature.Length);

        var pos = PngSignature.Length;
        var strippedAny = false;

        while (pos < data.Length)
        {
            if (pos + 12L > data.Length)
            {
                return data;
            }

            var chunkLength = BinaryPrimitives.ReadUInt32BigEndian(data.AsSpan(pos, 4));
            var totalChunkLength = 12L + chunkLength;
            if (pos + totalChunkLength > data.Length)
            {
                return data;
            }

            var type = data.AsSpan(pos + 4, 4);
            var isMetadataChunk =
                MatchesChunkType(type, 'e', 'X', 'I', 'f') ||
                MatchesChunkType(type, 't', 'E', 'X', 't') ||
                MatchesChunkType(type, 'z', 'T', 'X', 't') ||
                MatchesChunkType(type, 'i', 'T', 'X', 't');

            if (isMetadataChunk)
            {
                strippedAny = true;
                pos += (int)totalChunkLength;
                continue;
            }

            output.Write(data, pos, (int)totalChunkLength);
            var isIend = MatchesChunkType(type, 'I', 'E', 'N', 'D');
            pos += (int)totalChunkLength;

            if (isIend)
            {
                break;
            }
        }

        return strippedAny ? output.ToArray() : data;
    }

    private static bool MatchesChunkType(ReadOnlySpan<byte> type, char c0, char c1, char c2, char c3) =>
        type[0] == (byte)c0 && type[1] == (byte)c1 && type[2] == (byte)c2 && type[3] == (byte)c3;

    private static string NormalizeContentType(string? contentType) =>
        (contentType ?? string.Empty).Split(';')[0].Trim();
}
