using System.Net.Http.Headers;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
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
    public async Task Api_responses_are_never_compressed(string path)
    {
        Assert.Empty((await GetAsync(path, "br", https: true)).Content.Headers.ContentEncoding);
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
