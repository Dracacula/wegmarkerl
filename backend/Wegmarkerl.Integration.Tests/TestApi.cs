using System.IO.Compression;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Mvc.Testing;
using Wegmarkerl.API.Json;
using Wegmarkerl.Entities.DTOs;
using Wegmarkerl.Entities.Enums;
using Xunit;

namespace Wegmarkerl.Integration.Tests;

public static class TestApi
{
    public static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web)
    {
        Converters = { new JsonStringEnumConverter(), new TimeOnlyJsonConverter() }
    };

    public static HttpClient CreateCookieClient(WebApplicationFactory<Program> app) =>
        app.CreateClient(new WebApplicationFactoryClientOptions { AllowAutoRedirect = false, HandleCookies = true });

    public static async Task<UserMeDto> RegisterAsync(
        HttpClient client,
        string email,
        string displayName,
        string? setupToken = TestSetup.Token,
        string password = "VeryStrongPass!1")
    {
        var resp = await client.PostAsJsonAsync(
            "/api/auth/register",
            new RegisterRequest(email, displayName, password, SetupToken: setupToken));
        Assert.Equal(HttpStatusCode.Created, resp.StatusCode);
        var me = (await resp.Content.ReadFromJsonAsync<UserMeDto>(JsonOptions))!;
        client.DefaultRequestHeaders.Remove("X-CSRF-Token");
        client.DefaultRequestHeaders.Add("X-CSRF-Token", me.CsrfToken);
        return me;
    }

    public static async Task<TripDetailDto> CreateTripAsync(
        HttpClient client,
        string title,
        DateOnly? start,
        DateOnly? end,
        bool createDefaultJourneys = false)
    {
        var resp = await client.PostAsJsonAsync(
            "/api/trips",
            new CreateTripRequest(title, null, start, end, createDefaultJourneys));
        Assert.Equal(HttpStatusCode.Created, resp.StatusCode);
        return (await resp.Content.ReadFromJsonAsync<TripDetailDto>(JsonOptions))!;
    }

    /// <summary>A trip that has at least one day, adding "Day 1" when the date range yields none.</summary>
    public static async Task<TripDetailDto> CreateTripWithDayAsync(
        HttpClient client,
        string title,
        DateOnly? start,
        DateOnly? end)
    {
        var trip = await CreateTripAsync(client, title, start, end);
        if (trip.Days.Count > 0)
        {
            return trip;
        }

        var dayResp = await client.PostAsJsonAsync(
            $"/api/trips/{trip.Id}/days",
            new CreateDayRequest(TripDayKind.Day, start, "Day 1", null));
        dayResp.EnsureSuccessStatusCode();

        var detailResp = await client.GetAsync($"/api/trips/{trip.Id}");
        detailResp.EnsureSuccessStatusCode();
        return (await detailResp.Content.ReadFromJsonAsync<TripDetailDto>(JsonOptions))!;
    }

    public static async Task<StopMutationResponse> CreateStopAsync(
        HttpClient client,
        Guid tripId,
        Guid dayId,
        string title,
        double? lat,
        double? lon,
        string? notes = null,
        bool isPrivateNotes = false,
        string? bookingRef = null)
    {
        var resp = await client.PostAsJsonAsync(
            $"/api/trips/{tripId}/days/{dayId}/stops",
            new CreateStopRequest(title, null, null, null, null, lat, lon, null, null, bookingRef, null, notes, isPrivateNotes));
        Assert.Equal(HttpStatusCode.Created, resp.StatusCode);
        return (await resp.Content.ReadFromJsonAsync<StopMutationResponse>(JsonOptions))!;
    }

    public static async Task<AttachmentDto> UploadFileAsync(
        HttpClient client,
        Guid tripId,
        AttachmentOwnerType ownerType,
        Guid ownerId,
        AttachmentKind kind,
        string label,
        string fileName,
        string contentType,
        byte[] content)
    {
        using var form = new MultipartFormDataContent();
        form.Add(new StringContent(ownerType.ToString()), "ownerType");
        form.Add(new StringContent(ownerId.ToString()), "ownerId");
        form.Add(new StringContent(kind.ToString()), "kind");
        form.Add(new StringContent(label), "label");
        var fileContent = new ByteArrayContent(content);
        fileContent.Headers.ContentType = new MediaTypeHeaderValue(contentType);
        form.Add(fileContent, "file", fileName);

        var resp = await client.PostAsync($"/api/trips/{tripId}/attachments", form);
        Assert.Equal(HttpStatusCode.Created, resp.StatusCode);
        return (await resp.Content.ReadFromJsonAsync<AttachmentDto>(JsonOptions))!;
    }

    public static string ReadZipEntryText(byte[] zipBytes, string entryName)
    {
        using var archive = new ZipArchive(new MemoryStream(zipBytes), ZipArchiveMode.Read);
        var entry = archive.GetEntry(entryName);
        Assert.NotNull(entry);
        using var reader = new StreamReader(entry!.Open(), Encoding.UTF8);
        return reader.ReadToEnd();
    }
}
