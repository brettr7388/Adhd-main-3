using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Grpc.Core;
using MongoDB.Bson;
using MongoDB.Bson.Serialization.Attributes;
using MongoDB.Driver;
using UserMicroservice.Data;
using UserMicroservice.Models;
using Microsoft.EntityFrameworkCore;
using UserMicroservice.Protos;
using GrpcOAuth;

namespace UserMicroservice.Services;

public class UserService : Protos.UserService.UserServiceBase
{
    private readonly ILogger<UserService> _logger;
    private readonly IMongoCollection<QuizEntity> _quizzes;
    private readonly IMongoCollection<SummarizedDocument> _summarizedDocs;
    private readonly IMongoCollection<PrioritizedTaskEntity> _prioritizedTasks;
    private readonly OAuth.OAuthClient _oauthClient;
    private readonly IServiceScopeFactory _scopeFactory;
    private readonly IHttpClientFactory _httpClientFactory;

    public UserService(
        ILogger<UserService> logger, 
        IMongoDatabase db, 
        OAuth.OAuthClient oauthClient,
        IServiceScopeFactory scopeFactory,
        IHttpClientFactory httpClientFactory)
    {
        _logger = logger;
        _quizzes = db.GetCollection<QuizEntity>("quizzes");
        _summarizedDocs = db.GetCollection<SummarizedDocument>("summarized_docs");
        _prioritizedTasks = db.GetCollection<PrioritizedTaskEntity>("prioritized_tasks");
        _oauthClient = oauthClient;
        _scopeFactory = scopeFactory;
        _httpClientFactory = httpClientFactory;
    }

    public override async Task<QuizResponse> CreateQuiz(CreateQuizRequest request, ServerCallContext context)
    {
        // 1. Get User ID from JWT via Auth Service
        var userId = await GetUserIdFromToken(context);

        // 2. Create Quiz
        var quiz = new QuizEntity
        {
            Id = Guid.NewGuid().ToString(),
            UserId = userId,
            Title = request.Title,
            Questions = request.Questions.Select(q => new QuestionEntity
            {
                Text = q.Text,
                Choices = q.Choices.ToList(),
                CorrectAnswerIndex = q.CorrectAnswerIndex
            }).ToList()
        };

        await _quizzes.InsertOneAsync(quiz);
        _logger.LogInformation("Created quiz {QuizId} for user {UserId}", quiz.Id, userId);

        return MapToResponse(quiz);
    }

    public override async Task<GetQuizzesResponse> GetQuizzes(GetQuizzesRequest request, ServerCallContext context)
    {
        var userId = await GetUserIdFromToken(context);
        
        // Sort by MongoId descending to get latest, then apply limit if requested
        IFindFluent<QuizEntity, QuizEntity> query = _quizzes.Find(x => x.UserId == userId).SortByDescending(x => x.MongoId);
        
        if (request.Limit > 0)
        {
            query = query.Limit(request.Limit);
        }

        var quizzes = await query.ToListAsync();

        var response = new GetQuizzesResponse();
        response.Quizzes.AddRange(quizzes.Select(MapToQuiz));
        return response;
    }

    public override async Task<QuizResponse> GetQuiz(GetQuizRequest request, ServerCallContext context)
    {
        var userId = await GetUserIdFromToken(context);
        var quiz = await _quizzes.Find(x => x.Id == request.QuizId).FirstOrDefaultAsync();

        if (quiz == null)
        {
            throw new RpcException(new Status(StatusCode.NotFound, "Quiz not found"));
        }

        return MapToResponse(quiz);
    }

    public override async Task<DeleteQuizResponse> DeleteQuiz(DeleteQuizRequest request, ServerCallContext context)
    {
        var userId = await GetUserIdFromToken(context);
        
        var result = await _quizzes.DeleteOneAsync(x => x.Id == request.QuizId && x.UserId == userId);

        if (result.DeletedCount == 0)
        {
             return new DeleteQuizResponse { Success = false, Message = "Quiz not found or unauthorized" };
        }

        _logger.LogInformation("Deleted quiz {QuizId} for user {UserId}", request.QuizId, userId);
        return new DeleteQuizResponse { Success = true, Message = "Quiz deleted successfully" };
    }

    public override async Task<GetSummarizedDocumentsResponse> GetSummarizedDocuments(GetSummarizedDocumentsRequest request, ServerCallContext context)
    {
        var userId = await GetUserIdFromToken(context);
        
        IFindFluent<SummarizedDocument, SummarizedDocument> query = _summarizedDocs.Find(x => x.UserId == userId).SortByDescending(x => x.CreatedAt);

        if (request.Limit > 0)
        {
            query = query.Limit(request.Limit);
        }

        var docs = await query.ToListAsync();

        var response = new GetSummarizedDocumentsResponse();
        response.Documents.AddRange(docs.Select(d => new SummarizedDocumentDto
        {
            Id = d.Id,
            Url = d.Url,
            Content = d.Content,
            CreatedAt = d.CreatedAt.ToString("O") // ISO 8601
        }));

        return response;
    }

    public override async Task<GenerateUuidResponse> GenerateUuid(GenerateUuidRequest request, ServerCallContext context)
    {
        // 1. Hash content to generate/find UUID
        string uuid = ComputeSha256Hash(request.Url + request.DocContent);
        
        // Get User ID
        var userId = await GetUserIdFromToken(context);
        _logger.LogInformation("GenerateUuid called. URL: {Url}, UUID: {Uuid}, UserId: {UserId}", request.Url, uuid, userId);

        try
        {
            using (var scope = _scopeFactory.CreateScope())
            {
                var dbContext = scope.ServiceProvider.GetRequiredService<UserDbContext>();
                
                // 2. Check if exists
                var existingMetadata = await dbContext.SummarizedDocumentMetadatas
                    .FirstOrDefaultAsync(m => m.Uuid == uuid);

                if (existingMetadata != null)
                {
                    // Already processing or done
                    _logger.LogInformation("UUID {Uuid} already exists. Returning existing.", uuid);
                    return new GenerateUuidResponse { Uuid = uuid };
                }

                // 3. New entry - Create Metadata with State=False
                var metadata = new SummarizedDocumentMetadata
                {
                    Uuid = uuid,
                    State = false
                };
                dbContext.SummarizedDocumentMetadatas.Add(metadata);
                await dbContext.SaveChangesAsync();
                _logger.LogInformation("Created new metadata for UUID {Uuid}.", uuid);

                // 4. Trigger Background Processing
                _ = Task.Run(() => SummarizeDoc(uuid, request.Url, request.DocContent, userId));
            }

            return new GenerateUuidResponse { Uuid = uuid };
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Error in GenerateUuid for UUID {Uuid}", uuid);
            throw new RpcException(new Status(StatusCode.Internal, $"Internal server error: {ex.Message}"));
        }
    }

    public override async Task<CheckPollResponse> CheckPoll(CheckPollRequest request, ServerCallContext context)
    {
        // 1. Get User ID (Optional)
        // Note: For polling, we might not strictly need userId if UUID is unique enough, 
        // but normally we should check ownership. For now, trusting UUID.
        // Reduced to Debug to avoid spamming logs during polling
        _logger.LogDebug("CheckPoll called. UUID: {Uuid}", request.Uuid);
        
        try
        {
            using (var scope = _scopeFactory.CreateScope())
            {
                var dbContext = scope.ServiceProvider.GetRequiredService<UserDbContext>();
                
                // 2. Check metadata status
                var metadata = await dbContext.SummarizedDocumentMetadatas
                    .FirstOrDefaultAsync(m => m.Uuid == request.Uuid);

                if (metadata == null)
                {
                    _logger.LogWarning("CheckPoll: Summary task not found for UUID {Uuid}", request.Uuid);
                    throw new RpcException(new Status(StatusCode.NotFound, "Summary task not found"));
                }

                if (!metadata.State)
                {
                    // Still processing
                    return new CheckPollResponse { IsReady = false };
                }

                // 3. Status is True -> Fetch Document from Mongo
                try 
                {
                    var doc = await _summarizedDocs.Find(d => d.Id == metadata.DocId).FirstOrDefaultAsync();
                    
                    if (doc == null)
                    {
                        // Metadata says done, but doc missing? Error state.
                         _logger.LogError("Metadata true but Doc missing for UUID {Uuid}, DocId {DocId}", request.Uuid, metadata.DocId);
                        throw new RpcException(new Status(StatusCode.Internal, "Document data missing"));
                    }

                    _logger.LogInformation("CheckPoll: Returning result for UUID {Uuid}", request.Uuid);
                    return new CheckPollResponse 
                    { 
                        IsReady = true,
                        DocumentContent = doc.Content
                    };
                }
                catch (FormatException ex)
                {
                     _logger.LogError(ex, "CheckPoll: Invalid Document ID format for UUID {Uuid}", request.Uuid);
                     throw new RpcException(new Status(StatusCode.Internal, "Invalid Document ID format"));
                }
            }
        }
        catch (RpcException)
        {
            throw;
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Error in CheckPoll for UUID {Uuid}", request.Uuid);
            throw new RpcException(new Status(StatusCode.Internal, $"Internal server error: {ex.Message}"));
        }
    }

    private async Task SummarizeDoc(string uuid, string url, string content, string? userId)
    {
        try 
        {
            _logger.LogInformation("Starting summarization for UUID {Uuid} (User: {UserId})", uuid, userId);

            // 1. Call LLM Service
            string summary = await CallLlmService(content);

            // 2. Save to Mongo
            var doc = new SummarizedDocument
            {
                Content = summary,
                Url = url,
                UserId = userId,
                // Ensure dates are set
                CreatedAt = DateTime.UtcNow,
                LastUpdated = DateTime.UtcNow
            };
            await _summarizedDocs.InsertOneAsync(doc);

            // 3. Update SQL
            using (var scope = _scopeFactory.CreateScope())
            {
                var dbContext = scope.ServiceProvider.GetRequiredService<UserDbContext>();
                var metadata = await dbContext.SummarizedDocumentMetadatas.FirstOrDefaultAsync(m => m.Uuid == uuid);
                if (metadata != null)
                {
                    metadata.State = true;
                    metadata.DocId = doc.Id;
                    metadata.UpdatedAt = DateTime.UtcNow;
                    await dbContext.SaveChangesAsync();
                }
            }
            
            _logger.LogInformation("Completed summarization for UUID {Uuid}", uuid);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Error summarizing document for UUID {Uuid}", uuid);
            // Verify if we should update state to failure or retry? 
            // For now, it stays false and poll will continue until timeout or custom handling.
        }
    }

    private async Task<string> CallLlmService(string content)
    {
        try 
        {
            _logger.LogInformation("Attempting to call LLM Service via HTTP...");
            var client = _httpClientFactory.CreateClient("LLMService");

            // 1. Submit Task
            var payload = new { prompt_type = "summary", content = content };
            var jsonContent = new StringContent(JsonSerializer.Serialize(payload), Encoding.UTF8, "application/json");
            
            // Note: client base address ends in /api/, so we post to "generate"
            var response = await client.PostAsync("generate", jsonContent);
            
            if (!response.IsSuccessStatusCode)
            {
                var error = await response.Content.ReadAsStringAsync();
                throw new Exception($"LLM Submission Failed: {response.StatusCode} - {error}");
            }

            var initialResponse = await response.Content.ReadAsStringAsync();
            var jsonDoc = JsonDocument.Parse(initialResponse);
            
            // Check if we got a task_id (Async) or direct result (Sync - unlikely but possible)
            if (jsonDoc.RootElement.TryGetProperty("task_id", out var taskIdElement))
            {
                string taskId = taskIdElement.GetString();
                _logger.LogInformation("Task submitted successfully. Task ID: {TaskId}. Starting polling...", taskId);
                
                return await PollForCompletion(client, taskId);
            }
            
            // Fallback: If it returned content directly (legacy/sync mode)
            return initialResponse; 
        } 
        catch (Exception ex)
        {
             _logger.LogWarning(ex, "LLM Service unavailable: {Message}. Returning mock summary.", ex.Message);
             return $"[Mock Summary] Failed to reach LLM: {ex.Message}.";
        }
    }

    private async Task<string> PollForCompletion(HttpClient client, string taskId)
    {
        int maxRetries = 30; // 30 * 2 = 60 seconds (1 minute)
        int delay = 2000;

        for (int i = 0; i < maxRetries; i++)
        {
            try
            {
                var statusResponse = await client.GetAsync($"status?task_id={taskId}");
                if (statusResponse.IsSuccessStatusCode)
                {
                    var statusJson = await statusResponse.Content.ReadAsStringAsync();
                    
                    using var doc = JsonDocument.Parse(statusJson);
                    var root = doc.RootElement;
                    
                    // Check for 'status' OR 'Status'
                    string? status = null;
                    if (root.TryGetProperty("status", out var statusProp))
                    {
                        status = statusProp.GetString();
                    }
                    else if (root.TryGetProperty("Status", out var StatusProp))
                    {
                        status = StatusProp.GetString();
                    }

                    if (status != null)
                    {
                        // Case-insensitive check
                        if (string.Equals(status, "completed", StringComparison.OrdinalIgnoreCase))
                        {
                            // Check 'LLMResponse' first (likely PascalCase from Azure)
                            if (root.TryGetProperty("LLMResponse", out var summaryProp) || 
                                root.TryGetProperty("llmResponse", out summaryProp) ||
                                root.TryGetProperty("llm_response", out summaryProp))
                            {
                                return summaryProp.GetString();
                            }
                            
                            // Fallback if LLMResponse is missing but status is completed
                            _logger.LogWarning("Status completed but LLMResponse missing. Full JSON: {Json}", statusJson);
                            return "Error: Summary completed but content is missing.";
                        }
                        
                        if (string.Equals(status, "failed", StringComparison.OrdinalIgnoreCase))
                        {
                            string error = "Unknown error";
                            if (root.TryGetProperty("error", out var errProp) || root.TryGetProperty("Error", out errProp))
                            {
                                error = errProp.GetString();
                            }
                            throw new Exception($"LLM Task Failed: {error}");
                        }
                    }
                    else 
                    {
                        _logger.LogWarning("Poll valid JSON but missing 'status' property: {Json}", statusJson);
                    }
                }
            }
            catch (Exception ex)
            {
                _logger.LogWarning("Polling error (attempt {Attempt}): {Message}", i + 1, ex.Message);
                // Continue polling even on transient network errors
            }

            await Task.Delay(delay);
        }

        throw new Exception("LLM Task Timed Out after 5 minutes");
    }

    // ==================== QUIZ FROM PAGE FLOW ====================

    public override async Task<GenerateQuizFromPageResponse> GenerateQuizFromPage(GenerateQuizFromPageRequest request, ServerCallContext context)
    {
        // Use a different prefix so quiz UUIDs don't collide with summary UUIDs
        string uuid = ComputeSha256Hash("quiz:" + request.Url + request.DocContent);
        
        var userId = await GetUserIdFromToken(context);
        _logger.LogInformation("GenerateQuizFromPage called. URL: {Url}, UUID: {Uuid}, UserId: {UserId}", request.Url, uuid, userId);

        try
        {
            using (var scope = _scopeFactory.CreateScope())
            {
                var dbContext = scope.ServiceProvider.GetRequiredService<UserDbContext>();
                
                var existingMetadata = await dbContext.QuizGenerationMetadatas
                    .FirstOrDefaultAsync(m => m.Uuid == uuid);

                if (existingMetadata != null)
                {
                    _logger.LogInformation("Quiz UUID {Uuid} already exists. Returning existing.", uuid);
                    return new GenerateQuizFromPageResponse { Uuid = uuid };
                }

                var metadata = new Models.QuizGenerationMetadata
                {
                    Uuid = uuid,
                    State = false
                };
                dbContext.QuizGenerationMetadatas.Add(metadata);
                await dbContext.SaveChangesAsync();
                _logger.LogInformation("Created new quiz metadata for UUID {Uuid}.", uuid);

                // Fire-and-forget background processing
                _ = Task.Run(() => GenerateQuizDoc(uuid, request.Url, request.DocContent, userId));
            }

            return new GenerateQuizFromPageResponse { Uuid = uuid };
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Error in GenerateQuizFromPage for UUID {Uuid}", uuid);
            throw new RpcException(new Status(StatusCode.Internal, $"Internal server error: {ex.Message}"));
        }
    }

    public override async Task<CheckQuizPollResponse> CheckQuizPoll(CheckQuizPollRequest request, ServerCallContext context)
    {
        _logger.LogDebug("CheckQuizPoll called. UUID: {Uuid}", request.Uuid);

        try
        {
            using (var scope = _scopeFactory.CreateScope())
            {
                var dbContext = scope.ServiceProvider.GetRequiredService<UserDbContext>();
                
                var metadata = await dbContext.QuizGenerationMetadatas
                    .FirstOrDefaultAsync(m => m.Uuid == request.Uuid);

                if (metadata == null)
                {
                    _logger.LogWarning("CheckQuizPoll: Quiz task not found for UUID {Uuid}", request.Uuid);
                    throw new RpcException(new Status(StatusCode.NotFound, "Quiz generation task not found"));
                }

                if (!metadata.State)
                {
                    return new CheckQuizPollResponse { IsReady = false };
                }

                _logger.LogInformation("CheckQuizPoll: Quiz ready for UUID {Uuid}, QuizId: {QuizId}", request.Uuid, metadata.QuizId);
                return new CheckQuizPollResponse
                {
                    IsReady = true,
                    QuizId = metadata.QuizId ?? ""
                };
            }
        }
        catch (RpcException)
        {
            throw;
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Error in CheckQuizPoll for UUID {Uuid}", request.Uuid);
            throw new RpcException(new Status(StatusCode.Internal, $"Internal server error: {ex.Message}"));
        }
    }

    private async Task GenerateQuizDoc(string uuid, string url, string content, string? userId)
    {
        try
        {
            _logger.LogInformation("Starting quiz generation for UUID {Uuid} (User: {UserId})", uuid, userId);

            // 1. Call LLM Service with prompt_type "quiz"
            string quizJson = await CallLlmServiceForQuiz(content);

            // 2. Parse LLM response into quiz entity
            var quizData = JsonSerializer.Deserialize<LlmQuizResponse>(quizJson, new JsonSerializerOptions
            {
                PropertyNameCaseInsensitive = true
            });

            if (quizData == null)
            {
                throw new Exception("Failed to parse quiz JSON from LLM response");
            }

            // 3. Save quiz to Mongo using existing quiz collection
            var quizEntity = new QuizEntity
            {
                Id = Guid.NewGuid().ToString(),
                UserId = userId ?? "anonymous",
                Title = quizData.Title ?? $"Quiz from {url}",
                Questions = quizData.Questions?.Select(q => new QuestionEntity
                {
                    Text = q.Question,
                    Choices = q.Options?.ToList() ?? new List<string>(),
                    CorrectAnswerIndex = q.CorrectIndex
                }).ToList() ?? new List<QuestionEntity>()
            };

            await _quizzes.InsertOneAsync(quizEntity);
            _logger.LogInformation("Saved generated quiz {QuizId} for UUID {Uuid}", quizEntity.Id, uuid);

            // 4. Update SQL metadata
            using (var scope = _scopeFactory.CreateScope())
            {
                var dbContext = scope.ServiceProvider.GetRequiredService<UserDbContext>();
                var metadata = await dbContext.QuizGenerationMetadatas.FirstOrDefaultAsync(m => m.Uuid == uuid);
                if (metadata != null)
                {
                    metadata.State = true;
                    metadata.QuizId = quizEntity.Id;
                    metadata.UpdatedAt = DateTime.UtcNow;
                    await dbContext.SaveChangesAsync();
                }
            }

            _logger.LogInformation("Completed quiz generation for UUID {Uuid}", uuid);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Error generating quiz for UUID {Uuid}", uuid);
        }
    }

    private async Task<string> CallLlmServiceForQuiz(string content)
    {
        try
        {
            _logger.LogInformation("Calling LLM Service for quiz generation...");
            var client = _httpClientFactory.CreateClient("LLMService");

            var payload = new { prompt_type = "quiz", content = content };
            var jsonContent = new StringContent(JsonSerializer.Serialize(payload), Encoding.UTF8, "application/json");

            var response = await client.PostAsync("generate", jsonContent);

            if (!response.IsSuccessStatusCode)
            {
                var error = await response.Content.ReadAsStringAsync();
                throw new Exception($"LLM Submission Failed: {response.StatusCode} - {error}");
            }

            var initialResponse = await response.Content.ReadAsStringAsync();
            var jsonDoc = JsonDocument.Parse(initialResponse);

            if (jsonDoc.RootElement.TryGetProperty("task_id", out var taskIdElement))
            {
                string taskId = taskIdElement.GetString();
                _logger.LogInformation("Quiz task submitted. Task ID: {TaskId}. Polling...", taskId);
                return await PollForCompletion(client, taskId);
            }

            return initialResponse;
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "LLM Service unavailable for quiz: {Message}", ex.Message);
            throw;
        }
    }

    // ==================== END QUIZ FROM PAGE FLOW ====================

    private static string ComputeSha256Hash(string rawData)
    {
        // Create a SHA256   
        using (SHA256 sha256Hash = SHA256.Create())
        {
            // ComputeHash - returns byte array  
            byte[] bytes = sha256Hash.ComputeHash(Encoding.UTF8.GetBytes(rawData));

            // Convert byte array to a string   
            StringBuilder builder = new StringBuilder();
            for (int i = 0; i < bytes.Length; i++)
            {
                builder.Append(bytes[i].ToString("x2"));
            }
            return builder.ToString();
        }
    }

    private async Task<string?> GetUserIdFromToken(ServerCallContext context)
    {
        // Extract Authorization header
        var authHeader = context.RequestHeaders.FirstOrDefault(h => h.Key == "authorization")?.Value;
        if (string.IsNullOrEmpty(authHeader) || !authHeader.StartsWith("Bearer "))
        {
            // Allow anonymous access for the extension
            return null; 
        }

        var jwt = authHeader.Substring("Bearer ".Length).Trim();
        
        if (jwt == "dummy_token") return null; // Temporary test bypass

        var metadata = new Metadata
        {
            { "Authorization", $"Bearer {jwt}" }
        };

        try 
        {
            var response = await _oauthClient.GetIdFromJwtTokenAsync(new GetIdRequest(), metadata);
            return response.UserId;
        }
        catch (RpcException ex)
        {
            _logger.LogWarning("Failed to validate token: {Detail}. Proceeding as anonymous.", ex.Status.Detail);
            return null;
        }
    }

    private static QuizResponse MapToResponse(QuizEntity quiz)
    {
        var response = new QuizResponse
        {
            Id = quiz.Id,
            UserId = quiz.UserId,
            Title = quiz.Title
        };

        response.Questions.AddRange(quiz.Questions.Select(q => new Question
        {
            Text = q.Text,
            Choices = { q.Choices },
            CorrectAnswerIndex = q.CorrectAnswerIndex
        }));

        return response;
    }

    private static Quiz MapToQuiz(QuizEntity quiz)
    {
        var response = new Quiz
        {
            Id = quiz.Id,
            UserId = quiz.UserId,
            Title = quiz.Title
        };

        response.Questions.AddRange(quiz.Questions.Select(q => new Question
        {
            Text = q.Text,
            Choices = { q.Choices },
            CorrectAnswerIndex = q.CorrectAnswerIndex
        }));

        return response;
    }

    // ==========================================
    // TASK PRIORITIZATION
    // ==========================================

    public override async Task<PrioritizeAssignmentsResponse> PrioritizeAssignments(PrioritizeAssignmentsRequest request, ServerCallContext context)
    {
        var userId = await GetUserIdFromToken(context);
        
        // Generate a UUID based on the string contents of the assignments
        var rawContent = string.Join("|", request.Assignments.Select(a => $"{a.Id}:{a.DueAt}:{a.PointsPossible}"));
        var hashBytes = SHA256.HashData(Encoding.UTF8.GetBytes(rawContent));
        var uuid = "prio:" + BitConverter.ToString(hashBytes).Replace("-", "").ToLower();

        _logger.LogInformation("PrioritizeAssignments called for user {UserId}. Generated UUID: {Uuid}", userId, uuid);

        using (var scope = _scopeFactory.CreateScope())
        {
            var dbContext = scope.ServiceProvider.GetRequiredService<UserDbContext>();
            var existingTracking = await dbContext.TaskPrioritizationMetadatas.FirstOrDefaultAsync(m => m.Uuid == uuid);

            if (existingTracking == null)
            {
                var tracking = new TaskPrioritizationMetadata
                {
                    Uuid = uuid,
                    State = false
                };
                dbContext.TaskPrioritizationMetadatas.Add(tracking);
                await dbContext.SaveChangesAsync();

                // Fire and forget the background processing
                _ = Task.Run(() => ProcessTaskPrioritization(uuid, userId, request.Assignments.ToList()));
            }
        }

        return new PrioritizeAssignmentsResponse { Uuid = uuid };
    }

    public override async Task<CheckPrioritizationPollResponse> CheckPrioritizationPoll(CheckPrioritizationPollRequest request, ServerCallContext context)
    {
        using var scope = _scopeFactory.CreateScope();
        var dbContext = scope.ServiceProvider.GetRequiredService<UserDbContext>();

        var metadata = await dbContext.TaskPrioritizationMetadatas.FirstOrDefaultAsync(m => m.Uuid == request.Uuid);
        if (metadata == null)
        {
            throw new RpcException(new Status(StatusCode.NotFound, "UUID not found"));
        }

        if (!metadata.State)
        {
            return new CheckPrioritizationPollResponse { IsReady = false, JsonContent = "" };
        }

        // Processing is complete. Let's fetch the actual data from MongoDB.
        var prioritizedList = await _prioritizedTasks.Find(t => t.TaskListId == metadata.TaskListId).FirstOrDefaultAsync();
        if (prioritizedList == null)
        {
             _logger.LogWarning("TaskPrioritization state was true, but Mongo document missing for {Uuid}", request.Uuid);
             throw new RpcException(new Status(StatusCode.Internal, "Prioritized list not found in database"));
        }

        return new CheckPrioritizationPollResponse 
        { 
            IsReady = true, 
            JsonContent = JsonSerializer.Serialize(prioritizedList)
        };
    }

    private async Task ProcessTaskPrioritization(string uuid, string userId, List<AssignmentInput> inputAssignments)
    {
        try
        {
            _logger.LogInformation("Starting ProcessTaskPrioritization for UUID: {Uuid}. Processing {Count} assignments as a JSON batch.", uuid, inputAssignments.Count);
            
            var prioritizedAssignments = new List<PrioritizedAssignmentEntity>();

            // 1. Map assignments to a minimal anonymous object to send to the LLM
            var assignmentsForLlm = inputAssignments.Select(a => new {
                id = a.Id,
                name = a.Name,
                description = a.Description,
                due_date = a.DueAt,
                points = a.PointsPossible
            }).ToList();

            // 2. Serialize to a JSON array string
            var jsonPayload = JsonSerializer.Serialize(assignmentsForLlm, new JsonSerializerOptions { WriteIndented = true });

            // 3. Call LLM once with the JSON payload
            var llmRespJson = await CallLlmServiceForPrioritization(jsonPayload);
            
            // 4. Parse the array response
            var llmScores = new Dictionary<string, ScoredAssignmentResponse>();
            if (!string.IsNullOrEmpty(llmRespJson))
            {
                try 
                {
                    // Clean the response just in case the LLM wrapped it in markdown code blocks
                    llmRespJson = llmRespJson.Trim();
                    if (llmRespJson.StartsWith("```json")) llmRespJson = llmRespJson.Substring(7);
                    if (llmRespJson.StartsWith("```")) llmRespJson = llmRespJson.Substring(3);
                    if (llmRespJson.EndsWith("```")) llmRespJson = llmRespJson.Substring(0, llmRespJson.Length - 3);
                    llmRespJson = llmRespJson.Trim();

                    var parsedWrapper = JsonSerializer.Deserialize<LlmPrioritizationWrapper>(llmRespJson, new JsonSerializerOptions { PropertyNameCaseInsensitive = true });
                    if (parsedWrapper?.res != null)
                    {
                        foreach (var item in parsedWrapper.res)
                        {
                            if (!string.IsNullOrEmpty(item.assignmentId))
                            {
                                llmScores[item.assignmentId] = item;
                            }
                        }
                    }
                }
                catch (Exception ex)
                {
                    _logger.LogWarning("Failed to parse LLM batch prioritization response. Exception: {Error}. Raw Response: {Raw}", ex.Message, llmRespJson);
                }
            }

            // 5. Map the scores back to the actual assignment entities
            foreach (var assignment in inputAssignments)
            {
                int score = 0;
                string reason = "Unknown";

                if (llmScores.TryGetValue(assignment.Id, out var llmScore))
                {
                    score = llmScore.score;
                    reason = llmScore.explanation ?? "Unknown";
                }

                prioritizedAssignments.Add(new PrioritizedAssignmentEntity
                {
                    Id = assignment.Id,
                    Name = assignment.Name,
                    CourseId = assignment.CourseId,
                    Description = assignment.Description,
                    DueAt = string.IsNullOrEmpty(assignment.DueAt) ? null : DateTime.Parse(assignment.DueAt),
                    PointsPossible = assignment.PointsPossible,
                    Score = score,
                    Reason = reason
                });
            }

            // Sort assignments by score descending
            prioritizedAssignments = prioritizedAssignments.OrderByDescending(a => a.Score).ToList();

            var taskListId = Guid.NewGuid().ToString();
            var taskEntity = new PrioritizedTaskEntity
            {
                TaskListId = taskListId,
                UserId = userId,
                Assignments = prioritizedAssignments
            };

            // Save to Mongo
            await _prioritizedTasks.InsertOneAsync(taskEntity);
            _logger.LogInformation("Saved PrioritizedTaskEntity to database for UUID: {Uuid}. TaskListId: {TaskListId}", uuid, taskListId);

            // Update SQL tracking state
            using var scope = _scopeFactory.CreateScope();
            var dbContext = scope.ServiceProvider.GetRequiredService<UserDbContext>();
            
            var metadata = await dbContext.TaskPrioritizationMetadatas.FirstOrDefaultAsync(m => m.Uuid == uuid);
            if (metadata != null)
            {
                metadata.State = true;
                metadata.TaskListId = taskListId;
                metadata.UpdatedAt = DateTime.UtcNow;
                await dbContext.SaveChangesAsync();
                _logger.LogInformation("Updated SQL state for UUID: {Uuid}", uuid);
            }
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Error processing task prioritization for UUID: {Uuid}", uuid);
        }
    }

    private async Task<string?> CallLlmServiceForPrioritization(string assignmentContent)
    {
        using var client = _httpClientFactory.CreateClient("LLMService");
        
        var requestPayload = new
        {
            prompt_type = "prioritization_score",
            content = assignmentContent
        };

        var contentStr = new StringContent(JsonSerializer.Serialize(requestPayload), Encoding.UTF8, "application/json");

        try
        {
            _logger.LogInformation("Sending request to LLM Service trigger for prioritization_score.");
            var triggerResponse = await client.PostAsync("generate", contentStr);
            triggerResponse.EnsureSuccessStatusCode();

            var triggerResponseString = await triggerResponse.Content.ReadAsStringAsync();
            var triggerJson = JsonSerializer.Deserialize<JsonElement>(triggerResponseString);

            if (triggerJson.TryGetProperty("task_id", out var taskIdElement))
            {
                var taskId = taskIdElement.GetString();
                _logger.LogInformation("LLM process triggered. Task ID: {TaskId}. Beginning polling.", taskId);

                // Reusing PollForCompletion 
                var resultJson = await PollForCompletion(client, taskId);
                
                // For 'prioritization_score', the LLM service might return plain text or JSON. 
                // We'll trust our ProcessTaskPrioritization block to try and parse it as LlmPriorityResponse JSON.
                return resultJson;
            }
            else
            {
                _logger.LogError("LLM Service did not return a task_id.");
                return null;
            }
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "HTTP request to LLM service failed for prioritization_score.");
            return null;
        }
    }
}

public class QuizEntity
{
    [BsonId]
    [BsonRepresentation(BsonType.ObjectId)]
    public string MongoId { get; set; }

    public string Id { get; set; }
    public string UserId { get; set; }
    public string Title { get; set; }
    public List<QuestionEntity> Questions { get; set; } = new();
}

public class QuestionEntity
{
    public string Text { get; set; }
    public List<string> Choices { get; set; } = new();
    public int CorrectAnswerIndex { get; set; }
}

// DTOs for deserializing the LLM quiz JSON response
// Maps to Pydantic Quiz/Question models in AzureDeployment/endpoint.py
public class LlmQuizResponse
{
    public string Id { get; set; }
    public string Title { get; set; }
    public List<LlmQuestionResponse> Questions { get; set; }
}

public class LlmQuestionResponse
{
    public string Question { get; set; }
    public List<string> Options { get; set; }
    public int CorrectIndex { get; set; }
}

public class PrioritizedTaskEntity
{
    [BsonId]
    [BsonRepresentation(BsonType.ObjectId)]
    public string MongoId { get; set; }

    public string TaskListId { get; set; }
    public string UserId { get; set; }
    public List<PrioritizedAssignmentEntity> Assignments { get; set; } = new();
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}

public class PrioritizedAssignmentEntity
{
    public string Id { get; set; }
    public string Name { get; set; }
    public string CourseId { get; set; }
    public string Description { get; set; }
    public DateTime? DueAt { get; set; }
    public double PointsPossible { get; set; }
    
    // The score given by the LLM
    public int Score { get; set; }
    // The rationale from the LLM for the score
    public string Reason { get; set; }
}

// Map the LLM's raw JSON response
public class LlmPrioritizationWrapper
{
    public List<ScoredAssignmentResponse> res { get; set; } = new();
}

public class ScoredAssignmentResponse
{
    public string assignmentId { get; set; } = string.Empty;
    public int score { get; set; }
    public string explanation { get; set; } = string.Empty;
}
