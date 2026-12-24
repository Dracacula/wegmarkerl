using System.IO.Compression;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Wegmarkerl.Businesslogic.Storage;
using Wegmarkerl.DataAccess.Persistence;
using Xunit;
using static Wegmarkerl.Integration.Tests.TestApi;

namespace Wegmarkerl.Integration.Tests;

public sealed class TripImportFailureTests(TripImportFailureTests.ImporterHost host)
    : IClassFixture<TripImportFailureTests.ImporterHost>
{
    private static readonly Guid DayId = Guid.Parse("20000000-0000-0000-0000-000000000001");
    private static readonly Guid StopA = Guid.Parse("20000000-0000-0000-0000-000000000002");
    private static readonly Guid StopB = Guid.Parse("20000000-0000-0000-0000-000000000003");

    public static TheoryData<string, string> BadManifests => new()
    {
        { "not json", "malformed trip.json" },
        { "{}", "unreadable trip.json" },
        { Manifest(title: " "), "Trip title is required." },
        { Manifest(title: new string('t', 201)), "Trip title must be at most 200 characters." },
        { Manifest(title: " ", startDate: "2026-02-02", endDate: "2026-02-01"), "Trip title is required." },
        { Manifest(startDate: "2026-02-02", endDate: "2026-02-01"), "end date cannot be earlier than start date." },
        { Manifest(categories: Many(101, _ => new { name = "c" })), "too many custom categories (maximum 100)." },
        { Manifest(days: Many(366, _ => new { title = "d" })), "too many days (maximum 365)." },
        { Manifest(attachments: Many(201, _ => new { })), "too many attachments (maximum 200)." },
        { Manifest(categories: [new { name = "" }], days: [Day(kind: 99)]), "Category name is required." },
        { Manifest(days: [Day(kind: 99)]), "invalid day kind." },
        { Manifest(days: [Day(stops: Many(5001, _ => Stop(Guid.NewGuid())))]), "too many stops (maximum 5000)." },
        { Manifest(days: [Day(stops: [Stop(StopA, latitude: 91, longitude: 999)])]), "stop latitude must be between -90 and 90." },
        { Manifest(days: [Day(stops: [Stop(StopA, latitude: 1, longitude: 181)])]), "stop longitude must be between -180 and 180." },
        { Manifest(days: [Day(stops: [Stop(StopA, website: "https://x.test/" + new string('a', 1000))])]), "Stop website URL must be at most 1000 characters." },
        { Manifest(days: [Day(stops: [Stop(StopA), Stop(StopB)], legs: [Leg(StopA, StopB, mode: 99)])]), "invalid travel mode." },
        { Manifest(days: [Day(stops: [Stop(StopA)], legs: [Leg(StopA, StopA)])]), "travel leg references stops outside its day." },
        { Manifest(days: [Day(stops: [Stop(StopA)], legs: [Leg(StopA, StopB)])]), "travel leg references stops outside its day." },
        { Manifest(attachments: [Attachment(ownerType: 99)]), "invalid attachment type or kind." },
        { Manifest(attachments: [Attachment(path: "../evil")]), "unsafe attachment archive path." },
        { Manifest(attachments: [Attachment(kind: "Link", url: "https://x.test/" + new string('a', 3000))]), "Attachment external URL must be at most" },
    };

    [Theory]
    [MemberData(nameof(BadManifests))]
    public async Task Import_RejectsABadManifestWithoutLeavingAnything(string manifest, string message)
        => await AssertRejectedAsync(Zip(("trip.json", Encoding.UTF8.GetBytes(manifest))), message);

    [Fact]
    public async Task Import_RejectsACorruptedArchive()
        => await AssertRejectedAsync(Encoding.UTF8.GetBytes(new string('x', 100)), "Invalid or corrupted trip ZIP archive.");

    [Theory]
    [InlineData(1)]
    [InlineData(4)]
    [InlineData(17)]
    [InlineData(21)]
    public async Task Import_RejectsAFileShorterThanAnyArchive(int length)
        => await AssertRejectedAsync(Enumerable.Repeat((byte)1, length).ToArray(), "Invalid or corrupted trip ZIP archive.");

    [Fact]
    public async Task Import_RejectsAnArchiveWithoutManifest()
        => await AssertRejectedAsync(Zip(("other.txt", [1])), "missing trip.json.");

    [Fact]
    public async Task Import_RejectsTooManyEntries()
        => await AssertRejectedAsync(
            Zip(Enumerable.Range(0, 501).Select(i => ($"e{i}", Array.Empty<byte>())).ToArray()),
            "too many entries (maximum 500).");

    [Fact]
    public async Task Import_RejectsAnOversizedManifest()
        => await AssertRejectedAsync(
            Zip(("trip.json", new byte[5 * 1024 * 1024 + 1])),
            "trip.json exceeds the maximum allowed size of 5 MB.");

    [Fact]
    public async Task Import_RejectsAnOversizedUncompressedArchive()
        => await AssertRejectedAsync(
            Zip(("trip.json", Encoding.UTF8.GetBytes(Manifest())), ("big", new byte[106 * 1024 * 1024])),
            "uncompressed size exceeds the maximum allowed limit.");

    [Theory]
    [InlineData("duplicate")]
    [InlineData("unsafe")]
    [InlineData("type")]
    public async Task Import_FailingAfterFilesWereWrittenLeavesNoFilesAndNoRows(string failure)
    {
        var (second, message) = failure switch
        {
            "duplicate" => (Attachment(path: "attachments/a.pdf"), "duplicate attachment entry reference."),
            "unsafe" => (Attachment(path: "/etc/passwd"), "unsafe attachment archive path."),
            _ => (Attachment(path: "attachments/b.pdf", contentType: "text/html"), "Unsupported file type")
        };
        var manifest = Manifest(attachments: [Attachment(path: "attachments/a.pdf"), second]);

        await AssertRejectedAsync(
            Zip(
                ("trip.json", Encoding.UTF8.GetBytes(manifest)),
                ("attachments/a.pdf", TestFiles.MinimalPdfBytes),
                ("attachments/b.pdf", TestFiles.MinimalPdfBytes)),
            message);
    }

    private async Task AssertRejectedAsync(byte[] zip, string message)
    {
        using var form = new MultipartFormDataContent();
        var content = new ByteArrayContent(zip);
        content.Headers.ContentType = new MediaTypeHeaderValue("application/zip");
        form.Add(content, "file", "trip.zip");
        var response = await host.Client.PostAsync("/api/trips/import", form);

        var body = await response.Content.ReadAsStringAsync();
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Contains(message, JsonDocument.Parse(body).RootElement.GetProperty("detail").GetString());

        using var scope = host.Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<WegmarkerlDbContext>();
        Assert.Equal(0, await db.Trips.CountAsync());
        Assert.Equal(0, await db.Attachments.CountAsync());
        var uploads = scope.ServiceProvider.GetRequiredService<LocalFileStorageOptions>().RootPath;
        Assert.Empty(Directory.GetFiles(uploads, "*", SearchOption.AllDirectories));
    }

    public sealed class ImporterHost : IAsyncLifetime
    {
        public WegmarkerlWebApplicationFactory Factory { get; } = new();
        public HttpClient Client { get; private set; } = null!;

        public async Task InitializeAsync()
        {
            Client = Factory.CreateCookieClient();
            await RegisterAsync(Client, "importer@wegmarkerl.test", "Importer");
        }

        public Task DisposeAsync()
        {
            Client.Dispose();
            Factory.Dispose();
            return Task.CompletedTask;
        }
    }

    private static byte[] Zip(params (string Name, byte[] Bytes)[] entries)
    {
        using var buffer = new MemoryStream();
        using (var archive = new ZipArchive(buffer, ZipArchiveMode.Create, leaveOpen: true))
        {
            foreach (var (name, bytes) in entries)
            {
                using var stream = archive.CreateEntry(name).Open();
                stream.Write(bytes);
            }
        }
        return buffer.ToArray();
    }

    private static object[] Many(int count, Func<int, object> create)
        => Enumerable.Range(0, count).Select(create).ToArray();

    private static string Manifest(
        string title = "Imported",
        string? startDate = null,
        string? endDate = null,
        object[]? categories = null,
        object[]? days = null,
        object[]? attachments = null)
        => JsonSerializer.Serialize(new
        {
            formatVersion = 1,
            exportedAt = "2026-01-01T00:00:00Z",
            trip = new
            {
                id = Guid.NewGuid(),
                title,
                startDate,
                endDate,
                customCategories = categories ?? [],
                days = days ?? [],
                attachments = attachments ?? []
            }
        });

    private static object Day(int kind = 0, object[]? stops = null, object[]? legs = null)
        => new { id = DayId, kind, title = "Day", sortOrder = 0, stops = stops ?? [], legs = legs ?? [] };

    private static object Stop(Guid id, double? latitude = null, double? longitude = null, string? website = null)
        => new { id, title = "Stop", latitude, longitude, websiteUrl = website };

    private static object Leg(Guid from, Guid to, int mode = 0)
        => new { id = Guid.NewGuid(), fromStopId = from, toStopId = to, mode };

    private static object Attachment(
        int ownerType = 0,
        string kind = "TicketPdf",
        string? path = null,
        string? url = null,
        string contentType = "application/pdf")
        => new
        {
            id = Guid.NewGuid(),
            ownerType,
            kind,
            label = "A",
            fileName = "a.pdf",
            contentType,
            externalUrl = url,
            archiveEntryPath = path
        };
}
