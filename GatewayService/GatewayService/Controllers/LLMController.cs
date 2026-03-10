using GrpcLLM;
using Microsoft.AspNetCore.Mvc;

namespace GatewayService.Controllers;

[ApiController]
[Route("")]
public sealed class LLMController : ControllerBase
{
    private readonly Llm.LlmClient _llmClient;
    private readonly ILogger<LLMController> _logger;

    public LLMController(Llm.LlmClient llmClient, ILogger<LLMController> logger)
    {
        _llmClient = llmClient;
        _logger = logger;
    }

    [HttpPost("llm")]
    [RequestSizeLimit(50 * 1024 * 1024)]
    public async Task<IActionResult> Generate([FromForm] LlmRequest request)
    {
        if (string.IsNullOrWhiteSpace(request.PromptType))
            return BadRequest("Missing prompt_type");
        if (string.IsNullOrWhiteSpace(request.Content))
            return BadRequest("Missing content");

        byte[] fileBytes = Array.Empty<byte>();
        string fileName = "";

        if (request.File is not null)
        {
            using var ms = new MemoryStream();
            await request.File.CopyToAsync(ms);
            fileBytes = ms.ToArray();
            fileName = request.File.FileName ?? "";
        }

        var reply = await _llmClient.GenerateAsync(new GenerateRequest
        {
            PromptType = request.PromptType,
            Content = request.Content,
            ExtraInfo = request.ExtraInfo ?? "",
            FileContent = Google.Protobuf.ByteString.CopyFrom(fileBytes),
            FileName = fileName
        });

        _logger.LogInformation("LLM response generated for prompt_type={PromptType}", request.PromptType);

        return Ok(new { message = reply.Message });
    }

    public sealed class LlmRequest
    {
        [FromForm(Name = "prompt_type")]
        public string? PromptType { get; set; }

        [FromForm(Name = "content")]
        public string? Content { get; set; }

        [FromForm(Name = "extra_info")]
        public string? ExtraInfo { get; set; }

        [FromForm(Name = "file")]
        public IFormFile? File { get; set; }
    }
}
