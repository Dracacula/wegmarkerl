using System.Diagnostics.CodeAnalysis;

namespace Wegmarkerl.Businesslogic.Rules;

public static class CountryCode
{
    public static string? Normalize(string? raw) =>
        string.IsNullOrWhiteSpace(raw) ? null : raw.Trim().ToUpperInvariant();

    public static bool TryParse(string? raw, [NotNullWhen(true)] out string? code)
    {
        var normalized = Normalize(raw);
        code = normalized is { Length: 2 } && char.IsAsciiLetter(normalized[0]) && char.IsAsciiLetter(normalized[1])
            ? normalized
            : null;
        return code is not null;
    }
}
