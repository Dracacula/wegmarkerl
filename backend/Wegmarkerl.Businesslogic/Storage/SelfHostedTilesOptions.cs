namespace Wegmarkerl.Businesslogic.Storage;

public sealed class SelfHostedTilesOptions
{
    public string RootPath { get; init; } = Path.Combine(AppContext.BaseDirectory, "data", "tiles");

    public bool HasLocalFonts()
    {
        var fontsDir = Path.Combine(RootPath, "fonts");
        return Directory.Exists(fontsDir) && Directory.EnumerateDirectories(fontsDir).Any();
    }
}
