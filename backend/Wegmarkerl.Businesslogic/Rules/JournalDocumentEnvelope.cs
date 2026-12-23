using System.Text;

namespace Wegmarkerl.Businesslogic.Rules;

internal static class JournalDocumentEnvelope
{
    public static string? Check(string? json, string name, int maxUtf8Bytes)
    {
        if (string.IsNullOrWhiteSpace(json))
        {
            return $"{name} document JSON is required.";
        }

        if (json.Contains('\0'))
        {
            return $"{name} document JSON contains invalid characters.";
        }

        return Encoding.UTF8.GetByteCount(json) > maxUtf8Bytes
            ? $"{name} document exceeds the maximum size of {maxUtf8Bytes} bytes."
            : null;
    }
}
