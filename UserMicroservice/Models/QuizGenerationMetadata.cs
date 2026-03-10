using System.ComponentModel.DataAnnotations;

namespace UserMicroservice.Models;

public class QuizGenerationMetadata
{
    [Key]
    public int Pk { get; set; }

    [Required]
    public string Uuid { get; set; }

    public bool State { get; set; } // false = processing, true = ready

    public string? QuizId { get; set; } // Reference to saved Quiz ID

    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
}
