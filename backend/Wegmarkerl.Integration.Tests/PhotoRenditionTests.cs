using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.Extensions.DependencyInjection;
using SkiaSharp;
using Wegmarkerl.Businesslogic.Interfaces;
using Wegmarkerl.Businesslogic.Storage;
using Wegmarkerl.Entities.DTOs;
using Wegmarkerl.Entities.Enums;
using Xunit;

namespace Wegmarkerl.Integration.Tests;

public sealed class PhotoRenditionTests : IDisposable
{
    private static readonly JsonSerializerOptions Json = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        Converters = { new JsonStringEnumConverter() }
    };

    private readonly WegmarkerlWebApplicationFactory _factory = new();
    private readonly HttpClient _owner;

    public PhotoRenditionTests() => _owner = _factory.CreateCookieClient();

    [Theory]
    [InlineData("thumb", 640, 427)]
    [InlineData("page", 1280, 853)]
    public async Task A_large_photo_is_served_smaller_in_its_own_proportions(string size, int width, int height)
    {
        var (_, id, original) = await PhotoAsync(3000, 2000);

        var response = await _owner.GetAsync($"/api/attachments/{id}?size={size}");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal("image/webp", response.Content.Headers.ContentType!.MediaType);
        var bytes = await response.Content.ReadAsByteArrayAsync();
        using var picture = SKBitmap.Decode(bytes);
        Assert.Equal((width, height), (picture.Width, picture.Height));
        Assert.True(bytes.Length < original.Length);
        Assert.Equal(bytes, await _owner.GetByteArrayAsync($"/api/attachments/{id}?size={size}"));
    }

    [Fact]
    public async Task A_portrait_photo_is_limited_by_its_height_and_transparency_survives()
    {
        var (_, id, _) = await PhotoAsync(1000, 2000, SKEncodedImageFormat.Png, "image/png", SKColors.Transparent);
        using var picture = SKBitmap.Decode(await _owner.GetByteArrayAsync($"/api/attachments/{id}?size=thumb"));
        Assert.Equal((320, 640), (picture.Width, picture.Height));
        Assert.Equal(0, picture.GetPixel(10, 10).Alpha);
    }

    [Fact]
    public async Task Without_a_size_the_original_is_served_untouched()
    {
        var (_, id, original) = await PhotoAsync(3000, 2000);
        await _owner.GetAsync($"/api/attachments/{id}?size=thumb");
        Assert.Equal(original, await _owner.GetByteArrayAsync($"/api/attachments/{id}"));
    }

    [Fact]
    public async Task Small_animated_and_unreadable_images_and_documents_come_as_they_are()
    {
        var trip = await TripAsync();
        var small = Picture(300, 200, SKEncodedImageFormat.Jpeg, SKColors.Teal);
        byte[] broken = [0xFF, 0xD8, 0xFF, 0xE0, 0, 4, 1, 2, 0xFF, 0xD9];
        var gif = Convert.FromBase64String("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7");
        var pdf = "%PDF-1.4 test"u8.ToArray();

        foreach (var (bytes, type) in new[] { (small, "image/jpeg"), (broken, "image/jpeg"), (gif, "image/gif"), (pdf, "application/pdf") })
        {
            var id = await UploadAsync(trip, bytes, type);
            var original = await _owner.GetByteArrayAsync($"/api/attachments/{id}");
            var response = await _owner.GetAsync($"/api/attachments/{id}?size=thumb");
            Assert.Equal(type, response.Content.Headers.ContentType!.MediaType);
            Assert.Equal(original, await response.Content.ReadAsByteArrayAsync());
        }
        Assert.Empty(StoredRenditions());
    }

    [Theory]
    [InlineData("huge")]
    [InlineData("1")]
    [InlineData("4000")]
    public async Task An_unknown_size_is_refused(string size)
    {
        var (_, id, _) = await PhotoAsync(800, 600);
        Assert.Equal(HttpStatusCode.BadRequest, (await _owner.GetAsync($"/api/attachments/{id}?size={size}")).StatusCode);
    }

    [Fact]
    public async Task A_small_version_is_guarded_like_its_original()
    {
        var (trip, id, _) = await PhotoAsync(1600, 1200);
        await _owner.GetAsync($"/api/attachments/{id}?size=thumb");
        using var stranger = _factory.CreateCookieClient();

        Assert.Equal(HttpStatusCode.Unauthorized, (await stranger.GetAsync($"/api/attachments/{id}?size=thumb")).StatusCode);
        await RegisterAsync(stranger, "stranger@wegmarkerl.test");
        var original = await stranger.GetAsync($"/api/attachments/{id}");
        Assert.False(original.IsSuccessStatusCode);
        Assert.Equal(original.StatusCode, (await stranger.GetAsync($"/api/attachments/{id}?size=thumb")).StatusCode);

        var created = await _owner.PostAsJsonAsync($"/api/trips/{trip}/shares", new CreateShareLinkRequest("Family", ShareScopeType.FullTrip, null, null), Json);
        var token = (await created.Content.ReadFromJsonAsync<ShareLinkDto>(Json))!.Token;
        var viaLink = await stranger.GetAsync($"/api/shares/{token}/attachments/{id}");
        var smallViaLink = await stranger.GetAsync($"/api/shares/{token}/attachments/{id}?size=thumb");
        Assert.Equal(viaLink.StatusCode, smallViaLink.StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await stranger.GetAsync($"/api/shares/{token}/attachments/{Guid.NewGuid()}?size=thumb")).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await stranger.GetAsync($"/api/shares/{token}/attachments/{id}?size=huge")).StatusCode);
    }

    [Fact]
    public async Task Small_versions_go_with_their_photo()
    {
        var (trip, id, _) = await PhotoAsync(1600, 1200);
        await _owner.GetAsync($"/api/attachments/{id}?size=thumb");
        await _owner.GetAsync($"/api/attachments/{id}?size=page");
        Assert.Equal(2, StoredRenditions().Length);

        Assert.Equal(HttpStatusCode.NoContent, (await _owner.DeleteAsync($"/api/trips/{trip}/attachments/{id}")).StatusCode);
        Assert.Empty(StoredRenditions());
    }

    /// <summary>The red corner starts at the top left of the stored pixels; each rotation flag moves it.</summary>
    [Theory]
    [InlineData(2, false, true, false)]
    [InlineData(3, false, true, true)]
    [InlineData(4, false, false, true)]
    [InlineData(5, true, false, false)]
    [InlineData(6, true, true, false)]
    [InlineData(7, true, true, true)]
    [InlineData(8, true, false, true)]
    public async Task A_photo_taken_sideways_keeps_its_rotation_and_its_small_version_stands_upright(byte orientation, bool onItsSide, bool right, bool bottom)
    {
        using var bitmap = new SKBitmap(1600, 800);
        using (var canvas = new SKCanvas(bitmap))
        {
            canvas.Clear(SKColors.Blue);
            using var red = new SKPaint { Color = SKColors.Red };
            canvas.DrawRect(0, 0, 400, 200, red);
        }
        using var data = bitmap.Encode(SKEncodedImageFormat.Jpeg, 95);
        var plain = data.ToArray();
        byte[] exif = [0xFF, 0xE1, 0, 34, .. "Exif\0\0MM\0*\0\0\0\b"u8, 0, 1, 1, 0x12, 0, 3, 0, 0, 0, 1, 0, orientation, 0, 0, 0, 0, 0, 0];
        var id = await UploadAsync(await TripAsync(), [plain[0], plain[1], .. exif, .. plain[2..]], "image/jpeg");

        using var stored = SKCodec.Create(new MemoryStream(await _owner.GetByteArrayAsync($"/api/attachments/{id}")));
        Assert.Equal(orientation, (byte)stored.EncodedOrigin);

        using var small = SKBitmap.Decode(await _owner.GetByteArrayAsync($"/api/attachments/{id}?size=thumb"));
        Assert.Equal(onItsSide ? (320, 640) : (640, 320), (small.Width, small.Height));
        var corner = small.GetPixel(right ? small.Width - 20 : 20, bottom ? small.Height - 20 : 20);
        var opposite = small.GetPixel(right ? 20 : small.Width - 20, bottom ? 20 : small.Height - 20);
        Assert.True(corner.Red > 200 && corner.Blue < 60, $"corner is {corner}");
        Assert.True(opposite.Blue > 200 && opposite.Red < 60, $"opposite is {opposite}");
    }

    [Fact]
    public async Task Many_readers_at_once_all_get_the_small_version()
    {
        // Not over HTTP: the test host shares one SQLite connection, which parallel requests would fight over.
        var storage = _factory.Services.GetRequiredService<IFileStorage>();
        var renditions = _factory.Services.GetRequiredService<PhotoRenditions>();
        var stored = await storage.SaveAsync(new MemoryStream(Picture(2400, 1600, SKEncodedImageFormat.Jpeg, SKColors.Teal)), "p.jpg", "image/jpeg", 10_000_000);

        var answers = await Task.WhenAll(Enumerable.Range(0, 8).Select(_ => Task.Run(async () =>
        {
            await using var small = await renditions.OpenAsync(stored.StorageKey, stored.ContentType, PhotoSize.Thumb, CancellationToken.None);
            using var copy = new MemoryStream();
            await small!.CopyToAsync(copy);
            return copy.ToArray();
        })));

        Assert.All(answers, bytes => Assert.Equal(answers[0], bytes));
        Assert.Single(StoredRenditions());
    }

    private string[] StoredRenditions()
    {
        var root = _factory.Services.GetRequiredService<LocalFileStorageOptions>().RootPath;
        return Directory.GetDirectories(root).SelectMany(Directory.GetFiles).ToArray();
    }

    private async Task<(Guid Trip, Guid Id, byte[] Original)> PhotoAsync(
        int width, int height, SKEncodedImageFormat format = SKEncodedImageFormat.Jpeg, string type = "image/jpeg", SKColor? background = null)
    {
        var trip = await TripAsync();
        var id = await UploadAsync(trip, Picture(width, height, format, background ?? SKColors.SteelBlue), type);
        return (trip, id, await _owner.GetByteArrayAsync($"/api/attachments/{id}"));
    }

    private static byte[] Picture(int width, int height, SKEncodedImageFormat format, SKColor background)
    {
        using var bitmap = new SKBitmap(width, height);
        using (var canvas = new SKCanvas(bitmap))
        {
            canvas.Clear(background);
            using var paint = new SKPaint { Color = SKColors.Orange };
            for (var i = 0; i < 40; i++) canvas.DrawCircle(width / 2f + i * 7, height / 2f + i * 5, 60, paint);
        }
        using var data = bitmap.Encode(format, 95);
        return data.ToArray();
    }

    private async Task<Guid> TripAsync()
    {
        await RegisterAsync(_owner, "photos@wegmarkerl.test");
        var created = await _owner.PostAsJsonAsync("/api/trips", new CreateTripRequest("Photos", "", new DateOnly(2026, 7, 1), new DateOnly(2026, 7, 2), false));
        return (await created.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetGuid();
    }

    private static async Task RegisterAsync(HttpClient client, string email)
    {
        var response = await client.PostAsJsonAsync("/api/auth/register", new RegisterRequest(email, "Tester", "Password123!", SetupToken: TestSetup.Token));
        response.EnsureSuccessStatusCode();
        var me = await response.Content.ReadFromJsonAsync<JsonElement>();
        client.DefaultRequestHeaders.Add("X-CSRF-Token", me.GetProperty("csrfToken").GetString());
    }

    private async Task<Guid> UploadAsync(Guid trip, byte[] bytes, string type)
    {
        using var form = new MultipartFormDataContent
        {
            { new StringContent("Trip"), "ownerType" }, { new StringContent(trip.ToString()), "ownerId" },
            { new StringContent(type == "application/pdf" ? "TicketPdf" : "Image"), "kind" }, { new StringContent("Photo"), "label" }
        };
        var file = new ByteArrayContent(bytes);
        file.Headers.ContentType = new MediaTypeHeaderValue(type);
        form.Add(file, "file", "photo");
        var response = await _owner.PostAsync($"/api/trips/{trip}/attachments", form);
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetGuid();
    }

    public void Dispose()
    {
        _owner.Dispose();
        _factory.Dispose();
    }
}
