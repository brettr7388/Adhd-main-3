using Microsoft.EntityFrameworkCore;
using UserMicroservice.Models;

namespace UserMicroservice.Data;

public class UserDbContext : DbContext
{
    public UserDbContext(DbContextOptions<UserDbContext> options) : base(options) { }

    public DbSet<SummarizedDocumentMetadata> SummarizedDocumentMetadatas { get; set; }
    public DbSet<QuizGenerationMetadata> QuizGenerationMetadatas { get; set; }
    public DbSet<TaskPrioritizationMetadata> TaskPrioritizationMetadatas { get; set; }

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        base.OnModelCreating(modelBuilder);
        
        modelBuilder.Entity<SummarizedDocumentMetadata>()
            .HasIndex(m => m.Uuid)
            .IsUnique();

        modelBuilder.Entity<QuizGenerationMetadata>()
            .HasIndex(m => m.Uuid)
            .IsUnique();

        modelBuilder.Entity<TaskPrioritizationMetadata>()
            .HasIndex(m => m.Uuid)
            .IsUnique();
    }
}
