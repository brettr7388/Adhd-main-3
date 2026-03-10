using Microsoft.AspNetCore.Mvc;
using System.IO;
using System.Threading.Tasks;
using GatewayService.Protos;
using Grpc.Core;

namespace GatewayService.Controllers;

[ApiController]
[Route("api/[controller]")]
public class SummarizeController : ControllerBase
{
    private readonly UserService.UserServiceClient _userClient;
    private readonly ILogger<SummarizeController> _logger;

    public SummarizeController(UserService.UserServiceClient userClient, ILogger<SummarizeController> logger)
    {
        _userClient = userClient;
        _logger = logger;
    }

    [HttpPost]
    public async Task<IActionResult> Summarize([FromForm] IFormFile file, [FromForm] string url)
    {
        _logger.LogInformation("Received request: Summarize (File Upload). URL: {Url}, File: {FileName}", url, file?.FileName);

        if (file == null || file.Length == 0)
        {
            _logger.LogWarning("Summarize failed: No file uploaded.");
            return BadRequest("No file uploaded.");
        }

        if (string.IsNullOrEmpty(url))
        {
             _logger.LogWarning("Summarize failed: No URL provided.");
            return BadRequest("No URL provided.");
        }

        try
        {
            // Read file content
            string docContent;
            using (var reader = new StreamReader(file.OpenReadStream()))
            {
                docContent = await reader.ReadToEndAsync();
            }

            // Call User Microservice
            var grpcRequest = new GenerateUuidRequest 
            { 
                Url = url, 
                DocContent = docContent 
            };

            // Propagate auth header if present (technically not needed for this ignored path, but good practice)
            var headers = new Metadata();
            if (Request.Headers.TryGetValue("Authorization", out var authHeader))
            {
                headers.Add("Authorization", authHeader!);
            }
            
            var response = await _userClient.GenerateUuidAsync(grpcRequest, headers);

            _logger.LogInformation("Summarize started successfully. UUID: {Uuid}", response.Uuid);

            return Ok(new 
            { 
                Message = "File uploaded and processing started", 
                Uuid = response.Uuid,
                Url = url 
            });
        }
        catch (RpcException ex)
        {
            _logger.LogError(ex, "gRPC error in Summarize. Status: {Status}, Detail: {Detail}", ex.Status.StatusCode, ex.Status.Detail);
            return StatusCode((int)HttpStatusCodeFromGrpc(ex.StatusCode), ex.Status.Detail);
        }
        catch (Exception ex)
        {
             _logger.LogError(ex, "Internal error in Summarize: {Message}", ex.Message);
            return StatusCode(500, $"Internal server error: {ex.Message}");
        }
    }

    private static int HttpStatusCodeFromGrpc(Grpc.Core.StatusCode statusCode) => statusCode switch
    {
        Grpc.Core.StatusCode.NotFound => 404,
        Grpc.Core.StatusCode.PermissionDenied => 403,
        Grpc.Core.StatusCode.Unauthenticated => 401,
        Grpc.Core.StatusCode.InvalidArgument => 400,
        _ => 500
    };
}
