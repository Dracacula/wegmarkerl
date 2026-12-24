using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Hosting;
using Wegmarkerl.API.Json;
using Wegmarkerl.Entities.DTOs;
using Wegmarkerl.Entities.Enums;
using Xunit;

namespace Wegmarkerl.Integration.Tests;

public sealed class PublicReleaseHardeningTests
{
    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        Converters = { new JsonStringEnumConverter(), new TimeOnlyJsonConverter() }
    };

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("wrong-token")]
    public async Task FirstRegistration_WithoutValidSetupToken_IsRejectedAndCreatesNoAccount(string? setupToken)
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var client = factory.CreateCookieClient();

        var resp = await client.PostAsJsonAsync("/api/auth/register",
            new RegisterRequest("intruder@hardening.test", "Intruder", "Password123!", SetupToken: setupToken), JsonOptions);

        Assert.Equal(HttpStatusCode.Forbidden, resp.StatusCode);
        var status = await client.GetFromJsonAsync<AuthStatusDto>("/api/auth/status", JsonOptions);
        Assert.False(status!.HasUsers);
    }

    [Fact]
    public async Task FirstRegistration_WithSetupToken_BecomesAdmin_LaterRegistrationsNeedNoToken()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var ownerClient = factory.CreateCookieClient();
        using var secondClient = factory.CreateCookieClient();

        Assert.False((await ownerClient.GetFromJsonAsync<AuthStatusDto>("/api/auth/status", JsonOptions))!.HasUsers);
        var ownerResp = await ownerClient.PostAsJsonAsync("/api/auth/register",
            new RegisterRequest("owner@hardening.test", "Owner", "Password123!", SetupToken: $"  {TestSetup.Token} "), JsonOptions);
        Assert.Equal(HttpStatusCode.Created, ownerResp.StatusCode);
        var owner = await ownerResp.Content.ReadFromJsonAsync<UserMeDto>(JsonOptions);
        Assert.Equal(UserRole.Admin, owner!.Role);

        var secondResp = await secondClient.PostAsJsonAsync("/api/auth/register",
            new RegisterRequest("second@hardening.test", "Second", "Password123!"), JsonOptions);
        Assert.Equal(HttpStatusCode.Created, secondResp.StatusCode);
        var second = await secondResp.Content.ReadFromJsonAsync<UserMeDto>(JsonOptions);
        Assert.Equal(UserRole.User, second!.Role);
        Assert.True((await ownerClient.GetFromJsonAsync<AuthStatusDto>("/api/auth/status", JsonOptions))!.HasUsers);
    }

    [Fact]
    public async Task HttpsPublicUrl_MakesSessionCookieSecureAndSendsHsts_EvenOverPlainHttpFromProxy()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        using var factory = baseFactory.WithWebHostBuilder(b =>
            b.UseSetting("Wegmarkerl:PublicBaseUrl", "https://travel.example.com"));
        using var client = factory.CreateClient(new Microsoft.AspNetCore.Mvc.Testing.WebApplicationFactoryClientOptions
        {
            HandleCookies = false
        });

        var resp = await client.PostAsJsonAsync("/api/auth/register",
            new RegisterRequest("owner@https.test", "Owner", "Password123!", SetupToken: TestSetup.Token), JsonOptions);

        Assert.Equal(HttpStatusCode.Created, resp.StatusCode);
        var setCookies = resp.Headers.GetValues("Set-Cookie").ToList();
        Assert.NotEmpty(setCookies);
        Assert.All(setCookies, c => Assert.Contains("secure", c, StringComparison.OrdinalIgnoreCase));
        Assert.True(resp.Headers.Contains("Strict-Transport-Security"));
    }

    [Fact]
    public async Task HttpPublicUrl_KeepsRequestBasedCookieSecurity()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        using var factory = baseFactory.WithWebHostBuilder(b =>
            b.UseSetting("Wegmarkerl:PublicBaseUrl", "http://localhost:8080"));
        using var client = factory.CreateClient(new Microsoft.AspNetCore.Mvc.Testing.WebApplicationFactoryClientOptions
        {
            HandleCookies = false
        });

        var resp = await client.PostAsJsonAsync("/api/auth/register",
            new RegisterRequest("owner@http.test", "Owner", "Password123!", SetupToken: TestSetup.Token), JsonOptions);

        Assert.Equal(HttpStatusCode.Created, resp.StatusCode);
        Assert.All(resp.Headers.GetValues("Set-Cookie"),
            c => Assert.DoesNotContain("secure", c, StringComparison.OrdinalIgnoreCase));
        Assert.False(resp.Headers.Contains("Strict-Transport-Security"));
    }
}
