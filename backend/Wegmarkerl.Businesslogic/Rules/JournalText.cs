namespace Wegmarkerl.Businesslogic.Rules;

public static class JournalText
{
    public static bool IsInvalid(string? value, int maxLength) =>
        value is not null && (value.Length > maxLength || value.Contains('\0'));

    public static string? Clip(string? value, int maxLength)
    {
        var text = value?.Replace("\0", string.Empty).Trim();
        if (string.IsNullOrEmpty(text))
        {
            return null;
        }

        return text.Length <= maxLength ? text : text[..maxLength];
    }
}
