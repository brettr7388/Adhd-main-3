using System;

namespace UserMicroservice.Models
{
    public class TaskPrioritizationMetadata
    {
        public int Id { get; set; }
        
        // A unique identifier for the polling client to check status
        public string Uuid { get; set; }
        
        // State: false = Processing, true = Ready/Completed
        public bool State { get; set; }
        
        // The ID of the prioritized task list document in MongoDB
        public string? TaskListId { get; set; }

        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
        public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
    }
}
