using System.Diagnostics.CodeAnalysis;

namespace Wegmarkerl.Businesslogic.Rules;

public static class CountryCode
{
    public static string? Normalize(string? raw) =>
        string.IsNullOrWhiteSpace(raw) ? null : raw.Trim().ToUpperInvariant();

    public static bool TryParse(string? raw, [NotNullWhen(true)] out string? code)
    {
        // Checked before upper-casing, which turns some non-ASCII letters into ASCII ones.
        var trimmed = raw?.Trim();
        code = trimmed is { Length: 2 } && char.IsAsciiLetter(trimmed[0]) && char.IsAsciiLetter(trimmed[1])
            ? Normalize(trimmed)
            : null;
        return code is not null;
    }
}
