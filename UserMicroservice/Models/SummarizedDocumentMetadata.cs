using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace UserMicroservice.Models;

public class SummarizedDocumentMetadata
{
    [Key]
    public int Pk { get; set; }

    [Required]
    public string Uuid { get; set; }

    public bool State { get; set; } // false = processing, true = ready

    public string? DocId { get; set; } // Reference to Mongo ID

    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
}
