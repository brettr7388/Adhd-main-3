using Grpc.Core;
using Microsoft.AspNetCore.Mvc;
using GatewayService.Protos;
using GrpcCanvas;

namespace GatewayService.Controllers;

[ApiController]
[Route("user")]
public sealed class UserController : ControllerBase
{
    private readonly UserService.UserServiceClient _userClient;
    private readonly Canvas.CanvasClient _canvasClient;
    private readonly ILogger<UserController> _logger;

    public UserController(
        UserService.UserServiceClient userClient, 
        Canvas.CanvasClient canvasClient,
        ILogger<UserController> logger)
    {
        _userClient = userClient;
        _canvasClient = canvasClient;
        _logger = logger;
    }

    [HttpPost("createquiz")]
    public async Task<IActionResult> CreateQuiz([FromBody] GatewayService.DTOs.CreateQuizDto requestDto)
    {
        _logger.LogInformation("Received request: CreateQuiz. Title: {Title}", requestDto.Title);
        try
        {
            var grpcRequest = new CreateQuizRequest
            {
                Title = requestDto.Title
            };

            foreach (var q in requestDto.Questions)
            {
                var question = new Question
                {
                    Text = q.Text,
                    CorrectAnswerIndex = q.CorrectAnswerIndex
                };
                question.Choices.AddRange(q.Choices);
                grpcRequest.Questions.Add(question);
            }

            var headers = GetAuthHeaders();
            var reply = await _userClient.CreateQuizAsync(grpcRequest, headers);
            _logger.LogInformation("CreateQuiz successful. Response ID: {Id}", reply.Id);
            return Ok(reply);
        }
        catch (RpcException ex)
        {
            _logger.LogError(ex, "gRPC error in CreateQuiz. Status: {Status}, Detail: {Detail}", ex.Status.StatusCode, ex.Status.Detail);
            return base.StatusCode((int)HttpStatusCodeFromGrpc(ex.StatusCode), ex.Status.Detail);
        }
    }

    [HttpGet("quiz")]
    public async Task<IActionResult> GetQuizzes([FromQuery] int limit = 0)
    {
        _logger.LogInformation("Received request: GetQuizzes. Limit: {Limit}", limit);
        try
        {
            var headers = GetAuthHeaders();
            var reply = await _userClient.GetQuizzesAsync(new GetQuizzesRequest { Limit = limit }, headers);
            _logger.LogInformation("GetQuizzes successful. Count: {Count}", reply.Quizzes.Count);
            return Ok(reply.Quizzes);
        }
        catch (RpcException ex)
        {
            _logger.LogError(ex, "gRPC error in GetQuizzes. Status: {Status}, Detail: {Detail}", ex.Status.StatusCode, ex.Status.Detail);
            return base.StatusCode((int)HttpStatusCodeFromGrpc(ex.StatusCode), ex.Status.Detail);
        }
    }

    [HttpGet("quiz/{id}")]
    public async Task<IActionResult> GetQuiz(string id)
    {
        _logger.LogInformation("Received request: GetQuiz. ID: {Id}", id);
        try
        {
            var headers = GetAuthHeaders();
            var reply = await _userClient.GetQuizAsync(new GetQuizRequest { QuizId = id }, headers);
            _logger.LogInformation("GetQuiz successful. ID: {Id}", reply.Id);
            return Ok(reply);
        }
        catch (RpcException ex)
        {
             _logger.LogError(ex, "gRPC error in GetQuiz. Status: {Status}, Detail: {Detail}", ex.Status.StatusCode, ex.Status.Detail);
            return base.StatusCode((int)HttpStatusCodeFromGrpc(ex.StatusCode), ex.Status.Detail);
        }
    }

    [HttpDelete("quiz/{id}")]
    public async Task<IActionResult> DeleteQuiz(string id)
    {
        _logger.LogInformation("Received request: DeleteQuiz. ID: {Id}", id);
        try
        {
            var headers = GetAuthHeaders();
            var reply = await _userClient.DeleteQuizAsync(new DeleteQuizRequest { QuizId = id }, headers);
            
            if (reply.Success)
            {
                _logger.LogInformation("DeleteQuiz successful. ID: {Id}", id);
                return Ok(new { message = reply.Message });
            }
            else
            {
                _logger.LogWarning("DeleteQuiz failed. ID: {Id}, Message: {Message}", id, reply.Message);
                return NotFound(new { message = reply.Message });
            }
        }
        catch (RpcException ex)
        {
             _logger.LogError(ex, "gRPC error in DeleteQuiz. Status: {Status}, Detail: {Detail}", ex.Status.StatusCode, ex.Status.Detail);
             return base.StatusCode((int)HttpStatusCodeFromGrpc(ex.StatusCode), ex.Status.Detail);
        }
    }

    [HttpPost("summarize")]
    public async Task<IActionResult> SummarizeDocument([FromBody] SummarizeRequestDto request)
    {
        _logger.LogInformation("Received request: SummarizeDocument. URL: {Url}", request.Url);
        try 
        {
            var grpcRequest = new GenerateUuidRequest 
            { 
                Url = request.Url, 
                DocContent = request.DocContent 
            };

            var headers = GetAuthHeaders();
            var response = await _userClient.GenerateUuidAsync(grpcRequest, headers);
            
            _logger.LogInformation("SummarizeDocument started. UUID: {Uuid}", response.Uuid);
            return Ok(new SummarizeResponseDto { Uuid = response.Uuid });
        }
        catch (RpcException ex)
        {
            _logger.LogError(ex, "gRPC error in SummarizeDocument. Status: {Status}, Detail: {Detail}", ex.Status.StatusCode, ex.Status.Detail);
            return base.StatusCode((int)HttpStatusCodeFromGrpc(ex.StatusCode), ex.Status.Detail);
        }
    }

    [HttpGet("summarize")]
    public async Task<IActionResult> GetSummarizedDocuments([FromQuery] int limit = 0)
    {
        _logger.LogInformation("Received request: GetSummarizedDocuments. Limit: {Limit}", limit);
        try
        {
            var headers = GetAuthHeaders();
            var response = await _userClient.GetSummarizedDocumentsAsync(new GetSummarizedDocumentsRequest { Limit = limit }, headers);
            
            _logger.LogInformation("GetSummarizedDocuments successful. Count: {Count}", response.Documents.Count);
            return Ok(response.Documents);
        }
        catch (RpcException ex)
        {
             _logger.LogError(ex, "gRPC error in GetSummarizedDocuments. Status: {Status}, Detail: {Detail}", ex.Status.StatusCode, ex.Status.Detail);
             return base.StatusCode((int)HttpStatusCodeFromGrpc(ex.StatusCode), ex.Status.Detail);
        }
    }

    [HttpGet("summarize/{uuid}")]
    public async Task<IActionResult> CheckPoll(string uuid)
    {
        // Reduced log level to Debug for poll to tackle noise, or keep Info if debugging this specific issue
        _logger.LogInformation("Received request: CheckPoll. UUID: {Uuid}", uuid);
        try
        {
            var headers = GetAuthHeaders();
            var response = await _userClient.CheckPollAsync(new CheckPollRequest { Uuid = uuid }, headers);
            
            _logger.LogInformation("CheckPoll successful. UUID: {Uuid}, IsReady: {IsReady}", uuid, response.IsReady);
            return Ok(new PollResponseDto 
            { 
                IsReady = response.IsReady, 
                DocumentContent = response.DocumentContent 
            });
        }
        catch (RpcException ex)
        {
             _logger.LogError(ex, "gRPC error in CheckPoll. Status: {Status}, Detail: {Detail}", ex.Status.StatusCode, ex.Status.Detail);
             return base.StatusCode((int)HttpStatusCodeFromGrpc(ex.StatusCode), ex.Status.Detail);
        }
    }

    [HttpPost("generatequiz")]
    public async Task<IActionResult> GenerateQuizFromPage([FromBody] GenerateQuizRequestDto request)
    {
        _logger.LogInformation("Received request: GenerateQuizFromPage. URL: {Url}", request.Url);
        try 
        {
            var grpcRequest = new GenerateQuizFromPageRequest 
            { 
                Url = request.Url, 
                DocContent = request.DocContent 
            };

            var headers = GetAuthHeaders();
            var response = await _userClient.GenerateQuizFromPageAsync(grpcRequest, headers);
            
            _logger.LogInformation("GenerateQuizFromPage started. UUID: {Uuid}", response.Uuid);
            return Ok(new GenerateQuizResponseDto { Uuid = response.Uuid });
        }
        catch (RpcException ex)
        {
            _logger.LogError(ex, "gRPC error in GenerateQuizFromPage. Status: {Status}, Detail: {Detail}", ex.Status.StatusCode, ex.Status.Detail);
            return base.StatusCode((int)HttpStatusCodeFromGrpc(ex.StatusCode), ex.Status.Detail);
        }
    }

    [HttpGet("generatequiz/{uuid}")]
    public async Task<IActionResult> CheckQuizPoll(string uuid)
    {
        _logger.LogDebug("Received request: CheckQuizPoll. UUID: {Uuid}", uuid);
        try
        {
            var headers = GetAuthHeaders();
            var response = await _userClient.CheckQuizPollAsync(new CheckQuizPollRequest { Uuid = uuid }, headers);
            
            _logger.LogInformation("CheckQuizPoll successful. UUID: {Uuid}, IsReady: {IsReady}, QuizId: {QuizId}", uuid, response.IsReady, response.QuizId);
            return Ok(new QuizPollResponseDto 
            { 
                IsReady = response.IsReady, 
                QuizId = response.QuizId 
            });
        }
        catch (RpcException ex)
        {
             _logger.LogError(ex, "gRPC error in CheckQuizPoll. Status: {Status}, Detail: {Detail}", ex.Status.StatusCode, ex.Status.Detail);
             return base.StatusCode((int)HttpStatusCodeFromGrpc(ex.StatusCode), ex.Status.Detail);
        }
    }

    private Metadata GetAuthHeaders()
    {
        var headers = new Metadata();
        if (Request.Headers.TryGetValue("Authorization", out var authHeader))
        {
            headers.Add("Authorization", authHeader!);
        }
        else
        {
            _logger.LogWarning("Authorization header missing in UserController request.");
        }
        return headers;
    }

    private static int HttpStatusCodeFromGrpc(Grpc.Core.StatusCode statusCode) => statusCode switch
    {
        Grpc.Core.StatusCode.NotFound => 404,
        Grpc.Core.StatusCode.PermissionDenied => 403,
        Grpc.Core.StatusCode.Unauthenticated => 401,
        Grpc.Core.StatusCode.InvalidArgument => 400,
        _ => 500
    };

    [HttpPost("prioritize-tasks")]
    public async Task<IActionResult> PrioritizeAssignments()
    {
        _logger.LogInformation("Received request: PrioritizeTasks");
        
        string jwt = HttpContext.Items["jwt"] as string ?? "";
        if (string.IsNullOrWhiteSpace(jwt)) return Unauthorized();

        try
        {
            var headers = new Metadata { { "authorization", "Bearer " + jwt } };

            // 1. Fetch assignments from Canvas service
            var canvasReply = await _canvasClient.FetchAssignmentsAsync(new FetchAssignmentsRequest(), headers);
            
            if (canvasReply.AssignmentRecordList.Count == 0)
            {
                return Ok(new PrioritizeAssignmentsResponseDto { Uuid = "No assignments found" });
            }

            // 2. Map to UserMicroservice proto models
            var prioritizeRequest = new PrioritizeAssignmentsRequest();
            foreach (var a in canvasReply.AssignmentRecordList)
            {
                prioritizeRequest.Assignments.Add(new GatewayService.Protos.AssignmentInput
                {
                    Id = a.Id,
                    Name = a.Name,
                    Description = a.Description,
                    DueAt = a.DueAt?.ToDateTime().ToString("O") ?? "",
                    PointsPossible = a.PointsPossible,
                    CourseId = a.CourseId.ToString()
                });
            }

            // 3. Initiate background prioritization
            var response = await _userClient.PrioritizeAssignmentsAsync(prioritizeRequest, headers);
            
            _logger.LogInformation("PrioritizeAssignments started. UUID: {Uuid}", response.Uuid);
            return Ok(new PrioritizeAssignmentsResponseDto { Uuid = response.Uuid });
        }
        catch (RpcException ex)
        {
            _logger.LogError(ex, "gRPC error in PrioritizeAssignments. Status: {Status}, Detail: {Detail}", ex.Status.StatusCode, ex.Status.Detail);
            return base.StatusCode((int)HttpStatusCodeFromGrpc(ex.StatusCode), ex.Status.Detail);
        }
    }

    [HttpGet("prioritize-tasks/{uuid}")]
    public async Task<IActionResult> CheckPrioritizationPoll(string uuid)
    {
        _logger.LogDebug("Received request: CheckPrioritizationPoll. UUID: {Uuid}", uuid);
        try
        {
            var headers = GetAuthHeaders();
            var response = await _userClient.CheckPrioritizationPollAsync(new CheckPrioritizationPollRequest { Uuid = uuid }, headers);
            
            if (response.IsReady)
            {
                 // Parsing the JSON string back into an object before sending to the client so it's clean JSON
                 var parsedData = System.Text.Json.JsonSerializer.Deserialize<object>(response.JsonContent);
                 return Ok(new PrioritizationPollResponseDto 
                 { 
                     IsReady = true, 
                     Result = parsedData 
                 });
            }
            else 
            {
                 return Ok(new PrioritizationPollResponseDto { IsReady = false });
            }
        }
        catch (RpcException ex)
        {
             _logger.LogError(ex, "gRPC error in CheckPrioritizationPoll. Status: {Status}, Detail: {Detail}", ex.Status.StatusCode, ex.Status.Detail);
             return base.StatusCode((int)HttpStatusCodeFromGrpc(ex.StatusCode), ex.Status.Detail);
        }
    }
}

public class SummarizeRequestDto
{
    public string Url { get; set; }
    public string DocContent { get; set; }
}

public class SummarizeResponseDto
{
    public string Uuid { get; set; }
}

public class PollResponseDto
{
    public bool IsReady { get; set; }
    public string DocumentContent { get; set; }
}

public class GenerateQuizRequestDto
{
    public string Url { get; set; }
    public string DocContent { get; set; }
}

public class GenerateQuizResponseDto
{
    public string Uuid { get; set; }
}

public class QuizPollResponseDto
{
    public bool IsReady { get; set; }
    public string QuizId { get; set; }
}

public class PrioritizeAssignmentsResponseDto
{
    public string Uuid { get; set; }
}

public class PrioritizationPollResponseDto
{
    public bool IsReady { get; set; }
    public object? Result { get; set; }
}
