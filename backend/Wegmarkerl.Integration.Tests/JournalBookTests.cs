using System.IO.Compression;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Wegmarkerl.Businesslogic.Rules;
using Wegmarkerl.DataAccess.Persistence;
using Wegmarkerl.Entities.DTOs;
using Wegmarkerl.Entities.Enums;
using Xunit;

namespace Wegmarkerl.Integration.Tests;

public sealed class JournalBookTests
{
    private const string BookUrl = "/api/atlas/journal/book";

    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web)
    {
        Converters = { new JsonStringEnumConverter() }
    };

    private static readonly byte[] MinimalPngBytes = Convert.FromBase64String(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=");

    private static readonly byte[] MinimalPdfBytes = Encoding.ASCII.GetBytes("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF");

    private static HttpClient CreateCookieClient(WebApplicationFactory<Program> app) =>
        app.CreateClient(new WebApplicationFactoryClientOptions { AllowAutoRedirect = false, HandleCookies = true });

    private static async Task<UserMeDto> RegisterAsync(HttpClient client, string email, string displayName, bool first = false)
    {
        var resp = await client.PostAsJsonAsync(
            "/api/auth/register",
            new RegisterRequest(email, displayName, "VeryStrongPass!1", SetupToken: first ? TestSetup.Token : null));
        Assert.Equal(HttpStatusCode.Created, resp.StatusCode);
        var me = (await resp.Content.ReadFromJsonAsync<UserMeDto>(JsonOptions))!;
        client.DefaultRequestHeaders.Remove("X-CSRF-Token");
        client.DefaultRequestHeaders.Add("X-CSRF-Token", me.CsrfToken);
        return me;
    }

    private static async Task<TripDetailDto> CreateTripAsync(HttpClient client, string title)
    {
        var resp = await client.PostAsJsonAsync(
            "/api/trips",
            new CreateTripRequest(title, null, new DateOnly(2026, 5, 10), new DateOnly(2026, 5, 12), false));
        Assert.Equal(HttpStatusCode.Created, resp.StatusCode);
        return (await resp.Content.ReadFromJsonAsync<TripDetailDto>(JsonOptions))!;
    }

    private static async Task<AttachmentDto> UploadAsync(
        HttpClient client, Guid tripId, AttachmentKind kind, string fileName, string contentType, byte[] content)
    {
        using var form = new MultipartFormDataContent();
        form.Add(new StringContent(AttachmentOwnerType.Trip.ToString()), "ownerType");
        form.Add(new StringContent(tripId.ToString()), "ownerId");
        form.Add(new StringContent(kind.ToString()), "kind");
        form.Add(new StringContent(fileName), "label");
        var fileContent = new ByteArrayContent(content);
        fileContent.Headers.ContentType = new MediaTypeHeaderValue(contentType);
        form.Add(fileContent, "file", fileName);

        var resp = await client.PostAsync($"/api/trips/{tripId}/attachments", form);
        Assert.Equal(HttpStatusCode.Created, resp.StatusCode);
        return (await resp.Content.ReadFromJsonAsync<AttachmentDto>(JsonOptions))!;
    }

    private static Task<AttachmentDto> UploadImageAsync(HttpClient client, Guid tripId) =>
        UploadAsync(client, tripId, AttachmentKind.Image, "photo.png", "image/png", MinimalPngBytes);

    private static JournalBookDocument DocWith(Action<JournalBookDocument> edit)
    {
        var doc = JournalBookDocument.CreateDefault();
        edit(doc);
        return doc;
    }

    private static JournalElementDoc PhotoElement(Guid id) => new()
    {
        Id = "p1", Type = "photo", X = 10, Y = 10, W = 30, H = 30, ZIndex = 1, AttachmentId = id.ToString(), Frame = "polaroid"
    };

    private static Task<HttpResponseMessage> PutBookAsync(HttpClient client, int expectedRevision, JournalBookDocument doc) =>
        client.PutAsJsonAsync(BookUrl, new SaveJournalBookRequest(expectedRevision, JournalBookDocumentJson.Serialize(doc)));

    private static async Task<JournalBookDto> ReadBookAsync(HttpResponseMessage resp) =>
        (await resp.Content.ReadFromJsonAsync<JournalBookDto>(JsonOptions))!;

    private static JournalBookDocument ParseDoc(JournalBookDto dto) =>
        JsonSerializer.Deserialize<JournalBookDocument>(dto.DocumentJson, JournalDocumentJson.SerializerOptions)!;

    private static string ReadZipEntryText(byte[] zipBytes, string entryName)
    {
        using var ms = new MemoryStream(zipBytes);
        using var archive = new ZipArchive(ms, ZipArchiveMode.Read);
        var entry = archive.GetEntry(entryName);
        Assert.NotNull(entry);
        using var reader = new StreamReader(entry!.Open(), Encoding.UTF8);
        return reader.ReadToEnd();
    }

    [Fact]
    public async Task GetBook_NoRow_ReturnsDefaultRevision0_AndInsertsNothing()
    {
        using var app = new WegmarkerlWebApplicationFactory();
        var client = CreateCookieClient(app);
        await RegisterAsync(client, "a@book.test", "Ada", first: true);

        var resp = await client.GetAsync(BookUrl);

        Assert.Equal(HttpStatusCode.OK, resp.StatusCode);
        var book = await ReadBookAsync(resp);
        Assert.Equal(0, book.Revision);
        Assert.Null(book.UpdatedAt);
        var doc = ParseDoc(book);
        Assert.Equal(3, doc.Version);
        Assert.Contains(doc.Cover.Linen, JournalCatalog.Linens);
        Assert.True(JournalBookDocumentValidator.Validate(book.DocumentJson, new HashSet<Guid>()).IsValid);

        using var scope = app.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<WegmarkerlDbContext>();
        Assert.Equal(0, await db.JournalBooks.CountAsync());
    }

    [Fact]
    public async Task GetBook_RequiresLogin()
    {
        using var app = new WegmarkerlWebApplicationFactory();
        var resp = await CreateCookieClient(app).GetAsync(BookUrl);
        Assert.Equal(HttpStatusCode.Unauthorized, resp.StatusCode);
    }

    [Fact]
    public async Task PutBook_InsertsThenUpdates_BumpsRevision()
    {
        using var app = new WegmarkerlWebApplicationFactory();
        var client = CreateCookieClient(app);
        await RegisterAsync(client, "a@book.test", "Ada", first: true);

        var insert = await PutBookAsync(client, 0, DocWith(d =>
        {
            d.Cover.Title = "Unser Buch";
            d.Cover.Linen = "navy";
            d.Cover.Foil = "silver";
            d.Cover.Emblem = "wave";
            d.Cover.Front = "label";
        }));
        Assert.Equal(HttpStatusCode.OK, insert.StatusCode);
        var first = await ReadBookAsync(insert);
        Assert.Equal(1, first.Revision);
        Assert.NotNull(first.UpdatedAt);

        var update = await PutBookAsync(client, 1, DocWith(d =>
        {
            d.Cover.Title = "Zweite Fassung";
            d.Bookplate.NameOverride = "Ada L.";
        }));
        Assert.Equal(HttpStatusCode.OK, update.StatusCode);
        var second = await ReadBookAsync(update);
        Assert.Equal(2, second.Revision);

        var read = await ReadBookAsync(await client.GetAsync(BookUrl));
        Assert.Equal(2, read.Revision);
        var doc = ParseDoc(read);
        Assert.Equal("Zweite Fassung", doc.Cover.Title);
        Assert.Equal("Ada L.", doc.Bookplate.NameOverride);
    }

    [Fact]
    public async Task PutBook_StaleRevision_Returns409WithLatest()
    {
        using var app = new WegmarkerlWebApplicationFactory();
        var client = CreateCookieClient(app);
        await RegisterAsync(client, "a@book.test", "Ada", first: true);

        await PutBookAsync(client, 0, DocWith(d => d.Cover.Title = "one"));
        await PutBookAsync(client, 1, DocWith(d => d.Cover.Title = "two"));

        var stale = await PutBookAsync(client, 1, DocWith(d => d.Cover.Title = "stale"));

        Assert.Equal(HttpStatusCode.Conflict, stale.StatusCode);
        var conflict = (await stale.Content.ReadFromJsonAsync<JournalBookConflictResponseDto>(JsonOptions))!;
        Assert.Equal(2, conflict.Latest.Revision);
        Assert.Equal("two", ParseDoc(conflict.Latest).Cover.Title);
        Assert.Equal("two", ParseDoc(await ReadBookAsync(await client.GetAsync(BookUrl))).Cover.Title);
    }

    [Fact]
    public async Task PutBook_InsertWithExpectedRevision0_WhenRowAlreadyExists_Returns409WithLatest()
    {
        using var app = new WegmarkerlWebApplicationFactory();
        var client = CreateCookieClient(app);
        await RegisterAsync(client, "a@book.test", "Ada", first: true);
        await PutBookAsync(client, 0, DocWith(d => d.Cover.Title = "other tab"));

        var resp = await PutBookAsync(client, 0, DocWith(d => d.Cover.Title = "this tab"));

        Assert.Equal(HttpStatusCode.Conflict, resp.StatusCode);
        var conflict = (await resp.Content.ReadFromJsonAsync<JournalBookConflictResponseDto>(JsonOptions))!;
        Assert.Equal(1, conflict.Latest.Revision);
        Assert.Equal("other tab", ParseDoc(conflict.Latest).Cover.Title);
    }

    [Fact]
    public async Task PutBook_NonZeroRevisionWithoutRow_Returns409WithDefault()
    {
        using var app = new WegmarkerlWebApplicationFactory();
        var client = CreateCookieClient(app);
        await RegisterAsync(client, "a@book.test", "Ada", first: true);

        var resp = await PutBookAsync(client, 3, DocWith(d => d.Cover.Title = "ghost"));

        Assert.Equal(HttpStatusCode.Conflict, resp.StatusCode);
        var conflict = (await resp.Content.ReadFromJsonAsync<JournalBookConflictResponseDto>(JsonOptions))!;
        Assert.Equal(0, conflict.Latest.Revision);
    }

    [Fact]
    public async Task PutBook_InvalidDocuments_Return400_AndStoreNothing()
    {
        using var app = new WegmarkerlWebApplicationFactory();
        var client = CreateCookieClient(app);
        await RegisterAsync(client, "a@book.test", "Ada", first: true);

        Assert.Equal(HttpStatusCode.BadRequest,
            (await PutBookAsync(client, 0, DocWith(d => d.Cover.Linen = "neon-pink"))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest,
            (await PutBookAsync(client, 0, DocWith(d => d.Cover.Title = new string('x', 81)))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest,
            (await client.PutAsJsonAsync(BookUrl, new SaveJournalBookRequest(0, "{broken"))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest,
            (await client.PutAsJsonAsync(BookUrl, new SaveJournalBookRequest(-1, JournalBookDocumentJson.Serialize(JournalBookDocument.CreateDefault())))).StatusCode);

        using var scope = app.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<WegmarkerlDbContext>();
        Assert.Equal(0, await db.JournalBooks.CountAsync());
    }

    [Fact]
    public void PutBook_RequestLimitIs80Kb_AboveTheDocumentLimit()
    {
        var action = typeof(Wegmarkerl.API.Controllers.AtlasController).GetMethod("SaveJournalBook");

        var limit = action!.GetCustomAttributes(typeof(Microsoft.AspNetCore.Mvc.RequestSizeLimitAttribute), false)
            .Cast<Microsoft.AspNetCore.Http.Metadata.IRequestSizeLimitMetadata>()
            .Single()
            .MaxRequestBodySize;

        Assert.Equal(80 * 1024, limit);
        Assert.True(limit > JournalBookDocumentValidator.MaxDocumentUtf8Bytes);
    }

    [Fact]
    public async Task PutBook_OverwriteAfterTheCoverPhotoWasDeleted_DropsThePhoto_InsteadOfFailing()
    {
        using var app = new WegmarkerlWebApplicationFactory();
        var client = CreateCookieClient(app);
        await RegisterAsync(client, "a@book.test", "Ada", first: true);
        var trip = await CreateTripAsync(client, "Algarve");
        var photo = await UploadImageAsync(client, trip.Id);
        var local = DocWith(d =>
        {
            d.Cover.PhotoAttachmentId = photo.Id;
            d.Contents.Decor.Add(PhotoElement(photo.Id));
        });
        Assert.Equal(HttpStatusCode.OK, (await PutBookAsync(client, 0, local)).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await client.DeleteAsync($"/api/trips/{trip.Id}/attachments/{photo.Id}")).StatusCode);

        Assert.Equal(HttpStatusCode.Conflict, (await PutBookAsync(client, 1, local)).StatusCode);
        var latest = await ReadBookAsync(await client.GetAsync(BookUrl));
        var overwrite = await PutBookAsync(client, latest.Revision, local);

        Assert.Equal(HttpStatusCode.OK, overwrite.StatusCode);
        var saved = ParseDoc(await ReadBookAsync(overwrite));
        Assert.Null(saved.Cover.PhotoAttachmentId);
        Assert.Empty(saved.Contents.Decor);
    }

    [Fact]
    public async Task PutBook_PhotoFromTripUserCannotRead_Returns400()
    {
        using var app = new WegmarkerlWebApplicationFactory();
        var owner = CreateCookieClient(app);
        var other = CreateCookieClient(app);
        await RegisterAsync(owner, "a@book.test", "Ada", first: true);
        await RegisterAsync(other, "b@book.test", "Bo");
        var ownTrip = await CreateTripAsync(owner, "Algarve");
        var foreignTrip = await CreateTripAsync(other, "Secret");
        var ownPhoto = await UploadImageAsync(owner, ownTrip.Id);
        var foreignPhoto = await UploadImageAsync(other, foreignTrip.Id);
        var foreignPdf = await UploadAsync(other, foreignTrip.Id, AttachmentKind.TicketPdf, "t.pdf", "application/pdf", MinimalPdfBytes);
        var ownPdf = await UploadAsync(owner, ownTrip.Id, AttachmentKind.TicketPdf, "t.pdf", "application/pdf", MinimalPdfBytes);

        Assert.Equal(HttpStatusCode.BadRequest,
            (await PutBookAsync(owner, 0, DocWith(d => d.Cover.PhotoAttachmentId = foreignPhoto.Id))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest,
            (await PutBookAsync(owner, 0, DocWith(d => d.Contents.Decor.Add(PhotoElement(foreignPhoto.Id))))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest,
            (await PutBookAsync(owner, 0, DocWith(d => d.Cover.PhotoAttachmentId = ownPdf.Id))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest,
            (await PutBookAsync(owner, 0, DocWith(d => d.Cover.PhotoAttachmentId = foreignPdf.Id))).StatusCode);

        var ok = await PutBookAsync(owner, 0, DocWith(d =>
        {
            d.Cover.PhotoAttachmentId = ownPhoto.Id;
            d.Contents.Decor.Add(PhotoElement(ownPhoto.Id));
        }));
        Assert.Equal(HttpStatusCode.OK, ok.StatusCode);
    }

    [Fact]
    public async Task PutBook_PhotoFromTripWhereUserIsViewer_IsAccepted()
    {
        using var app = new WegmarkerlWebApplicationFactory();
        var owner = CreateCookieClient(app);
        var viewer = CreateCookieClient(app);
        await RegisterAsync(owner, "a@book.test", "Ada", first: true);
        await RegisterAsync(viewer, "b@book.test", "Bo");
        var trip = await CreateTripAsync(owner, "Shared");
        var photo = await UploadImageAsync(owner, trip.Id);
        await TestMembers.AddViaInvitationAsync(owner, viewer, trip.Id, "b@book.test", TripRole.Viewer);

        var resp = await PutBookAsync(viewer, 0, DocWith(d => d.Cover.PhotoAttachmentId = photo.Id));

        Assert.Equal(HttpStatusCode.OK, resp.StatusCode);
    }

    [Fact]
    public async Task GetBook_DropsCoverPhotoUserCanNoLongerRead_WithoutWriting()
    {
        using var app = new WegmarkerlWebApplicationFactory();
        var owner = CreateCookieClient(app);
        var member = CreateCookieClient(app);
        await RegisterAsync(owner, "a@book.test", "Ada", first: true);
        var memberMe = await RegisterAsync(member, "b@book.test", "Bo");
        var trip = await CreateTripAsync(owner, "Shared");
        var photo = await UploadImageAsync(owner, trip.Id);
        await TestMembers.AddViaInvitationAsync(owner, member, trip.Id, "b@book.test", TripRole.Viewer);
        await PutBookAsync(member, 0, DocWith(d =>
        {
            d.Cover.Title = "Mine";
            d.Cover.PhotoAttachmentId = photo.Id;
        }));
        Assert.Equal(photo.Id, ParseDoc(await ReadBookAsync(await member.GetAsync(BookUrl))).Cover.PhotoAttachmentId);

        var removed = await owner.DeleteAsync($"/api/trips/{trip.Id}/members/{memberMe.Id}");
        Assert.True(removed.IsSuccessStatusCode);

        var read = await ReadBookAsync(await member.GetAsync(BookUrl));
        var doc = ParseDoc(read);
        Assert.Null(doc.Cover.PhotoAttachmentId);
        Assert.Equal("Mine", doc.Cover.Title);
        Assert.Equal(1, read.Revision);

        using var scope = app.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<WegmarkerlDbContext>();
        var row = await db.JournalBooks.AsNoTracking().SingleAsync();
        Assert.Equal(1, row.Revision);
        Assert.Contains(photo.Id.ToString(), row.DocumentJson);
    }

    [Fact]
    public async Task PublicJournalShare_NeverCarriesContentsDecorHeadingBookplateOrRowTitles()
    {
        using var app = new WegmarkerlWebApplicationFactory();
        var owner = CreateCookieClient(app);
        var anon = CreateCookieClient(app);
        await RegisterAsync(owner, "a@book.test", "Ada", first: true);
        var shared = await CreateTripAsync(owner, "Shared trip");
        var other = await CreateTripAsync(owner, "Other trip");
        var decorPhoto = await UploadImageAsync(owner, other.Id);
        var put = await PutBookAsync(owner, 0, DocWith(d =>
        {
            d.Cover.Title = "Cover title shown";
            d.Bookplate.NameOverride = "SECRET_PLATE_WORDING";
            d.Contents.Heading = "SECRET_HEADING";
            d.Contents.Dedication = "SECRET_DEDICATION";
            d.Contents.Chapters[shared.Id.ToString()] = new JournalBookChapterEntryDoc { Title = "SECRET_ROW_TITLE", Hidden = true };
            d.Contents.Decor.Add(PhotoElement(decorPhoto.Id));
        }));
        Assert.Equal(HttpStatusCode.OK, put.StatusCode);

        var shareResp = await owner.PostAsJsonAsync($"/api/trips/{shared.Id}/journal/shares", new CreateJournalShareRequest("Link"));
        Assert.Equal(HttpStatusCode.Created, shareResp.StatusCode);
        var share = (await shareResp.Content.ReadFromJsonAsync<ShareLinkDto>(JsonOptions))!;

        var raw = await (await anon.GetAsync($"/api/shares/{share.Token}")).Content.ReadAsStringAsync();

        Assert.Contains("Cover title shown", raw, StringComparison.Ordinal);
        foreach (var secret in new[] { "SECRET_PLATE_WORDING", "SECRET_HEADING", "SECRET_DEDICATION", "SECRET_ROW_TITLE", decorPhoto.Id.ToString() })
        {
            Assert.DoesNotContain(secret, raw, StringComparison.OrdinalIgnoreCase);
        }
        Assert.False((await anon.GetAsync($"/api/shares/{share.Token}/attachments/{decorPhoto.Id}")).IsSuccessStatusCode);
    }

    [Fact]
    public async Task GetBook_IsPerUser()
    {
        using var app = new WegmarkerlWebApplicationFactory();
        var ada = CreateCookieClient(app);
        var bo = CreateCookieClient(app);
        await RegisterAsync(ada, "a@book.test", "Ada", first: true);
        await RegisterAsync(bo, "b@book.test", "Bo");

        await PutBookAsync(ada, 0, DocWith(d => d.Cover.Title = "Ada's book"));

        var boBook = await ReadBookAsync(await bo.GetAsync(BookUrl));
        Assert.Equal(0, boBook.Revision);
        Assert.Null(ParseDoc(boBook).Cover.Title);

        var boSave = await PutBookAsync(bo, 0, DocWith(d => d.Cover.Title = "Bo's book"));
        Assert.Equal(HttpStatusCode.OK, boSave.StatusCode);

        Assert.Equal("Ada's book", ParseDoc(await ReadBookAsync(await ada.GetAsync(BookUrl))).Cover.Title);
        Assert.Equal("Bo's book", ParseDoc(await ReadBookAsync(await bo.GetAsync(BookUrl))).Cover.Title);
    }

    [Fact]
    public async Task OldCoverEndpoint_IsGone()
    {
        using var app = new WegmarkerlWebApplicationFactory();
        var client = CreateCookieClient(app);
        await RegisterAsync(client, "a@book.test", "Ada", first: true);

        var resp = await client.PutAsJsonAsync("/api/atlas/journal/cover", new { coverColor = "navy" });

        Assert.True(resp.StatusCode is HttpStatusCode.NotFound or HttpStatusCode.MethodNotAllowed);
    }

    [Fact]
    public async Task Backup_FullExport_IncludesEveryUsersBook()
    {
        using var app = new WegmarkerlWebApplicationFactory();
        var admin = CreateCookieClient(app);
        var other = CreateCookieClient(app);
        var adminMe = await RegisterAsync(admin, "a@book.test", "Ada", first: true);
        var otherMe = await RegisterAsync(other, "b@book.test", "Bo");
        await PutBookAsync(admin, 0, DocWith(d => d.Cover.Title = "ADMIN_BOOK_TITLE"));
        await PutBookAsync(other, 0, DocWith(d => d.Cover.Title = "OTHER_BOOK_TITLE"));

        var zip = await (await admin.GetAsync("/api/admin/backup")).Content.ReadAsByteArrayAsync();
        using var manifest = JsonDocument.Parse(ReadZipEntryText(zip, "backup.json"));

        var books = manifest.RootElement.GetProperty("journalBooks").EnumerateArray().ToList();
        Assert.Equal(2, books.Count);
        var byUser = books.ToDictionary(b => b.GetProperty("userId").GetGuid());
        Assert.Contains("ADMIN_BOOK_TITLE", byUser[adminMe.Id].GetProperty("documentJson").GetString());
        Assert.Contains("OTHER_BOOK_TITLE", byUser[otherMe.Id].GetProperty("documentJson").GetString());
        Assert.Equal(1, byUser[adminMe.Id].GetProperty("revision").GetInt32());
    }

    [Fact]
    public async Task Backup_TripZip_ExcludesBook()
    {
        using var app = new WegmarkerlWebApplicationFactory();
        var client = CreateCookieClient(app);
        await RegisterAsync(client, "a@book.test", "Ada", first: true);
        var trip = await CreateTripAsync(client, "Lisbon");
        await PutBookAsync(client, 0, DocWith(d => d.Cover.Title = "PRIVATE_BOOK_TITLE"));

        var zip = await (await client.GetAsync($"/api/trips/{trip.Id}/export")).Content.ReadAsByteArrayAsync();

        using var ms = new MemoryStream(zip);
        using var archive = new ZipArchive(ms, ZipArchiveMode.Read);
        foreach (var entry in archive.Entries.Where(e => e.FullName.EndsWith(".json", StringComparison.Ordinal)))
        {
            using var reader = new StreamReader(entry.Open(), Encoding.UTF8);
            var text = await reader.ReadToEndAsync();
            Assert.DoesNotContain("PRIVATE_BOOK_TITLE", text);
            Assert.DoesNotContain("journalBook", text, StringComparison.OrdinalIgnoreCase);
        }
    }

    [Fact]
    public async Task PutBook_V1Document_IsAccepted_AndGetReturnsV3WithDefaults()
    {
        using var app = new WegmarkerlWebApplicationFactory();
        var client = CreateCookieClient(app);
        await RegisterAsync(client, "a@book.test", "Ada", first: true);
        const string v1 = """{"version":1,"cover":{"title":"Old","linen":"navy","foil":"brass","emblem":"wave","front":"label"},"bookplate":{},"contents":{"chapters":{},"decor":[]}}""";

        var put = await client.PutAsJsonAsync(BookUrl, new SaveJournalBookRequest(0, v1));
        Assert.Equal(HttpStatusCode.OK, put.StatusCode);

        var doc = ParseDoc(await ReadBookAsync(await client.GetAsync(BookUrl)));
        Assert.Equal(3, doc.Version);
        Assert.Equal("Old", doc.Cover.Title);
        Assert.Equal("navy", doc.Cover.Linen);
        Assert.Equal(JournalCatalog.DefaultLabelShape, doc.Cover.LabelShape);
        Assert.Equal(JournalCatalog.DefaultContentsDesign, doc.Contents.Design);
        Assert.Empty(doc.Markers);
    }

    [Fact]
    public async Task PutBook_Version2Document_Returns400()
    {
        using var app = new WegmarkerlWebApplicationFactory();
        var client = CreateCookieClient(app);
        await RegisterAsync(client, "a@book.test", "Ada", first: true);
        var v2 = JournalBookDocumentJson.Serialize(JournalBookDocument.CreateDefault()).Replace("\"version\":3", "\"version\":2");

        var put = await client.PutAsJsonAsync(BookUrl, new SaveJournalBookRequest(0, v2));

        Assert.Equal(HttpStatusCode.BadRequest, put.StatusCode);
    }

    [Fact]
    public async Task DeletingAPhoto_RemovesItFromCoverContentsAndBookplate_BumpsRevision_AndTheNextSaveSucceeds()
    {
        using var app = new WegmarkerlWebApplicationFactory();
        var owner = CreateCookieClient(app);
        await RegisterAsync(owner, "a@book.test", "Ada", first: true);
        var trip = await CreateTripAsync(owner, "Lisbon");
        var photo = await UploadImageAsync(owner, trip.Id);
        var keep = await UploadImageAsync(owner, trip.Id);
        var put = await PutBookAsync(owner, 0, DocWith(d =>
        {
            d.Cover.Title = "Mine";
            d.Cover.PhotoAttachmentId = photo.Id;
            d.Contents.Decor.Add(PhotoElement(photo.Id));
            d.Bookplate.Decor.Add(PhotoElement(photo.Id));
            d.Bookplate.Decor.Add(new JournalElementDoc
            {
                Id = "p2", Type = "photo", X = 50, Y = 10, W = 30, H = 30, ZIndex = 2, AttachmentId = keep.Id.ToString(), Frame = "polaroid"
            });
        }));
        Assert.Equal(HttpStatusCode.OK, put.StatusCode);

        var delete = await owner.DeleteAsync($"/api/trips/{trip.Id}/attachments/{photo.Id}");
        Assert.True(delete.IsSuccessStatusCode);

        var read = await ReadBookAsync(await owner.GetAsync(BookUrl));
        var doc = ParseDoc(read);
        Assert.Equal(2, read.Revision);
        Assert.Equal("Mine", doc.Cover.Title);
        Assert.Null(doc.Cover.PhotoAttachmentId);
        Assert.Empty(doc.Contents.Decor);
        Assert.Equal(["p2"], doc.Bookplate.Decor.Select(e => e.Id));
        Assert.DoesNotContain(photo.Id.ToString(), read.DocumentJson, StringComparison.OrdinalIgnoreCase);

        var stale = await PutBookAsync(owner, 1, doc);
        Assert.Equal(HttpStatusCode.Conflict, stale.StatusCode);
        var next = await PutBookAsync(owner, read.Revision, doc);
        Assert.Equal(HttpStatusCode.OK, next.StatusCode);
    }

    [Fact]
    public async Task DeletingAPhoto_AlsoCleansAnotherUsersBookThatUsesIt()
    {
        using var app = new WegmarkerlWebApplicationFactory();
        var owner = CreateCookieClient(app);
        var member = CreateCookieClient(app);
        await RegisterAsync(owner, "a@book.test", "Ada", first: true);
        await RegisterAsync(member, "b@book.test", "Bo");
        var trip = await CreateTripAsync(owner, "Shared");
        var photo = await UploadImageAsync(owner, trip.Id);
        await TestMembers.AddViaInvitationAsync(owner, member, trip.Id, "b@book.test", TripRole.Viewer);
        await PutBookAsync(member, 0, DocWith(d => d.Bookplate.Decor.Add(PhotoElement(photo.Id))));

        Assert.True((await owner.DeleteAsync($"/api/trips/{trip.Id}/attachments/{photo.Id}")).IsSuccessStatusCode);

        var read = await ReadBookAsync(await member.GetAsync(BookUrl));
        Assert.Equal(2, read.Revision);
        Assert.Empty(ParseDoc(read).Bookplate.Decor);
    }

    [Fact]
    public async Task GetBook_DropsUnreadableContentsAndBookplateDecorPhotos_WithoutWriting()
    {
        using var app = new WegmarkerlWebApplicationFactory();
        var owner = CreateCookieClient(app);
        var member = CreateCookieClient(app);
        await RegisterAsync(owner, "a@book.test", "Ada", first: true);
        var memberMe = await RegisterAsync(member, "b@book.test", "Bo");
        var trip = await CreateTripAsync(owner, "Shared");
        var photo = await UploadImageAsync(owner, trip.Id);
        await TestMembers.AddViaInvitationAsync(owner, member, trip.Id, "b@book.test", TripRole.Viewer);
        await PutBookAsync(member, 0, DocWith(d =>
        {
            d.Contents.Decor.Add(PhotoElement(photo.Id));
            d.Bookplate.Decor.Add(PhotoElement(photo.Id));
        }));
        Assert.True((await owner.DeleteAsync($"/api/trips/{trip.Id}/members/{memberMe.Id}")).IsSuccessStatusCode);

        var read = await ReadBookAsync(await member.GetAsync(BookUrl));

        var doc = ParseDoc(read);
        Assert.Empty(doc.Contents.Decor);
        Assert.Empty(doc.Bookplate.Decor);
        Assert.Equal(HttpStatusCode.OK, (await PutBookAsync(member, read.Revision, doc)).StatusCode);
    }

    [Fact]
    public async Task PublicJournalShare_CarriesOnlyTheMarkersOfTheSharedTripThatItMayShow()
    {
        using var app = new WegmarkerlWebApplicationFactory();
        var owner = CreateCookieClient(app);
        var anon = CreateCookieClient(app);
        await RegisterAsync(owner, "a@book.test", "Ada", first: true);
        var shared = await CreateTripAsync(owner, "Shared trip");
        var other = await CreateTripAsync(owner, "Other trip");
        var put = await PutBookAsync(owner, 0, DocWith(d => d.Markers.AddRange(
        [
            new JournalMarkerDoc
            {
                Id = "tab-ok", Kind = "tab", Anchor = new JournalMarkerAnchorDoc { ChapterTripId = shared.Id.ToString() },
                Edge = "right", Offset = 20, Colour = "brass", Text = "TAB_SHOWN"
            },
            new JournalMarkerDoc
            {
                Id = "sticky-hidden", Kind = "sticky", Anchor = new JournalMarkerAnchorDoc { ChapterTripId = shared.Id.ToString(), PageId = "no-such-page" },
                X = 10, Y = 10, W = 20, Rotation = 0, Tint = "sage", Text = "SECRET_STICKY_UNSHARED_PAGE"
            },
            new JournalMarkerDoc
            {
                Id = "sticky-other", Kind = "sticky", Anchor = new JournalMarkerAnchorDoc { ChapterTripId = other.Id.ToString(), PageId = "opener" },
                X = 10, Y = 10, W = 20, Rotation = 0, Tint = "sage", Text = "SECRET_STICKY_OTHER_TRIP"
            },
            new JournalMarkerDoc
            {
                Id = "ribbon-front", Kind = "ribbon", Anchor = new JournalMarkerAnchorDoc { FrontMatter = "contents" },
                Edge = "top", Offset = 5, Colour = "navy"
            }
        ])));
        Assert.Equal(HttpStatusCode.OK, put.StatusCode);
        var shareResp = await owner.PostAsJsonAsync($"/api/trips/{shared.Id}/journal/shares", new CreateJournalShareRequest("Link"));
        var share = (await shareResp.Content.ReadFromJsonAsync<ShareLinkDto>(JsonOptions))!;

        var raw = await (await anon.GetAsync($"/api/shares/{share.Token}")).Content.ReadAsStringAsync();

        using var json = JsonDocument.Parse(raw);
        var markers = json.RootElement.GetProperty("journal").GetProperty("markers").EnumerateArray().ToList();
        Assert.Equal(["tab-ok"], markers.Select(m => m.GetProperty("id").GetString()));
        Assert.Equal("TAB_SHOWN", markers[0].GetProperty("text").GetString());
        Assert.DoesNotContain("SECRET_STICKY", raw, StringComparison.Ordinal);
        Assert.DoesNotContain("ribbon-front", raw, StringComparison.Ordinal);
    }

    [Fact]
    public async Task PublicJournalShare_OfASecondOwner_ShowsTheirOwnBook_NeverTheFirstOwners()
    {
        using var app = new WegmarkerlWebApplicationFactory();
        var ada = CreateCookieClient(app);
        var bob = CreateCookieClient(app);
        var anon = CreateCookieClient(app);
        await RegisterAsync(ada, "a@book.test", "Ada", first: true);
        var bobMe = await RegisterAsync(bob, "b@book.test", "Bob");
        var trip = await CreateTripAsync(ada, "Two Owners");
        await TestMembers.AddViaInvitationAsync(ada, bob, trip.Id, bobMe.Email, TripRole.Editor);
        Assert.Equal(HttpStatusCode.OK, (await ada.PatchAsJsonAsync(
            $"/api/trips/{trip.Id}/members/{bobMe.Id}", new UpdateMemberRequest(TripRole.Owner))).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await ada.PatchAsJsonAsync(
            $"/api/trips/{trip.Id}/journal/settings", new { sharedJournalEnabled = true })).StatusCode);

        JournalMarkerDoc Tab(string id, string text) => new()
        {
            Id = id, Kind = "tab", Anchor = new JournalMarkerAnchorDoc { ChapterTripId = trip.Id.ToString() },
            Edge = "right", Offset = 20, Colour = "brass", Text = text
        };
        Assert.Equal(HttpStatusCode.OK, (await PutBookAsync(ada, 0, DocWith(d => d.Markers.Add(Tab("ada-tab", "ADA_PRIVATE"))))).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await PutBookAsync(bob, 0, DocWith(d => d.Markers.Add(Tab("bob-tab", "BOB_SHARED"))))).StatusCode);

        var shareResp = await bob.PostAsJsonAsync($"/api/trips/{trip.Id}/journal/shares", new CreateJournalShareRequest("Bob's link"));
        var share = (await shareResp.Content.ReadFromJsonAsync<ShareLinkDto>(JsonOptions))!;
        var raw = await (await anon.GetAsync($"/api/shares/{share.Token}")).Content.ReadAsStringAsync();

        Assert.Contains("BOB_SHARED", raw, StringComparison.Ordinal);
        Assert.DoesNotContain("ADA_PRIVATE", raw, StringComparison.Ordinal);
    }

    [Fact]
    public async Task Backup_FullExport_ExportsAV3BookWithMarkersUnchanged()
    {
        using var app = new WegmarkerlWebApplicationFactory();
        var admin = CreateCookieClient(app);
        var me = await RegisterAsync(admin, "a@book.test", "Ada", first: true);
        var doc = DocWith(d =>
        {
            d.Bookplate.Note = "If found, please return to Graz";
            d.Markers.Add(new JournalMarkerDoc
            {
                Id = "r1", Kind = "ribbon", Anchor = new JournalMarkerAnchorDoc { FrontMatter = "cover" },
                Edge = "top", Offset = 12, Colour = "forest"
            });
        });
        await PutBookAsync(admin, 0, doc);

        var zip = await (await admin.GetAsync("/api/admin/backup")).Content.ReadAsByteArrayAsync();
        using var manifest = JsonDocument.Parse(ReadZipEntryText(zip, "backup.json"));

        var book = manifest.RootElement.GetProperty("journalBooks").EnumerateArray().Single(b => b.GetProperty("userId").GetGuid() == me.Id);
        Assert.Equal(JournalBookDocumentJson.Serialize(doc), book.GetProperty("documentJson").GetString());
    }
}
