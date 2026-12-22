using Wegmarkerl.Businesslogic.Rules;
using Xunit;

namespace Wegmarkerl.Businesslogic.Tests;

public sealed class JournalTextTests
{
    [Theory]
    [InlineData(null, false)]
    [InlineData("abc", false)]
    [InlineData("abcd", true)]
    [InlineData("a\0", true)]
    public void IsInvalidRejectsOverlongAndNul(string? value, bool expected) =>
        Assert.Equal(expected, JournalText.IsInvalid(value, 3));

    [Theory]
    [InlineData(null, null)]
    [InlineData(" \0 ", null)]
    [InlineData(" ab\0cd ", "abc")]
    public void ClipStripsNulTrimsAndCuts(string? value, string? expected) =>
        Assert.Equal(expected, JournalText.Clip(value, 3));
}
