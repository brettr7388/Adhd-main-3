using Grpc.Core;
using GrpcValidation;

public sealed class ValidationMiddleware : IMiddleware
{
    private readonly ILogger<ValidationMiddleware> _logger;
    private readonly Validation.ValidationClient _validationClient;

    public ValidationMiddleware(
        ILogger<ValidationMiddleware> logger,
        Validation.ValidationClient validationClient)
    {
        _logger = logger;
        _validationClient = validationClient;
    }

    public async Task InvokeAsync(HttpContext context, RequestDelegate next)
    {
        if (IgnorePaths(context))
        {
            await next(context);
            return;
        }

        string jwt;
        try
        {
            jwt = GetJwt(context);
        }
        catch (UnauthorizedAccessException ex)
        {
            _logger.LogInformation(ex, "Unauthorized request (missing/invalid auth header).");
            context.Response.StatusCode = StatusCodes.Status401Unauthorized;
            await context.Response.WriteAsync(ex.Message);
            return;
        }

        ValidateTokenReply reply;
        try
        {
            reply = await _validationClient.ValidateTokenAsync(new ValidateTokenRequest
            {
                Token = jwt
            });
        }
        catch (RpcException ex)
        {
            _logger.LogError(ex, "Auth validation gRPC call failed.");
            context.Response.StatusCode = StatusCodes.Status503ServiceUnavailable;
            await context.Response.WriteAsync("Auth service unavailable");
            return;
        }

        if (!reply.IsValid)
        {
            _logger.LogInformation("Token invalid.");
            context.Response.StatusCode = StatusCodes.Status401Unauthorized;
            await context.Response.WriteAsync("Unauthorized");
            return;
        }

        context.Items["jwt"] = jwt;

        await next(context);
    }

    private static string GetJwt(HttpContext context)
    {
        if (!context.Request.Headers.TryGetValue("Authorization", out var authHeaderValues))
            throw new UnauthorizedAccessException("Missing Authorization header");

        var authHeader = authHeaderValues.ToString();
        const string prefix = "Bearer ";

        if (!authHeader.StartsWith(prefix, StringComparison.OrdinalIgnoreCase))
            throw new UnauthorizedAccessException("Invalid Authorization scheme");

        var jwt = authHeader[prefix.Length..].Trim();

        if (string.IsNullOrEmpty(jwt))
            throw new UnauthorizedAccessException("Empty bearer token");

        return jwt;
    }

    private static bool IgnorePaths(HttpContext context)
    {
        var path = context.Request.Path.Value ?? "";

        if (path.StartsWith("/login", StringComparison.OrdinalIgnoreCase)) return true;
        if (path.StartsWith("/callback", StringComparison.OrdinalIgnoreCase)) return true;
        if (path.StartsWith("/refresh", StringComparison.OrdinalIgnoreCase)) return true;
        if (path.StartsWith("/user/summarize", StringComparison.OrdinalIgnoreCase)) return true;
        if (path.StartsWith("/api/summarize", StringComparison.OrdinalIgnoreCase)) return true;
        if (path.StartsWith("/llm", StringComparison.OrdinalIgnoreCase)) return true;
        if (path.StartsWith("/handoff/login", StringComparison.OrdinalIgnoreCase)) return true;

        return false;
    }
}
