using System.Net;
using System.Net.Http.Json;
using System.Net.Sockets;
using System.Text.Json;
using Xunit;

namespace Wegmarkerl.Mobile.Tests;

public sealed class PhoneServerTests : IDisposable
{
    private readonly PhoneFolder _phone = new();

    [Fact]
    public async Task ServesTheAppAndTheData_OnlyWithTheKeyOfThisRun()
    {
        await using var server = await _phone.StartAsync();
        using var app = PhoneFolder.ClientFor(server);
        using var otherProgram = new HttpClient { BaseAddress = new Uri(server.Origin) };

        Assert.Equal(HttpStatusCode.Forbidden, (await otherProgram.GetAsync("/")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await otherProgram.GetAsync("/api/trips")).StatusCode);
        Assert.Contains("phone web app", await app.GetStringAsync("/"));
        Assert.Contains("phone web app", await app.GetStringAsync("/trips/some-page"));
        Assert.Equal("1.2.3", (await app.GetFromJsonAsync<JsonElement>("/healthz")).GetProperty("version").GetString());
    }

    [Fact]
    public async Task ListensOnThisPhoneOnly()
    {
        await using var server = await _phone.StartAsync();
        var ownAddress = (await Dns.GetHostAddressesAsync(Dns.GetHostName(), AddressFamily.InterNetwork))
            .FirstOrDefault(a => !IPAddress.IsLoopback(a));
        if (ownAddress is null) return;

        using var socket = new Socket(AddressFamily.InterNetwork, SocketType.Stream, ProtocolType.Tcp);
        await Assert.ThrowsAsync<SocketException>(() => socket.ConnectAsync(ownAddress, server.Port));
    }

    [Fact]
    public async Task KeepsItsPortAndTrips_AndChangesItsKey()
    {
        int port;
        string key;
        await using (var first = await _phone.StartAsync())
        {
            (port, key) = (first.Port, first.AccessKey);
            await PhoneFolder.CreateTripAsync(first, "Triest");
        }

        await using var second = await _phone.StartAsync(port);

        Assert.Equal(port, second.Port);
        Assert.NotEqual(key, second.AccessKey);
        Assert.Equal(["Triest"], await PhoneFolder.TripTitlesAsync(second));
    }

    [Fact]
    public async Task TakesAnotherPort_WhenItsOwnIsTaken()
    {
        using var other = new TcpListener(IPAddress.Any, 0);
        other.Start();
        var taken = ((IPEndPoint)other.LocalEndpoint).Port;

        await using var server = await _phone.StartAsync(taken);

        Assert.NotEqual(taken, server.Port);
        Assert.InRange(server.Port, 20_000, 29_999);
        // The web view sends cookies to every port of a host. Whoever took the old port must not get the new key.
        Assert.NotEqual(PhoneServer.OriginFor(taken).Host, new Uri(server.Origin).Host);
        Assert.True(new Uri(server.Origin).IsLoopback);
        Assert.Empty(await PhoneFolder.TripTitlesAsync(server));
    }

    public void Dispose() => _phone.Dispose();
}
