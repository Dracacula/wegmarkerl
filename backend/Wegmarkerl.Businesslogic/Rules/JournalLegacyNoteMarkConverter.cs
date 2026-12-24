using System.Text.Json;
using System.Text.Json.Serialization;

namespace Wegmarkerl.Businesslogic.Rules;

/// <summary>Reads <c>true</c> as private: trip archives and open tabs of release 0.4.0 still send it. An unknown value is refused, because dropping it would put a private note on share links.</summary>
internal sealed class JournalLegacyNoteMarkConverter : JsonConverter<string>
{
    public override string? Read(ref Utf8JsonReader reader, Type typeToConvert, JsonSerializerOptions options) => reader.TokenType switch
    {
        JsonTokenType.True => JournalLegacyNoteMarks.Private,
        JsonTokenType.False => null,
        JsonTokenType.String when reader.GetString() is JournalLegacyNoteMarks.Private or JournalLegacyNoteMarks.Edited => reader.GetString(),
        _ => throw new JsonException("Unknown legacyNote value.")
    };

    public override void Write(Utf8JsonWriter writer, string value, JsonSerializerOptions options) => writer.WriteStringValue(value);
}
