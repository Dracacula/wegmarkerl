namespace Wegmarkerl.Mobile;

public static class TicketFile
{
    /// <summary>Only PDFs and pictures go to other apps. A server that sends an app instead would start Android's installer.</summary>
    public static bool CanBeOpened(string type) =>
        type.Equals("application/pdf", StringComparison.OrdinalIgnoreCase) || type.StartsWith("image/", StringComparison.OrdinalIgnoreCase);
}
