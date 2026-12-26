using Xunit;

namespace Wegmarkerl.Mobile.Tests;

public sealed class TicketFileTests
{
    [Theory]
    [InlineData("Boarding pass.pdf", "Boarding pass.pdf")]
    [InlineData("../../databases/x.pdf", "x.pdf")]
    [InlineData("a:b\\c\"d.pdf", "abcd.pdf")]
    [InlineData("...", "wegmarkerl")]
    [InlineData("", "wegmarkerl")]
    [InlineData(null, "wegmarkerl")]
    public void ANameFromAServer_IsOnlyEverAFileName(string? given, string expected) =>
        Assert.Equal(expected, TicketFile.SafeName(given));

    [Fact]
    public void ALongName_KeepsItsEnding()
    {
        var name = TicketFile.SafeName(new string('a', 300) + ".pdf");

        Assert.Equal(120, name.Length);
        Assert.EndsWith("a.pdf", name);
    }

    [Fact]
    public void AnEndlessEnding_IsCutToo() =>
        Assert.Equal(120, TicketFile.SafeName("a." + new string('b', 300)).Length);
}
