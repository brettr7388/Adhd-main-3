using Microsoft.AspNetCore.Mvc;
using Cache;
using System.Text.Json.Serialization;

namespace GatewayService.Controllers;

[ApiController]
[Route("handoff")]
public sealed class HandoffController : ControllerBase
{
    private readonly ICache<Dictionary<string, object>> _cache;
    private readonly string _quizPageUrl;

    public HandoffController([FromKeyedServices("handoff-tokens")] ICache<Dictionary<string, object>> cache,
    [FromKeyedServices("quiz-page-url")] string quizPageUrl)
    {
        _cache = cache;
        _quizPageUrl = quizPageUrl;
    }

    [HttpPost("init")]
    public IActionResult Init([FromBody] StartHandoffDto request)
    {
        var uuid = Guid.NewGuid().ToString();
        var issueTimeInUnix = DateTimeOffset.UtcNow.ToUnixTimeSeconds();
        
        var tokenData = new Dictionary<string, object>
        {
            { "access_token", request.AccessToken },
            { "refresh_token", request.RefreshToken },
            { "access_token_expires_in", request.AccessTokenExpiresIn },
            { "refresh_token_expires_in", request.RefreshTokenExpiresIn },
            { "issue_time_in_unix", issueTimeInUnix }
        };
        
        _cache.Add(uuid, tokenData);
        
        var redirectUrl = $"{_quizPageUrl}/login?handoff={uuid}";
        return Ok(redirectUrl);
    }

    [HttpPost("login")]
    public IActionResult Login([FromBody] LoginRequest request)
    {
        if (string.IsNullOrWhiteSpace(request.HandoffId))
        {
            return BadRequest("Missing handoff_id");
        }

        if (_cache.Check(request.HandoffId, out var tokenData))
        {
            _cache.Remove(request.HandoffId);
            
            var response = new
            {
                jwt = tokenData["access_token"],
                refreshToken = tokenData["refresh_token"],
                issuedAt = tokenData["issue_time_in_unix"],
                jwtExp = (long)tokenData["issue_time_in_unix"] + (long)tokenData["access_token_expires_in"],
                refreshExp = (long)tokenData["issue_time_in_unix"] + (long)tokenData["refresh_token_expires_in"]
            };
            
            return Ok(response);
        }

        return Ok(new
        {
            jwt = string.Empty,
            refreshToken = string.Empty,
            issuedAt = 0L,
            jwtExp = 0L,
            refreshExp = 0L
        });
    }

public class StartHandoffDto
{
    [JsonPropertyName("accessToken")]
    public string AccessToken { get; set; } = string.Empty;

    [JsonPropertyName("refreshToken")]
    public string RefreshToken { get; set; } = string.Empty;

    [JsonPropertyName("accessTokenExpiresIn")]
    public long AccessTokenExpiresIn { get; set; }

    [JsonPropertyName("refreshTokenExpiresIn")]
    public long RefreshTokenExpiresIn { get; set; }

    [JsonPropertyName("issueTimeInUnix")]
    public long IssueTimeInUnix { get; set; }
}

    public class LoginRequest
    {
        [JsonPropertyName("handoff_id")]
        public string? HandoffId { get; set; }
    }
}
