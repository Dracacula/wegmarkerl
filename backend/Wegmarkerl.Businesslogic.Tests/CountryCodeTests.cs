using Wegmarkerl.Businesslogic.Rules;
using Xunit;

namespace Wegmarkerl.Businesslogic.Tests;

public sealed class CountryCodeTests
{
    [Theory]
    [InlineData(null, null, false)]
    [InlineData("  ", null, false)]
    [InlineData(" de ", "DE", true)]
    [InlineData("deu", "DEU", false)]
    [InlineData("d1", "D1", false)]
    [InlineData("äö", "ÄÖ", false)]
    [InlineData("\u017Fe", "SE", false)]
    public void NormalizesAndValidates(string? raw, string? normalized, bool valid)
    {
        Assert.Equal(normalized, CountryCode.Normalize(raw));
        Assert.Equal(valid, CountryCode.TryParse(raw, out var code));
        Assert.Equal(valid ? normalized : null, code);
    }
}
