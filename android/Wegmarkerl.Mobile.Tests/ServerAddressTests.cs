using Xunit;

namespace Wegmarkerl.Mobile.Tests;

public sealed class ServerAddressTests
{
    [Theory]
    [InlineData("reise.example.com", "https://reise.example.com/")]
    [InlineData("  https://reise.example.com/trips/5?x=1#y ", "https://reise.example.com/")]
    [InlineData("reise.example.com:8443", "https://reise.example.com:8443/")]
    [InlineData("HTTPS://Reise.Example.com", "https://reise.example.com/")]
    [InlineData("http://192.168.1.20:8080", "http://192.168.1.20:8080/")]
    [InlineData("192.168.1.20:8080", "https://192.168.1.20:8080/ http://192.168.1.20:8080/")]
    [InlineData("nas", "https://nas/ http://nas/")]
    [InlineData("wegmarkerl.fritz.box:28065", "https://wegmarkerl.fritz.box:28065/ http://wegmarkerl.fritz.box:28065/")]
    [InlineData("[fd12::5]:8080", "https://[fd12::5]:8080/ http://[fd12::5]:8080/")]
    [InlineData("bücher.example", "https://xn--bcher-kva.example/")]
    [InlineData("", "")]
    [InlineData("   ", "")]
    [InlineData(null, "")]
    [InlineData("not an address", "")]
    [InlineData("ftp://reise.example.com", "")]
    [InlineData("javascript:alert(1)", "")]
    [InlineData("file:///etc/passwd", "")]
    [InlineData("https://user:secret@reise.example.com", "")]
    public void Candidates_FollowWhatWasTyped(string? typed, string expected) =>
        Assert.Equal(expected, string.Join(' ', ServerAddress.Candidates(typed).Select(u => u.AbsoluteUri)));

    [Theory]
    [InlineData("https://reise.example.com", true)]
    [InlineData("http://reise.example.com", false)]
    [InlineData("http://8.8.8.8", false)]
    [InlineData("http://192.168.1.20:18090", true)]
    [InlineData("http://172.15.0.1", false)]
    [InlineData("http://172.16.0.1", true)]
    [InlineData("http://172.32.0.1", false)]
    [InlineData("http://100.64.0.1", true)]
    [InlineData("http://100.128.0.1", false)]
    [InlineData("http://127.0.0.1:5000", true)]
    [InlineData("http://[2001:4860::1]", false)]
    [InlineData("http://evil-fritz.box.example.com", false)]
    public void UnencryptedAddresses_AreAllowedInTheHomeNetworkOnly(string address, bool allowed) =>
        Assert.Equal(allowed, ServerAddress.IsAllowed(new Uri(address)));
}
