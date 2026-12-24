using Xunit;

namespace Wegmarkerl.Mobile.Tests;

public sealed class AppSettingsTests : IDisposable
{
    private readonly string _folder = Path.Combine(Path.GetTempPath(), $"wegmarkerl-settings-{Guid.NewGuid():N}");
    private string File1 => Path.Combine(_folder, "app.json");

    [Fact]
    public void RemembersEverythingBetweenStarts()
    {
        var trip = Guid.NewGuid();
        var settings = AppSettings.Load(File1);
        Assert.Equal(AppMode.New, settings.Mode);
        settings.Mode = AppMode.Server;
        settings.ServerOrigin = "https://reise.example.com";
        settings.PhonePort = 21_000;
        settings.CopyOfferedFor.Add("https://reise.example.com");
        settings.RememberCopy("https://reise.example.com", trip);
        settings.Save();
        settings.Save();

        var again = AppSettings.Load(File1);

        Assert.Equal((AppMode.Server, "https://reise.example.com", 21_000), (again.Mode, again.ServerOrigin, again.PhonePort));
        Assert.Contains("https://reise.example.com", again.CopyOfferedFor);
        Assert.True(again.WasCopied("https://reise.example.com", trip));
        Assert.False(again.WasCopied("https://other.example.com", trip));
    }

    [Theory]
    [InlineData("")]
    [InlineData("{ broken")]
    [InlineData("null")]
    [InlineData("""{"mode":"Server"}""")]
    [InlineData("""{"mode":"SomethingNewer"}""")]
    public void ADamagedFile_StartsFresh(string content)
    {
        Directory.CreateDirectory(_folder);
        File.WriteAllText(File1, content);

        Assert.Equal(AppMode.New, AppSettings.Load(File1).Mode);
    }

    public void Dispose()
    {
        if (Directory.Exists(_folder)) Directory.Delete(_folder, recursive: true);
    }
}
