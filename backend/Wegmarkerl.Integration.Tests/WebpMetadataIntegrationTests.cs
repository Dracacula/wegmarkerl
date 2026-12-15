using System.Buffers.Binary;
using System.IO.Compression;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using Wegmarkerl.API.Json;
using Wegmarkerl.Entities.DTOs;
using Wegmarkerl.Entities.Enums;
using Xunit;

namespace Wegmarkerl.Integration.Tests;

/// <summary>GPS/EXIF must not survive in stored WebP images, neither via upload nor via ZIP import.</summary>
public sealed class WebpMetadataIntegrationTests
{
    private const string GpsMarker = "GPS_LAT_47.2692_LON_11.4041_SECRET";

    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        Converters = { new JsonStringEnumConverter(), new TimeOnlyJsonConverter() }
    };

    private static byte[] Chunk(string fourCc, byte[] payload)
    {
        var chunk = new byte[8 + payload.Length + (payload.Length & 1)];
        Encoding.ASCII.GetBytes(fourCc).CopyTo(chunk, 0);
        BinaryPrimitives.WriteUInt32LittleEndian(chunk.AsSpan(4), (uint)payload.Length);
        payload.CopyTo(chunk, 8);
        return chunk;
    }

    private static byte[] WebpWithGpsExif()
    {
        var vp8x = new byte[10];
        vp8x[0] = 0x08; // EXIF flag
        var body = Chunk("VP8X", vp8x)
            .Concat(Chunk("VP8L", [0x2F, 0x00, 0x00, 0x00, 0x10, 0x07, 0x10]))
            .Concat(Chunk("EXIF", Encoding.ASCII.GetBytes("MM\0*\0\0\0\b" + GpsMarker)))
            .ToArray();
        var result = new byte[12 + body.Length];
        Encoding.ASCII.GetBytes("RIFF").CopyTo(result, 0);
        BinaryPrimitives.WriteUInt32LittleEndian(result.AsSpan(4), (uint)(4 + body.Length));
        Encoding.ASCII.GetBytes("WEBP").CopyTo(result, 8);
        body.CopyTo(result, 12);
        return result;
    }

    private static async Task RegisterAsync(HttpClient client, string email)
    {
        var resp = await client.PostAsJsonAsync(
            "/api/auth/register",
            new RegisterRequest(email, "Photographer", "Password123!", SetupToken: TestSetup.Token));
        resp.EnsureSuccessStatusCode();
        var me = (await resp.Content.ReadFromJsonAsync<UserMeDto>(JsonOptions))!;
        client.DefaultRequestHeaders.Add("X-CSRF-Token", me.CsrfToken);
    }

    private static async Task AssertStoredWithoutGpsAsync(HttpClient client, Guid attachmentId)
    {
        var bytes = await client.GetByteArrayAsync($"/api/attachments/{attachmentId}");
        Assert.Equal("RIFF", Encoding.ASCII.GetString(bytes, 0, 4));
        Assert.Equal("WEBP", Encoding.ASCII.GetString(bytes, 8, 4));
        Assert.DoesNotContain(GpsMarker, Encoding.ASCII.GetString(bytes));
        Assert.Equal((uint)(bytes.Length - 8), BinaryPrimitives.ReadUInt32LittleEndian(bytes.AsSpan(4)));
        Assert.Equal(0, bytes[20] & 0x08);
    }

    [Fact]
    public async Task UploadedWebp_IsStoredWithoutExifGps()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var client = factory.CreateCookieClient();
        await RegisterAsync(client, "webp-upload@wegmarkerl.test");
        var trip = (await (await client.PostAsJsonAsync("/api/trips", new CreateTripRequest("Webp", null, null, null, false)))
            .Content.ReadFromJsonAsync<TripDetailDto>(JsonOptions))!;

        using var form = new MultipartFormDataContent();
        form.Add(new StringContent(AttachmentOwnerType.Trip.ToString()), "ownerType");
        form.Add(new StringContent(trip.Id.ToString()), "ownerId");
        form.Add(new StringContent(AttachmentKind.Image.ToString()), "kind");
        form.Add(new StringContent("Photo"), "label");
        var content = new ByteArrayContent(WebpWithGpsExif());
        content.Headers.ContentType = new MediaTypeHeaderValue("image/webp");
        form.Add(content, "file", "photo.webp");

        var resp = await client.PostAsync($"/api/trips/{trip.Id}/attachments", form);
        Assert.Equal(HttpStatusCode.Created, resp.StatusCode);
        var att = (await resp.Content.ReadFromJsonAsync<AttachmentDto>(JsonOptions))!;

        await AssertStoredWithoutGpsAsync(client, att.Id);
    }

    [Fact]
    public async Task ImportedTripZip_StripsExifGpsFromWebpAttachments()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var client = factory.CreateCookieClient();
        await RegisterAsync(client, "webp-import@wegmarkerl.test");

        var dayId = Guid.NewGuid();
        var stopId = Guid.NewGuid();
        const string entryPath = "attachments/photo.webp";
        var webp = WebpWithGpsExif();

        var tripJson = JsonSerializer.Serialize(new
        {
            formatVersion = 1,
            exportedAt = DateTimeOffset.UtcNow,
            trip = new
            {
                id = Guid.NewGuid(),
                title = "Imported Webp",
                description = (string?)null,
                startDate = "2026-09-01",
                endDate = "2026-09-01",
                generalNotes = (string?)null,
                customCategories = Array.Empty<object>(),
                days = new[]
                {
                    new
                    {
                        id = dayId,
                        kind = "Day",
                        date = "2026-09-01",
                        title = "Day 1",
                        sortOrder = 0,
                        notes = (string?)null,
                        stops = new[]
                        {
                            new
                            {
                                id = stopId,
                                categoryId = (Guid?)null,
                                sortOrder = 0,
                                title = "Viewpoint",
                                startTime = (string?)null,
                                endTime = (string?)null,
                                latitude = (double?)null,
                                longitude = (double?)null,
                                address = (string?)null,
                                websiteUrl = (string?)null,
                                bookingRef = (string?)null,
                                metadataJson = (string?)null,
                                notes = (string?)null,
                                isPrivateNotes = false
                            }
                        },
                        legs = Array.Empty<object>()
                    }
                },
                attachments = new[]
                {
                    new
                    {
                        id = Guid.NewGuid(),
                        ownerType = "Stop",
                        ownerId = stopId,
                        kind = "Image",
                        label = "Photo",
                        fileName = "photo.webp",
                        contentType = "image/webp",
                        sizeBytes = (long)webp.Length,
                        externalUrl = (string?)null,
                        bookingCode = (string?)null,
                        archiveEntryPath = entryPath
                    }
                }
            }
        });

        byte[] zipBytes;
        using (var ms = new MemoryStream())
        {
            using (var archive = new ZipArchive(ms, ZipArchiveMode.Create, leaveOpen: true))
            {
                await using (var s = archive.CreateEntry("trip.json").Open())
                {
                    await s.WriteAsync(Encoding.UTF8.GetBytes(tripJson));
                }
                await using (var s = archive.CreateEntry(entryPath).Open())
                {
                    await s.WriteAsync(webp);
                }
            }
            zipBytes = ms.ToArray();
        }

        using var importForm = new MultipartFormDataContent();
        var zipContent = new ByteArrayContent(zipBytes);
        zipContent.Headers.ContentType = new MediaTypeHeaderValue("application/zip");
        importForm.Add(zipContent, "file", "trip.zip");

        var importResp = await client.PostAsync("/api/trips/import", importForm);
        Assert.Equal(HttpStatusCode.Created, importResp.StatusCode);
        var imported = (await importResp.Content.ReadFromJsonAsync<TripDetailDto>(JsonOptions))!;
        var att = Assert.Single(Assert.Single(imported.Days[0].Stops).Attachments);
        Assert.True(att.SizeBytes < webp.Length);

        await AssertStoredWithoutGpsAsync(client, att.Id);
    }
}
