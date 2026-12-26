using System.Net;
using Xunit;

namespace Wegmarkerl.Mobile.Tests;

public sealed class TripCopierTests : IDisposable
{
    private readonly PhoneFolder _phone = new();
    private readonly PhoneFolder _serverFolder = new();

    [Fact]
    public async Task CopiesATrip_AndThePhoneKeepsIt()
    {
        await using var phone = await _phone.StartAsync();
        await using var server = await _serverFolder.StartAsync();
        var triest = await PhoneFolder.CreateTripAsync(phone, "Triest");
        await PhoneFolder.CreateTripAsync(phone, "Laibach");
        using var http = new HttpClient(new HttpClientHandler { UseCookies = false });
        var copier = new TripCopier(phone.Services, http, server.Origin, () => server.AccessCookie.Split(';')[0]);

        Assert.Equal(["Laibach", "Triest"], (await copier.ListAsync()).Select(t => t.Title));
        Assert.Equal(CopyOutcome.Copied, await copier.CopyAsync(triest));

        Assert.Equal(["Triest"], await PhoneFolder.TripTitlesAsync(server));
        Assert.Equal(["Laibach", "Triest"], await PhoneFolder.TripTitlesAsync(phone));
    }

    [Theory]
    [InlineData(HttpStatusCode.Unauthorized, HttpStatusCode.OK, CopyOutcome.SignedOut)]
    [InlineData(HttpStatusCode.BadGateway, HttpStatusCode.OK, CopyOutcome.Refused)]
    [InlineData(HttpStatusCode.OK, HttpStatusCode.Created, CopyOutcome.Copied)]
    [InlineData(HttpStatusCode.OK, HttpStatusCode.Unauthorized, CopyOutcome.SignedOut)]
    [InlineData(HttpStatusCode.OK, HttpStatusCode.RequestEntityTooLarge, CopyOutcome.TooLarge)]
    [InlineData(HttpStatusCode.OK, HttpStatusCode.BadRequest, CopyOutcome.Refused)]
    [InlineData(HttpStatusCode.OK, HttpStatusCode.InternalServerError, CopyOutcome.Refused)]
    public async Task ReportsWhatTheServerSaid(HttpStatusCode me, HttpStatusCode import, CopyOutcome expected)
    {
        await using var phone = await _phone.StartAsync();
        var trip = await PhoneFolder.CreateTripAsync(phone, "Triest");
        var copier = Copier(phone, request => request.Method == HttpMethod.Get
            ? FakeHttp.Json("""{"csrfToken":"t"}""", me)
            : FakeHttp.Json("{}", import));

        Assert.Equal(expected, await copier.CopyAsync(trip));
    }

    [Fact]
    public async Task AServerThatIsGone_IsNotReachable()
    {
        await using var phone = await _phone.StartAsync();
        var trip = await PhoneFolder.CreateTripAsync(phone, "Triest");

        Assert.Equal(CopyOutcome.NotReachable, await Copier(phone, _ => throw new HttpRequestException("gone")).CopyAsync(trip));
        Assert.Equal(CopyOutcome.NotReachable, await Copier(phone, _ => throw new TaskCanceledException()).CopyAsync(trip));
        Assert.Equal(CopyOutcome.Refused, await Copier(phone, _ => FakeHttp.Json("[]")).CopyAsync(trip));
    }

    private static TripCopier Copier(PhoneServer phone, Func<HttpRequestMessage, HttpResponseMessage> answer) =>
        new(phone.Services, new HttpClient(new FakeHttp(answer)), "https://reise.example.com", () => "wegmarkerl_session=x");

    public void Dispose()
    {
        _phone.Dispose();
        _serverFolder.Dispose();
    }
}
