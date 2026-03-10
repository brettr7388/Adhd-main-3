using System.Text.Json;
using System.Text.Json.Serialization;

namespace Canvas.DataFetcher
{
    public record CourseRecord(
        [property: JsonPropertyName("id")]
        [property: JsonConverter(typeof(StringFromNumberConverter))]string? Id,
        [property: JsonPropertyName("name")] string? Name,
        [property: JsonPropertyName("course_code")] string? CourseCode,
        [property: JsonPropertyName("start_at")] DateTimeOffset? StartAt,
        [property: JsonPropertyName("end_at")] DateTimeOffset? EndAt
    );

    public sealed class StringFromNumberConverter : JsonConverter<string?>
    {
        public override string? Read(ref Utf8JsonReader reader, Type typeToConvert, JsonSerializerOptions options)
        {
            return reader.TokenType switch
            {
                JsonTokenType.String => reader.GetString(),
                JsonTokenType.Number => reader.TryGetInt64(out var n) ? n.ToString() : reader.GetDouble().ToString(),
                JsonTokenType.Null => null,
                _ => throw new JsonException($"Unexpected token {reader.TokenType} when parsing string.")
            };
        }

        public override void Write(Utf8JsonWriter writer, string? value, JsonSerializerOptions options)
        {
            if (value is null) writer.WriteNullValue();
            else writer.WriteStringValue(value);
        }
    }
}
