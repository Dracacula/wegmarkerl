using System.IO.Compression;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.Routing;
using Microsoft.Extensions.DependencyInjection;
using Wegmarkerl.API.Middleware;
using Xunit;

namespace Wegmarkerl.Integration.Tests;

public sealed class StaticAssetCompressionTests : IDisposable
{
    private readonly string _webRoot = Path.Combine(Path.GetTempPath(), $"wgm-webroot-{Guid.NewGuid():N}");
    private readonly WegmarkerlWebApplicationFactory _factory = new();
    private readonly WebApplicationFactory<Program> _host;
    private readonly HttpClient _client;

    public StaticAssetCompressionTests()
    {
        Write("assets/index-abc.js", new string('a', 20_000));
        Write("data/countries.json", "[" + new string(' ', 20_000) + "]");
        Write("assets/photo.png", new string('p', 20_000));
        _host = _factory.WithWebHostBuilder(builder => builder.UseWebRoot(_webRoot));
        _client = _host.CreateClient(new WebApplicationFactoryClientOptions { HandleCookies = false });
    }

    [Theory]
    [InlineData("br")]
    [InlineData("gzip")]
    public async Task Scripts_and_map_outlines_are_compressed_and_keep_their_cache_rule(string encoding)
    {
        var script = await GetAsync("/assets/index-abc.js", encoding);
        Assert.Equal(encoding, Assert.Single(script.Content.Headers.ContentEncoding));
        Assert.Contains("Accept-Encoding", script.Headers.Vary);
        Assert.Contains("immutable", script.Headers.CacheControl!.ToString());
        Assert.True((await script.Content.ReadAsByteArrayAsync()).Length < 2_000);

        var outlines = await GetAsync("/data/countries.json", encoding);
        Assert.Equal(encoding, Assert.Single(outlines.Content.Headers.ContentEncoding));
    }

    [Fact]
    public async Task Compression_also_applies_behind_an_https_proxy()
    {
        var response = await GetAsync("/assets/index-abc.js", "br", https: true);
        Assert.Equal("br", Assert.Single(response.Content.Headers.ContentEncoding));
    }

    [Fact]
    public async Task A_client_without_compression_and_an_image_get_the_plain_file()
    {
        Assert.Empty((await GetAsync("/assets/index-abc.js", null)).Content.Headers.ContentEncoding);
        Assert.Empty((await GetAsync("/assets/photo.png", "br")).Content.Headers.ContentEncoding);
    }

    /// <summary>API bodies can carry secrets such as the CSRF token; compressing them over TLS would open them to BREACH.</summary>
    [Theory]
    [InlineData("/api/auth/status")]
    [InlineData("/api/auth/me")]
    [InlineData("/API/auth/me")]
    public async Task Answers_that_can_hold_a_token_are_never_compressed(string path)
    {
        Assert.Empty((await GetAsync(path, "br", https: true)).Content.Headers.ContentEncoding);
    }

    [Fact]
    public async Task A_trip_is_compressed_for_clients_that_ask_for_it()
    {
        using var client = _factory.CreateCookieClient();
        var trip = await SignedInTripAsync(client);

        using var request = new HttpRequestMessage(HttpMethod.Get, $"/api/trips/{trip}");
        request.Headers.AcceptEncoding.Add(new StringWithQualityHeaderValue("br"));
        var small = await client.SendAsync(request);
        var plain = await client.GetAsync($"/api/trips/{trip}");

        Assert.Equal("br", Assert.Single(small.Content.Headers.ContentEncoding));
        Assert.Contains("Accept-Encoding", small.Headers.Vary);
        Assert.Empty(plain.Content.Headers.ContentEncoding);
        await using var unpacked = new BrotliStream(await small.Content.ReadAsStreamAsync(), CompressionMode.Decompress);
        Assert.Equal(await plain.Content.ReadAsStringAsync(), await new StreamReader(unpacked).ReadToEndAsync());
    }

    /// <summary>Before adding one here: its answer must hold no token, neither its own nor one of somebody else.</summary>
    [Fact]
    public void Only_known_answers_without_tokens_are_compressed()
    {
        var compressed = _factory.Services.GetServices<EndpointDataSource>()
            .SelectMany(source => source.Endpoints).OfType<RouteEndpoint>()
            .Where(endpoint => endpoint.Metadata.GetMetadata<CompressedAnswerAttribute>() is not null)
            .Select(endpoint => endpoint.RoutePattern.RawText!.TrimStart('/'))
            .Distinct().Order(StringComparer.Ordinal);

        Assert.Equal(["api/atlas/journal", "api/shares/{token}", "api/trips/{tripId:guid}"], compressed);
    }

    private static async Task<Guid> SignedInTripAsync(HttpClient client)
    {
        var registered = await client.PostAsJsonAsync("/api/auth/register", new { email = "owner@wegmarkerl.test", password = "Correct-Horse-1", displayName = "Owner", setupToken = TestSetup.Token });
        registered.EnsureSuccessStatusCode();
        client.DefaultRequestHeaders.Add("X-CSRF-Token", (await registered.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("csrfToken").GetString());
        var created = await client.PostAsJsonAsync("/api/trips", new { title = "Long trip", createDefaultJourneys = true });
        created.EnsureSuccessStatusCode();
        return (await created.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetGuid();
    }

    private async Task<HttpResponseMessage> GetAsync(string path, string? encoding, bool https = false)
    {
        using var request = new HttpRequestMessage(HttpMethod.Get, https ? $"https://localhost{path}" : path);
        if (encoding is not null) request.Headers.AcceptEncoding.Add(new StringWithQualityHeaderValue(encoding));
        return await _client.SendAsync(request);
    }

    private void Write(string path, string content)
    {
        var file = Path.Combine(_webRoot, path);
        Directory.CreateDirectory(Path.GetDirectoryName(file)!);
        File.WriteAllText(file, content);
    }

    public void Dispose()
    {
        _client.Dispose();
        _host.Dispose();
        _factory.Dispose();
        Directory.Delete(_webRoot, recursive: true);
    }
}
