using System.Text.Json;
using System.Text.Json.Serialization;

namespace Wegmarkerl.Entities.Helpers;

/// <summary>
/// Distinguishes an omitted JSON PATCH property (<see cref="Unspecified"/>)
/// from an explicitly supplied value, including an explicit JSON <c>null</c> (<see cref="Specified"/>).
/// </summary>
[JsonConverter(typeof(OptionalJsonConverterFactory))]
public readonly record struct Optional<T>(bool IsSpecified, T? Value)
{
    public static Optional<T> Unspecified => default;

    public static Optional<T> Specified(T? value) => new(true, value);

    public static implicit operator Optional<T>(T? value) => Specified(value);
}

public sealed class OptionalJsonConverterFactory : JsonConverterFactory
{
    public override bool CanConvert(Type typeToConvert) =>
        typeToConvert.IsGenericType && typeToConvert.GetGenericTypeDefinition() == typeof(Optional<>);

    public override JsonConverter CreateConverter(Type typeToConvert, JsonSerializerOptions options)
    {
        var valueType = typeToConvert.GetGenericArguments()[0];
        var converterType = typeof(OptionalJsonConverter<>).MakeGenericType(valueType);
        return (JsonConverter)Activator.CreateInstance(converterType)!;
    }

    private sealed class OptionalJsonConverter<T> : JsonConverter<Optional<T>>
    {
        public override bool HandleNull => true;

        public override Optional<T> Read(ref Utf8JsonReader reader, Type typeToConvert, JsonSerializerOptions options)
        {
            if (reader.TokenType == JsonTokenType.Null)
            {
                if (typeof(T).IsValueType && Nullable.GetUnderlyingType(typeof(T)) is null)
                {
                    throw new JsonException($"Null is not a valid value for {typeof(T).Name}.");
                }

                return Optional<T>.Specified(default);
            }

            var value = JsonSerializer.Deserialize<T>(ref reader, options);
            return Optional<T>.Specified(value);
        }

        public override void Write(Utf8JsonWriter writer, Optional<T> value, JsonSerializerOptions options)
        {
            if (!value.IsSpecified || value.Value is null)
            {
                writer.WriteNullValue();
                return;
            }

            JsonSerializer.Serialize(writer, value.Value, options);
        }
    }
}
