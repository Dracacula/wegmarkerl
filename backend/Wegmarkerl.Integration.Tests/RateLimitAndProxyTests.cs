using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Mvc.Testing;
using Wegmarkerl.Entities.DTOs;
using Xunit;

namespace Wegmarkerl.Integration.Tests;

public sealed class RateLimitAndProxyTests
{
    // Auth rate limit triggers on the 4th request even with different spoofed X-Forwarded-For headers
    [Fact]
    public async Task AuthRateLimit_IgnoresSpoofedXForwardedFor_AndReturns429OnFourthAttempt()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        using var factory = baseFactory.WithWebHostBuilder(builder =>
        {
            builder.UseSetting("RateLimiting:AuthPermitLimit", "3");
        });

        using var client = factory.CreateClient(new WebApplicationFactoryClientOptions
        {
            AllowAutoRedirect = false,
            HandleCookies = true
        });

        var spoofedIps = new[] { "1.2.3.1", "1.2.3.2", "1.2.3.3", "1.2.3.4" };
        var statuses = new List<HttpStatusCode>();

        foreach (var ip in spoofedIps)
        {
            using var req = new HttpRequestMessage(HttpMethod.Post, "/api/auth/login")
            {
                Content = JsonContent.Create(new LoginRequest("nobody@ratelimit.test", "WrongPassword123!"))
            };
            req.Headers.Add("X-Forwarded-For", ip);

            using var resp = await client.SendAsync(req);
            statuses.Add(resp.StatusCode);
        }

        Assert.Equal(HttpStatusCode.Unauthorized, statuses[0]);
        Assert.Equal(HttpStatusCode.Unauthorized, statuses[1]);
        Assert.Equal(HttpStatusCode.Unauthorized, statuses[2]);
        Assert.Equal(HttpStatusCode.TooManyRequests, statuses[3]);
    }
}
