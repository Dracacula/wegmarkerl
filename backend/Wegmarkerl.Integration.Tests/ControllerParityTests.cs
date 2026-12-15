using System.Net;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using Xunit;

namespace Wegmarkerl.Integration.Tests;

/// <summary>
/// Guards the wire contract kept when the Minimal API endpoints moved to MVC controllers:
/// anonymous routes stay anonymous, action-level status results carry no MVC problem body,
/// enums serialize as strings, and DTO validation stays in the services.
/// </summary>
public sealed class ControllerParityTests
{
    [Fact]
    public async Task PublicRoutes_AreReachableAnonymously_WithCamelCaseJson()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var anon = factory.CreateCookieClient();

        var health = await anon.GetFromJsonAsync<JsonElement>("/healthz");
        Assert.Equal("ok", health.GetProperty("status").GetString());

        Assert.Equal(HttpStatusCode.OK, (await anon.GetAsync("/api/config")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await anon.GetAsync("/api/auth/status")).StatusCode);

        var invite = await anon.GetAsync("/api/invites/does-not-exist");
        Assert.Equal(HttpStatusCode.NotFound, invite.StatusCode);
    }

    [Fact]
    public async Task ActionLevelUnauthorized_HasEmptyBody_AndProtectedRoutesReject()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var anon = factory.CreateCookieClient();

        var me = await anon.GetAsync("/api/auth/me");
        Assert.Equal(HttpStatusCode.Unauthorized, me.StatusCode);
        Assert.Equal(string.Empty, await me.Content.ReadAsStringAsync());

        Assert.Equal(HttpStatusCode.Unauthorized, (await anon.GetAsync("/api/trips")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await anon.GetAsync("/api/admin/users")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await anon.GetAsync("/api/geocoding/search?q=wien")).StatusCode);
    }

    [Fact]
    public async Task RegisterResponse_SerializesEnumsAsStrings()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var client = factory.CreateCookieClient();
        await GoogleMapsSettingsTests.RegisterAdminAsync(client, "parity-enum@wegmarkerl.test");

        var me = await client.GetFromJsonAsync<JsonElement>("/api/auth/me");
        Assert.Equal(JsonValueKind.String, me.GetProperty("role").ValueKind);
        Assert.Equal("parity-enum@wegmarkerl.test", me.GetProperty("email").GetString());
    }

    [Theory]
    [InlineData("{not json")]
    [InlineData("")]
    public async Task CreateTrip_WithMalformedOrEmptyBody_Returns400(string body)
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var client = factory.CreateCookieClient();
        await GoogleMapsSettingsTests.RegisterAdminAsync(client, "parity-badjson@wegmarkerl.test");

        using var content = new StringContent(body, Encoding.UTF8, "application/json");
        var resp = await client.PostAsync("/api/trips", content);

        Assert.Equal(HttpStatusCode.BadRequest, resp.StatusCode);
    }

    [Fact]
    public async Task CreateTrip_WithMissingTitle_IsValidatedByServiceNotModelBinding()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var client = factory.CreateCookieClient();
        await GoogleMapsSettingsTests.RegisterAdminAsync(client, "parity-notitle@wegmarkerl.test");

        using var content = new StringContent("{}", Encoding.UTF8, "application/json");
        var resp = await client.PostAsync("/api/trips", content);

        Assert.Equal(HttpStatusCode.BadRequest, resp.StatusCode);
        var problem = await resp.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("Trip title is required.", problem.GetProperty("detail").GetString());
        Assert.False(problem.TryGetProperty("errors", out _));
    }

    [Theory]
    [InlineData("/api/map/viewport?north=1&south=0&east=1&west=0")]
    [InlineData("/api/map/viewport?zoom=3&south=0&east=1&west=0")]
    [InlineData("/api/map/viewport?zoom=abc&north=1&south=0&east=1&west=0")]
    public async Task Viewport_WithMissingOrInvalidRequiredQuery_Returns400(string url)
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var client = factory.CreateCookieClient();
        await GoogleMapsSettingsTests.RegisterAdminAsync(client, "parity-viewport@wegmarkerl.test");

        Assert.Equal(HttpStatusCode.BadRequest, (await client.GetAsync(url)).StatusCode);
    }
}
