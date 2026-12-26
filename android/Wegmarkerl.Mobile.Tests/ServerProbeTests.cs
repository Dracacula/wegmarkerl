using System.Net;
using System.Security.Authentication;
using Xunit;

namespace Wegmarkerl.Mobile.Tests;

public sealed class ServerProbeTests
{
    private const string Health = """{"status":"ok","version":"0.5.0","commit":"abc"}""";
    private const string Status = """{"hasUsers":true,"allowLocalRegistration":false,"oidcEnabled":false,"oidcDisplayName":""}""";

    private static HttpResponseMessage Wegmarkerl(HttpRequestMessage request) =>
        FakeHttp.Json(request.RequestUri!.AbsolutePath == "/healthz" ? Health : Status);

    private static Task<ProbeResult> CheckAsync(string typed, Func<HttpRequestMessage, HttpResponseMessage> answer) =>
        new ServerProbe(new HttpClient(new FakeHttp(answer))).CheckAsync(typed);

    [Fact]
    public async Task FindsAServer_AndItsVersion()
    {
        var result = await CheckAsync("reise.example.com", Wegmarkerl);

        Assert.Equal(new ProbeResult(ProbeOutcome.Found, "https://reise.example.com", "0.5.0"), result);
        Assert.True(result.Encrypted);
    }

    [Fact]
    public async Task AnAddressWithUmlauts_IsKeptTheWayBrowsersNameIt() =>
        Assert.Equal("https://xn--bcher-kva.example", (await CheckAsync("https://bücher.example", Wegmarkerl)).Origin);

    [Fact]
    public async Task InTheHomeNetwork_FallsBackToTheUnencryptedAddress()
    {
        var result = await CheckAsync("192.168.1.20:28065", request =>
            request.RequestUri!.Scheme == "https" ? throw new HttpRequestException(HttpRequestError.SecureConnectionError) : Wegmarkerl(request));

        Assert.Equal(new ProbeResult(ProbeOutcome.Found, "http://192.168.1.20:28065", "0.5.0"), result);
        Assert.False(result.Encrypted);
    }

    [Fact]
    public async Task UnencryptedAddressOnTheInternet_IsNeverAsked()
    {
        var http = new FakeHttp(Wegmarkerl);

        var result = await new ServerProbe(new HttpClient(http)).CheckAsync("http://reise.example.com");

        Assert.Equal(ProbeOutcome.NotEncrypted, result.Outcome);
        Assert.Empty(http.Asked);
    }

    [Fact]
    public async Task ARedirectToTheFinalAddress_IsRemembered()
    {
        var result = await CheckAsync("old.example.com", request =>
        {
            var response = Wegmarkerl(request);
            response.RequestMessage = new HttpRequestMessage(HttpMethod.Get, $"https://new.example.com{request.RequestUri!.AbsolutePath}");
            return response;
        });

        Assert.Equal("https://new.example.com", result.Origin);
    }

    [Theory]
    [InlineData("/healthz", HttpStatusCode.BadGateway)]
    [InlineData("/healthz", HttpStatusCode.ServiceUnavailable)]
    [InlineData("/healthz", HttpStatusCode.GatewayTimeout)]
    [InlineData("/healthz", (HttpStatusCode)530)]
    [InlineData("/api/auth/status", HttpStatusCode.BadGateway)]
    public async Task AProxyInFrontOfAServerThatIsDown_IsNotReachable(string path, HttpStatusCode proxy)
    {
        var result = await CheckAsync("https://reise.example.com", request =>
            request.RequestUri!.AbsolutePath == path ? FakeHttp.Json("{}", proxy) : Wegmarkerl(request));

        Assert.Equal(ProbeOutcome.NotReachable, result.Outcome);
    }

    public static TheoryData<string, ProbeOutcome> OtherAnswers => new()
    {
        { "html", ProbeOutcome.NotWegmarkerl },
        { "404", ProbeOutcome.NotWegmarkerl },
        { "other-json", ProbeOutcome.NotWegmarkerl },
        { "json-list", ProbeOutcome.NotWegmarkerl },
        { "health-only", ProbeOutcome.NotWegmarkerl },
        { "refused", ProbeOutcome.NotReachable },
        { "timeout", ProbeOutcome.NotReachable },
        { "certificate", ProbeOutcome.CertificateNotTrusted }
    };

    [Theory]
    [MemberData(nameof(OtherAnswers))]
    public async Task AnythingElse_IsNamedForWhatItIs(string answer, ProbeOutcome expected)
    {
        var result = await CheckAsync("reise.example.com", request => answer switch
        {
            "html" => new HttpResponseMessage { Content = new StringContent("<html>Router</html>") },
            "404" => new HttpResponseMessage(HttpStatusCode.NotFound),
            "other-json" => FakeHttp.Json("""{"status":"ok"}"""),
            "json-list" => FakeHttp.Json("[]"),
            "health-only" => request.RequestUri!.AbsolutePath == "/healthz" ? FakeHttp.Json(Health) : new HttpResponseMessage(HttpStatusCode.NotFound),
            "refused" => throw new HttpRequestException(HttpRequestError.ConnectionError),
            "timeout" => throw new TaskCanceledException(),
            _ => throw new HttpRequestException(HttpRequestError.SecureConnectionError, inner: new AuthenticationException())
        });

        Assert.Equal(expected, result.Outcome);
        Assert.Null(result.Origin);
    }

    [Fact]
    public async Task NonsenseIsNoAddress() =>
        Assert.Equal(ProbeOutcome.InvalidAddress, (await CheckAsync("not an address", Wegmarkerl)).Outcome);
}
