using System.Security.Cryptography;
using System.Text.Encodings.Web;
using System.Text.Json;
using System.Text.Json.Serialization;
using Cache;
using GrpcOAuth;
using Grpc.Core;
using Microsoft.AspNetCore.Mvc;
using GatewayService.Protos;

namespace GatewayService.Controllers;

[ApiController]
[Route("")]
public sealed class OAuthController : ControllerBase
{
    private readonly OAuth.OAuthClient _oauthClient;
    private readonly ICache<char> _cache;
    private readonly ILogger<OAuthController> _logger;

    public OAuthController(
        OAuth.OAuthClient oauthClient,
        [FromKeyedServices("oauth-state")] ICache<char> cache,
        ILogger<OAuthController> logger)
    {
        _oauthClient = oauthClient;
        _cache = cache;
        _logger = logger;
    }

    [HttpGet("login")]
    public async Task<IActionResult> GetOAuthUrl()
    {
        _logger.LogInformation("Received request: GetOAuthUrl");
        var state = Convert.ToHexString(RandomNumberGenerator.GetBytes(16)); 
        _cache.Add(state, 'a');
        
        try
        {
            var reply = await _oauthClient.GetOAuthUrlAsync(new GetOAuthUrlRequest {
                State = state
            });
            _logger.LogInformation("GetOAuthUrl successful. URL generated.");
            return Ok(new {Url = reply.OAuthUrl, State = state });
        }
        catch (RpcException ex)
        {
            _logger.LogError(ex, "gRPC error in GetOAuthUrl. Status: {Status}, Detail: {Detail}", ex.Status.StatusCode, ex.Status.Detail);
            return StatusCode(500, ex.Status.Detail);
        }
    }

    [HttpGet("callback")]
    public async Task<IActionResult> Callback([FromQuery] string? code, [FromQuery] string? state)
    {
        _logger.LogInformation("Received request: Callback. Code present: {CodePresent}, State present: {StatePresent}", !string.IsNullOrWhiteSpace(code), !string.IsNullOrWhiteSpace(state));

        if (string.IsNullOrWhiteSpace(code))
        {
            _logger.LogWarning("Callback failed: Missing code");
            return BadRequest("Missing code");
        }

        if (string.IsNullOrWhiteSpace(state))
        {
             _logger.LogWarning("Callback failed: Missing state");
            return BadRequest("Missing state");
        }

        if (!_cache.Check(state, out var _))
        {
             _logger.LogWarning("Callback failed: Invalid/expired state");
            return BadRequest("Invalid/expired state");
        }

        _cache.Remove(state);
        
        try
        {
            var reply = await _oauthClient.ExchangeCodeForTokenAsync(
                new ExchangeCodeForTokenRequest { Code = code }
            );

            _logger.LogInformation("ExchangeCodeForToken successful.");

            // response body 
            var payload = new
            {
                type = "oauth_result",
                accessToken = reply.AccessToken,
                refreshToken = reply.RefreshToken,
                accessTokenExpiresIn = reply.ExpiresIn,
                refreshTokenExpiresIn = 90 * 24 * 60 * 60,
                issueTimeInUnix = reply.IssueTimeInUnix
            };

            var payloadJson = JsonSerializer.Serialize(payload, new JsonSerializerOptions
            {
                Encoder = JavaScriptEncoder.Default
            });

            var html = $@"
<!doctype html>
<html>
<head><meta charset='utf-8'><title>OAuth Complete</title></head>
<body>
<script>
(function() {{
  const payload = {payloadJson};

  if (window.opener && !window.opener.closed) {{
    window.opener.postMessage(payload, '*');
  }}

  window.close();

  setTimeout(() => {{
    document.body.textContent = 'Done. You can close this tab.';
  }}, 300);
}})();
</script>
</body>
</html>";

            return Content(html, "text/html");
        }
        catch (RpcException ex)
        {
             _logger.LogError(ex, "gRPC error in Callback (ExchangeCodeForToken). Status: {Status}, Detail: {Detail}", ex.Status.StatusCode, ex.Status.Detail);
            return StatusCode(500, ex.Status.Detail);
        }
    }

    [HttpPost("refresh")]
    public async Task<IActionResult> Refresh([FromBody] RefreshTokenBody body)
    {
        _logger.LogInformation("Received request: RefreshToken");

        // post body is { "refresh_token": rt }
        if (string.IsNullOrWhiteSpace(body.RefreshToken))
        {
            _logger.LogWarning("RefreshToken failed: Invalid refresh_token");
            return BadRequest("Invalid refresh_token");
        }

        try
        {
            var reply = await _oauthClient.RefreshTokenAsync(new RefreshTokenRequest
            {
                RefreshToken = body.RefreshToken
            });

            _logger.LogInformation("RefreshToken successful.");

            var payload = new
            {
                type = "oauth_result",
                accessToken = reply.AccessToken,
                accessTokenExpiresIn = reply.ExpiresIn,
                issueTimeInUnix = reply.IssueTimeInUnix
            };
            return Ok(payload);
        }
        catch (RpcException ex)
        {
            _logger.LogError(ex, "gRPC error in RefreshToken. Status: {Status}, Detail: {Detail}", ex.Status.StatusCode, ex.Status.Detail);
            return StatusCode(500, ex.Status.Detail);
        }
    }

    public sealed record SyncRequest(
        [property: JsonPropertyName("access_token")] string? AccessToken
    );

    public sealed record RefreshTokenBody(
        [property: JsonPropertyName("refresh_token")] string? RefreshToken
    );

    public sealed record TokenExchangeResponse(string AccessToken, string RefreshToken);
}
