using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Data.Sqlite;
using Xunit;

namespace Wegmarkerl.Integration.Tests;

public sealed class SingleUserModeTests : IDisposable
{
    private const string AccessKey = "test-access-key-0123456789abcdef";
    private readonly string _root = Path.Combine(Path.GetTempPath(), $"wegmarkerl-single-{Guid.NewGuid():N}");

    public SingleUserModeTests() => Directory.CreateDirectory(_root);

    private WebApplicationFactory<Program> CreateHost(string? accessKey = AccessKey, string? locale = "de") =>
        new WebApplicationFactory<Program>().WithWebHostBuilder(builder =>
        {
            builder.UseEnvironment("Testing");
            builder.UseSetting("Database:Provider", "Sqlite");
            builder.UseSetting("ConnectionStrings:Default", $"Data Source={Path.Combine(_root, "phone.db")}");
            builder.UseSetting("Storage:UploadsPath", Path.Combine(_root, "uploads"));
            builder.UseSetting("Storage:DataProtectionKeysPath", Path.Combine(_root, "keys"));
            builder.UseSetting("Wegmarkerl:SingleUser:Enabled", "true");
            builder.UseSetting("Wegmarkerl:SingleUser:DisplayName", "Ich");
            if (accessKey is not null) builder.UseSetting("Wegmarkerl:SingleUser:AccessKey", accessKey);
            if (locale is not null) builder.UseSetting("Wegmarkerl:SingleUser:Locale", locale);
        });

    private static HttpClient ClientWithKey(WebApplicationFactory<Program> host, string? key)
    {
        var client = host.CreateClient(new WebApplicationFactoryClientOptions { AllowAutoRedirect = false, HandleCookies = false });
        if (key is not null) client.DefaultRequestHeaders.Add("Cookie", $"wegmarkerl_app={key}");
        return client;
    }

    [Theory]
    [InlineData(null, "/")]
    [InlineData(null, "/healthz")]
    [InlineData(null, "/api/config")]
    [InlineData(null, "/api/auth/me")]
    [InlineData("wrong-key", "/api/config")]
    [InlineData("", "/api/config")]
    [InlineData("test-access-key-0123456789abcdeX", "/api/auth/me")]
    public async Task EveryRequestWithoutTheAccessKey_IsRefused(string? key, string path)
    {
        await using var host = CreateHost();
        var response = await ClientWithKey(host, key).GetAsync(path);

        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
        Assert.Empty(await response.Content.ReadAsStringAsync());
    }

    [Fact]
    public async Task OnThePhone_ATripIsNotCompressed()
    {
        await using var host = CreateHost();
        var client = ClientWithKey(host, AccessKey);
        client.DefaultRequestHeaders.Add("Accept-Encoding", "br, gzip");
        client.DefaultRequestHeaders.Add("X-CSRF-Token", (await client.GetFromJsonAsync<JsonElement>("/api/auth/me")).GetProperty("csrfToken").GetString());
        var created = await client.PostAsJsonAsync("/api/trips", new { title = "Phone trip" });
        created.EnsureSuccessStatusCode();
        var id = (await created.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetGuid();

        var trip = await client.GetAsync($"/api/trips/{id}");

        Assert.Equal(HttpStatusCode.OK, trip.StatusCode);
        Assert.Empty(trip.Content.Headers.ContentEncoding);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("short")]
    public void MissingOrShortAccessKey_StopsTheStart(string? key)
    {
        using var host = CreateHost(accessKey: key);

        var error = Assert.ThrowsAny<Exception>(() => host.CreateClient());
        Assert.Contains("SingleUser:AccessKey", error.ToString());
    }

    [Fact]
    public async Task OwnerIsSignedIn_WithoutAccountOrPassword()
    {
        await using var host = CreateHost();
        var client = ClientWithKey(host, AccessKey);

        var me = await client.GetFromJsonAsync<JsonElement>("/api/auth/me");
        var status = await client.GetFromJsonAsync<JsonElement>("/api/auth/status");

        Assert.Equal("Ich", me.GetProperty("displayName").GetString());
        Assert.Equal("Admin", me.GetProperty("role").GetString());
        Assert.Equal("de", me.GetProperty("locale").GetString());
        Assert.False(string.IsNullOrEmpty(me.GetProperty("csrfToken").GetString()));
        Assert.True(status.GetProperty("hasUsers").GetBoolean());
    }

    [Fact]
    public async Task ChangesStillNeedTheCsrfToken()
    {
        await using var host = CreateHost();
        var client = ClientWithKey(host, AccessKey);

        var withoutToken = await client.PostAsJsonAsync("/api/trips", new { title = "Graz" });
        Assert.Equal(HttpStatusCode.Forbidden, withoutToken.StatusCode);

        await AddCsrfAsync(client);
        var withToken = await client.PostAsJsonAsync("/api/trips", new { title = "Graz" });
        Assert.Equal(HttpStatusCode.Created, withToken.StatusCode);
    }

    [Fact]
    public async Task RestartWithANewKey_KeepsOwnerTripsAndLanguage()
    {
        string ownerId;
        await using (var first = CreateHost())
        {
            var client = ClientWithKey(first, AccessKey);
            ownerId = (await AddCsrfAsync(client)).GetProperty("id").GetString()!;
            (await client.PostAsJsonAsync("/api/trips", new { title = "Triest" })).EnsureSuccessStatusCode();
            (await client.PatchAsJsonAsync("/api/auth/me", new { locale = "en" })).EnsureSuccessStatusCode();
        }

        const string nextKey = "another-access-key-0123456789abc";
        await using var second = CreateHost(nextKey);
        Assert.Equal(HttpStatusCode.Forbidden, (await ClientWithKey(second, AccessKey).GetAsync("/api/auth/me")).StatusCode);

        var again = ClientWithKey(second, nextKey);
        var me = await again.GetFromJsonAsync<JsonElement>("/api/auth/me");
        var trips = await again.GetFromJsonAsync<JsonElement>("/api/trips");

        Assert.Equal(ownerId, me.GetProperty("id").GetString());
        Assert.Equal("en", me.GetProperty("locale").GetString());
        Assert.Equal("Triest", Assert.Single(trips.EnumerateArray()).GetProperty("title").GetString());
    }

    [Fact]
    public async Task SigningOut_DoesNotLockTheOwnerOut()
    {
        await using var host = CreateHost();
        var client = ClientWithKey(host, AccessKey);
        await AddCsrfAsync(client);

        (await client.PostAsync("/api/auth/logout", null)).EnsureSuccessStatusCode();

        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/api/auth/me")).StatusCode);
    }

    private static async Task<JsonElement> AddCsrfAsync(HttpClient client)
    {
        var me = await client.GetFromJsonAsync<JsonElement>("/api/auth/me");
        client.DefaultRequestHeaders.Add("X-CSRF-Token", me.GetProperty("csrfToken").GetString());
        return me;
    }

    public void Dispose()
    {
        SqliteConnection.ClearAllPools();
        Directory.Delete(_root, recursive: true);
    }
}
