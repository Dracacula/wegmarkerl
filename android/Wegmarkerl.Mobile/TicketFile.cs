namespace Wegmarkerl.Mobile;

public static class TicketFile
{
    private const int NameLimit = 120;
    private const int EndingLimit = 10;

    /// <summary>Only PDFs and pictures go to other apps. A server that sends an app instead would start Android's installer.</summary>
    public static bool CanBeOpened(string type) =>
        type.Equals("application/pdf", StringComparison.OrdinalIgnoreCase) || type.StartsWith("image/", StringComparison.OrdinalIgnoreCase);

    public static string SafeName(string? name)
    {
        var safe = string.Concat(Path.GetFileName(name ?? string.Empty).Where(c => !Path.GetInvalidFileNameChars().Contains(c) && c is not (':' or '\\' or '"'))).Trim('.', ' ');
        if (safe.Length == 0) return "wegmarkerl";
        if (safe.Length <= NameLimit) return safe;
        var ending = Path.GetExtension(safe);
        return ending.Length <= EndingLimit ? safe[..(NameLimit - ending.Length)] + ending : safe[..NameLimit];
    }
}
