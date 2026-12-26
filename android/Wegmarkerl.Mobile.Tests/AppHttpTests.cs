using System.Net;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Xunit;

namespace Wegmarkerl.Mobile.Tests;

public sealed class AppHttpTests
{
    [Theory]
    [InlineData(true, HttpStatusCode.OK, "session=secret")]
    [InlineData(false, HttpStatusCode.Redirect, null)]
    public async Task OnlyRequestsWithoutASession_FollowARedirectToAnotherAddress(bool followed, HttpStatusCode expected, string? cookieAtOther)
    {
        string? received = null;
        await using var other = await StartAsync(context => received = context.Request.Headers.Cookie);
        await using var server = await StartAsync(context => context.Response.Redirect(other.Urls.First()));
        using var http = followed ? AppHttp.Create(1) : AppHttp.CreateSignedIn(1);
        using var request = new HttpRequestMessage(HttpMethod.Get, server.Urls.First());
        request.Headers.Add("Cookie", "session=secret");

        using var response = await http.SendAsync(request);

        Assert.Equal(expected, response.StatusCode);
        Assert.Equal(cookieAtOther, received);
    }

    private static async Task<WebApplication> StartAsync(Action<HttpContext> answer)
    {
        var builder = WebApplication.CreateSlimBuilder();
        builder.WebHost.UseUrls("http://127.0.0.1:0");
        var app = builder.Build();
        app.Run(context =>
        {
            answer(context);
            return Task.CompletedTask;
        });
        await app.StartAsync();
        return app;
    }
}
