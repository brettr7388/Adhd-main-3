using System.Text.Json.Serialization;

namespace Canvas.DataFetcher
{
    public sealed record CanvasAssignmentRecord(
        [property: JsonPropertyName("id")]
        [property: JsonConverter(typeof(StringFromNumberConverter))]
        string? Id,

        [property: JsonPropertyName("description")]
        string? Description,

        [property: JsonPropertyName("points_possible")]
        double PointsPossible,

        [property: JsonPropertyName("created_at")]
        DateTimeOffset? CreatedAt,

        [property: JsonPropertyName("due_at")]
        DateTimeOffset? DueAt,

        [property: JsonPropertyName("grader_count")]
        int GraderCount,

        [property: JsonPropertyName("lock_at")]
        DateTimeOffset? LockAt,

        [property: JsonPropertyName("assignment_group_id")]
        int AssignmentGroupId,

        [property: JsonPropertyName("allowed_attempts")]
        int AllowedAttempts,

        [property: JsonPropertyName("course_id")]
        int CourseId,

        [property: JsonPropertyName("name")]
        string? Name,

        [property: JsonPropertyName("submission_types")]
        string[] SubmissionTypes,

        [property: JsonPropertyName("has_submitted_submissions")]
        bool HasSubmittedSubmissions,

        [property: JsonPropertyName("is_quiz_assignment")]
        bool IsQuizAssignment,

        [property: JsonPropertyName("html_url")]
        string? HtmlUrl,

        [property: JsonPropertyName("require_lockdown_browser")]
        bool RequireLockdownBrowser
    );
}
