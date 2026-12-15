using System.Buffers.Binary;
using System.Text;
using Wegmarkerl.Businesslogic.Helpers;
using Wegmarkerl.Entities.Helpers;
using Wegmarkerl.Entities;
using Wegmarkerl.Entities.Enums;
using Wegmarkerl.Businesslogic.Rules;
using Xunit;

namespace Wegmarkerl.Businesslogic.Tests;

public sealed class P1DomainRulesTests
{
    [Fact]
    public void ImageMetadataStripper_Jpeg_StripsApp1ExifGps_WhilePreservingSoiApp0SosPayload()
    {
        var app0Payload = new byte[] { 0x4A, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00 };
        var exifGpsPayload = Encoding.ASCII.GetBytes("Exif\0\0GPS_LAT_48.2082_LON_16.3738_SECRET");
        var commentPayload = Encoding.ASCII.GetBytes("Camera-Comment-Secret");
        var sosHeader = new byte[] { 0x01, 0x01, 0x00, 0x00, 0x3F, 0x00 };
        var entropyScanData = new byte[] { 0x11, 0x22, 0xFF, 0x00, 0x33, 0x44, 0x55 };

        using var ms = new MemoryStream();
        // SOI
        ms.Write([0xFF, 0xD8]);
        // APP0 (keep)
        WriteJpegSegment(ms, 0xE0, app0Payload);
        // APP1 EXIF GPS (strip)
        WriteJpegSegment(ms, 0xE1, exifGpsPayload);
        // COM (strip)
        WriteJpegSegment(ms, 0xFE, commentPayload);
        // SOS + entropy payload (keep)
        WriteJpegSegment(ms, 0xDA, sosHeader);
        ms.Write(entropyScanData);
        // EOI
        ms.Write([0xFF, 0xD9]);

        var original = ms.ToArray();
        var stripped = ImageMetadataStripper.Strip(original, "image/jpeg");

        Assert.True(stripped.Length < original.Length);
        // Preserves SOI and EOI
        Assert.Equal(0xFF, stripped[0]);
        Assert.Equal(0xD8, stripped[1]);
        Assert.Equal(0xFF, stripped[^2]);
        Assert.Equal(0xD9, stripped[^1]);

        // Preserves APP0 ("JFIF") and SOS + entropy scan bytes
        Assert.Contains("JFIF", Encoding.ASCII.GetString(stripped));
        Assert.True(ContainsSequence(stripped, entropyScanData));

        // Strips APP1 EXIF GPS and COM payload
        Assert.DoesNotContain("GPS_LAT_48.2082", Encoding.ASCII.GetString(stripped));
        Assert.DoesNotContain("Camera-Comment-Secret", Encoding.ASCII.GetString(stripped));
    }

    [Fact]
    public void ImageMetadataStripper_Png_StripsExifAndTextChunks_WhilePreservingIhdrIdatIend()
    {
        var pngSignature = new byte[] { 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A };
        var ihdrData = new byte[13]; // minimal 13-byte IHDR payload
        ihdrData[3] = 1; // width = 1
        ihdrData[7] = 1; // height = 1
        var exifData = Encoding.ASCII.GetBytes("Exif-GPS-48.2082-16.3738");
        var textData = Encoding.ASCII.GetBytes("Author\0Secret-Photographer");
        var idatData = new byte[] { 0x78, 0x9C, 0x63, 0x60, 0x00, 0x00, 0x00, 0x02, 0x00, 0x01 };

        using var ms = new MemoryStream();
        ms.Write(pngSignature);
        WritePngChunk(ms, "IHDR", ihdrData);
        WritePngChunk(ms, "eXIf", exifData);
        WritePngChunk(ms, "tEXt", textData);
        WritePngChunk(ms, "IDAT", idatData);
        WritePngChunk(ms, "IEND", []);

        var original = ms.ToArray();
        var stripped = ImageMetadataStripper.Strip(original, "image/png");

        Assert.True(stripped.Length < original.Length);
        Assert.True(stripped.AsSpan(0, pngSignature.Length).SequenceEqual(pngSignature));

        var ascii = Encoding.ASCII.GetString(stripped);
        Assert.Contains("IHDR", ascii);
        Assert.Contains("IDAT", ascii);
        Assert.Contains("IEND", ascii);
        Assert.True(ContainsSequence(stripped, idatData));

        Assert.DoesNotContain("eXIf", ascii);
        Assert.DoesNotContain("tEXt", ascii);
        Assert.DoesNotContain("Exif-GPS", ascii);
        Assert.DoesNotContain("Secret-Photographer", ascii);
    }

    [Fact]
    public void ImageMetadataStripper_NonImageContentType_ReturnsInputUnchanged()
    {
        var pdfBytes = Encoding.ASCII.GetBytes("%PDF-1.4\nExif-Not-Stripped\n%%EOF");
        var result = ImageMetadataStripper.Strip(pdfBytes, "application/pdf");
        Assert.Same(pdfBytes, result);
    }

    [Fact]
    public void ShareScopeRules_LinkAttachment_HiddenWhenIncludeTicketsFalse_IncludedWhenTrue()
    {
        var tripId = Guid.NewGuid();
        var dayId = Guid.NewGuid();
        var stopId = Guid.NewGuid();
        var now = DateTimeOffset.UtcNow;

        var linkAttachment = new Attachment
        {
            Id = Guid.NewGuid(),
            TripId = tripId,
            OwnerType = AttachmentOwnerType.Stop,
            OwnerId = stopId,
            Kind = AttachmentKind.Link,
            Label = "Boarding Pass Portal",
            ExternalUrl = "https://tickets.example.com/secret-token-123"
        };

        var photoAttachment = new Attachment
        {
            Id = Guid.NewGuid(),
            TripId = tripId,
            OwnerType = AttachmentOwnerType.Stop,
            OwnerId = stopId,
            Kind = AttachmentKind.Image,
            Label = "Landmark Photo",
            FileName = "photo.jpg"
        };

        var trip = new Trip
        {
            Id = tripId,
            Title = "Vienna",
            Days =
            [
                new TripDay
                {
                    Id = dayId,
                    TripId = tripId,
                    SortOrder = 0,
                    Title = "Day 1",
                    Stops =
                    [
                        new TripStop
                        {
                            Id = stopId,
                            TripDayId = dayId,
                            SortOrder = 0,
                            Title = "Airport"
                        }
                    ]
                }
            ],
            Attachments = [linkAttachment, photoAttachment]
        };

        var shareWithoutTickets = new ShareLink
        {
            Id = Guid.NewGuid(),
            TripId = tripId,
            ScopeType = ShareScopeType.FullTrip,
            IncludeTickets = false
        };

        var shareWithTickets = new ShareLink
        {
            Id = Guid.NewGuid(),
            TripId = tripId,
            ScopeType = ShareScopeType.FullTrip,
            IncludeTickets = true
        };

        Assert.True(ShareScopeRules.IsTicketKind(AttachmentKind.Link));

        var hiddenProjection = ShareScopeRules.Project(trip, shareWithoutTickets);
        var hiddenStopAttachments = hiddenProjection.Days[0].Stops[0].Attachments;
        Assert.Single(hiddenStopAttachments);
        Assert.Equal(photoAttachment.Id, hiddenStopAttachments[0].Id);
        Assert.False(ShareScopeRules.CanAccessAttachment(trip, shareWithoutTickets, linkAttachment, now));
        Assert.True(ShareScopeRules.CanAccessAttachment(trip, shareWithoutTickets, photoAttachment, now));

        var includedProjection = ShareScopeRules.Project(trip, shareWithTickets);
        var includedStopAttachments = includedProjection.Days[0].Stops[0].Attachments;
        Assert.Equal(2, includedStopAttachments.Count);
        Assert.Contains(includedStopAttachments, a => a.Id == linkAttachment.Id);
        Assert.True(ShareScopeRules.CanAccessAttachment(trip, shareWithTickets, linkAttachment, now));
    }

    private static void WriteJpegSegment(Stream stream, byte marker, byte[] payload)
    {
        var length = payload.Length + 2;
        stream.WriteByte(0xFF);
        stream.WriteByte(marker);
        stream.WriteByte((byte)(length >> 8));
        stream.WriteByte((byte)(length & 0xFF));
        stream.Write(payload);
    }

    private static void WritePngChunk(Stream stream, string type, byte[] data)
    {
        Span<byte> lenBytes = stackalloc byte[4];
        BinaryPrimitives.WriteUInt32BigEndian(lenBytes, (uint)data.Length);
        stream.Write(lenBytes);
        stream.Write(Encoding.ASCII.GetBytes(type));
        stream.Write(data);
        // 4-byte CRC placeholder
        stream.Write([0x00, 0x00, 0x00, 0x00]);
    }

    private static bool ContainsSequence(byte[] haystack, byte[] needle)
    {
        for (var i = 0; i <= haystack.Length - needle.Length; i++)
        {
            if (haystack.AsSpan(i, needle.Length).SequenceEqual(needle))
            {
                return true;
            }
        }
        return false;
    }
}
