using System.Text.Json.Serialization;

namespace GatewayService.DTOs;

public class CreateQuizDto
{
    [JsonPropertyName("title")]
    public string Title { get; set; } = string.Empty;

    [JsonPropertyName("questions")]
    public List<QuestionDto> Questions { get; set; } = new();
}

public class QuestionDto
{
    [JsonPropertyName("text")]
    public string Text { get; set; } = string.Empty;

    [JsonPropertyName("choices")]
    public List<string> Choices { get; set; } = new();

    [JsonPropertyName("correct_answer_index")]
    public int CorrectAnswerIndex { get; set; }
}
