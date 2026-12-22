using Wegmarkerl.Businesslogic.Rules;

namespace Wegmarkerl.Businesslogic.Tests;

internal static class JournalBuilders
{
    public static JournalElementDoc Note(string id, string? text = null) => new() { Id = id, Type = "note", Text = text };

    public static JournalElementDoc Stamp(string id, string? country) => new() { Id = id, Type = "stamp", CountryCode = country };

    public static JournalElementDoc Photo(string id, Guid attachmentId) =>
        new() { Id = id, Type = "photo", AttachmentId = attachmentId.ToString() };

    public static JournalElementDoc Placed(this JournalElementDoc element, double x, double y, double w, double h, int zIndex = 0)
    {
        element.X = x;
        element.Y = y;
        element.W = w;
        element.H = h;
        element.ZIndex = zIndex;
        return element;
    }
}
