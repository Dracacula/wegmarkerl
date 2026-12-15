using Wegmarkerl.Businesslogic.Helpers;
using Wegmarkerl.Businesslogic.Security;
using Xunit;

namespace Wegmarkerl.Businesslogic.Tests;

public sealed class PublicReleaseHardeningRulesTests
{
    [Theory]
    [InlineData("http://169.254.169.254/latest/meta-data")]
    [InlineData("http://169.254.170.2/v2/credentials")]
    [InlineData("http://metadata.google.internal/computeMetadata/v1")]
    [InlineData("http://metadata.goog/")]
    [InlineData("http://[fe80::1]/")]
    [InlineData("http://[fd00:ec2::254]/")]
    [InlineData("http://[::ffff:169.254.169.254]/")]
    [InlineData("http://0.0.0.0:8080/")]
    [InlineData("http://224.0.0.1/")]
    public async Task PrivateUrlsAllowed_StillRejectsMetadataAndLinkLocal(string url)
    {
        await Assert.ThrowsAsync<ValidationException>(() =>
            OutboundUrlValidator.ValidateAsync(url, "OidcIssuerUrl", allowPrivateProviderUrls: true));
    }

    [Theory]
    [InlineData("http://10.0.0.5:5000")]
    [InlineData("http://192.168.1.20/realms/home")]
    [InlineData("https://172.18.0.4")]
    [InlineData("http://100.101.102.103")]
    [InlineData("http://[fd12:3456::1]/")]
    public async Task PrivateUrlsAllowed_AcceptsLanAndTailnetTargets(string url)
    {
        await OutboundUrlValidator.ValidateAsync(url, "RoutingBaseUrl", allowPrivateProviderUrls: true);
    }

    [Theory]
    [InlineData("http://169.254.169.254/")]
    [InlineData("https://10.0.0.5")]
    [InlineData("https://metadata.google.internal/")]
    public async Task PrivateUrlsDisallowed_RejectsPrivateTargets(string url)
    {
        await Assert.ThrowsAsync<ValidationException>(() =>
            OutboundUrlValidator.ValidateAsync(url, "RoutingBaseUrl", allowPrivateProviderUrls: false));
    }

    [Fact]
    public void SetupToken_Configured_MatchesTrimmedValueOnly()
    {
        var provider = new SetupTokenProvider("  s3cret-token ");

        Assert.True(provider.IsConfigured);
        Assert.Equal("s3cret-token", provider.Token);
        Assert.True(provider.Matches("s3cret-token"));
        Assert.True(provider.Matches(" s3cret-token\n"));
        Assert.False(provider.Matches("S3CRET-TOKEN"));
        Assert.False(provider.Matches("s3cret-token-extra"));
        Assert.False(provider.Matches(""));
        Assert.False(provider.Matches(null));
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("   ")]
    public void SetupToken_NotConfigured_GeneratesUnguessableToken(string? configured)
    {
        var a = new SetupTokenProvider(configured);
        var b = new SetupTokenProvider(configured);

        Assert.False(a.IsConfigured);
        Assert.Equal(32, a.Token.Length);
        Assert.NotEqual(a.Token, b.Token);
        Assert.True(a.Matches(a.Token));
        Assert.False(a.Matches(b.Token));
        Assert.False(a.Matches(configured));
    }
}
