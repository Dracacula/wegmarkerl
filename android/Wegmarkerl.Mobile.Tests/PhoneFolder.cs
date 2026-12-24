using System.Net.Http.Json;
using System.Text.Json;

namespace Wegmarkerl.Mobile.Tests;

/// <summary>A throwaway phone: its data folder and the web app the APK would bring.</summary>
internal sealed class PhoneFolder : IDisposable
{
    private readonly string _root = Path.Combine(Path.GetTempPath(), $"wegmarkerl-phone-{Guid.NewGuid():N}");

    public PhoneFolder()
    {
        Web = Path.Combine(_root, "web");
        Directory.CreateDirectory(Web);
        File.WriteAllText(Path.Combine(Web, "index.html"), "<title>phone web app</title>");
        Data = new PhoneData(Path.Combine(_root, "files"));
    }

    public string Web { get; }
    public PhoneData Data { get; }

    public Task<PhoneServer> StartAsync(int? port = null) =>
        PhoneServer.StartAsync(new PhoneServerOptions(Data, Web, "1.2.3", "de", "Ich", port));

    public static HttpClient ClientFor(PhoneServer server)
    {
        var client = new HttpClient(new HttpClientHandler { UseCookies = false, AllowAutoRedirect = false }) { BaseAddress = new Uri(server.Origin) };
        client.DefaultRequestHeaders.Add("Cookie", server.AccessCookie.Split(';')[0]);
        return client;
    }

    public static async Task<HttpClient> SignedInClientAsync(PhoneServer server)
    {
        var client = ClientFor(server);
        var me = await client.GetFromJsonAsync<JsonElement>("/api/auth/me");
        client.DefaultRequestHeaders.Add("X-CSRF-Token", me.GetProperty("csrfToken").GetString());
        return client;
    }

    public static async Task<Guid> CreateTripAsync(PhoneServer server, string title)
    {
        using var client = await SignedInClientAsync(server);
        var response = await client.PostAsJsonAsync("/api/trips", new { title, startDate = "2027-05-01", endDate = "2027-05-02" });
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetGuid();
    }

    public static async Task<string[]> TripTitlesAsync(PhoneServer server)
    {
        using var client = ClientFor(server);
        var trips = await client.GetFromJsonAsync<JsonElement>("/api/trips");
        return trips.EnumerateArray().Select(t => t.GetProperty("title").GetString()!).Order().ToArray();
    }

    public void Dispose() => Directory.Delete(_root, recursive: true);
}
