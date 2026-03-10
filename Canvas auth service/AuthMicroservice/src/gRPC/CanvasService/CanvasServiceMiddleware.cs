using Grpc.Core;
using Grpc.Core.Interceptors;
using Jwt.JwtHandler;

namespace GrpcCanvas
{
    public class CanvasServiceMiddleware : Interceptor
    {
        private readonly ILogger<CanvasServiceMiddleware> Logger;
        private readonly IJwtHandler JwtHandler;

        public CanvasServiceMiddleware(ILogger<CanvasServiceMiddleware> logger, IJwtHandler jwtHandler)
        {
            this.Logger = logger;
            this.JwtHandler = jwtHandler;
        }

        public override async Task<TResponse> UnaryServerHandler<TRequest, TResponse>(
            TRequest request, ServerCallContext context, UnaryServerMethod<TRequest, TResponse> continuation)
        {
            if (IgnorePaths(context))
            {
                return await continuation(request, context);
            }

            Logger.LogInformation("Canvas service middleware called.");

            string jwt = GetJwt(context);
            string userId = JwtHandler.FetchIdFromToken(jwt);

            context.UserState["jwt"] = jwt;
            context.UserState["userId"] = userId;

            return await continuation(request, context);            
        }

        private string GetJwt(ServerCallContext context)
        {
            var authHeader = context.RequestHeaders.FirstOrDefault(h => h.Key == "authorization")?.Value;
            if (string.IsNullOrEmpty(authHeader))
            {
                Logger.LogCritical("No auth token detected by middleware.");
                throw new RpcException(new Status(StatusCode.Unauthenticated, "Missing Authorization header"));
            }

            if (!authHeader.StartsWith("Bearer ", StringComparison.OrdinalIgnoreCase))
            {
                Logger.LogCritical("Auth token does not contain \"Bearer\".");
                throw new RpcException(new Status(StatusCode.Unauthenticated, "Invalid Authorization scheme"));
            }

            var jwt = authHeader.Substring("Bearer ".Length).Trim();
            return jwt;
        }
        
        private bool IgnorePaths(ServerCallContext context)
        {
            if (context.Method.StartsWith("/oauth.OAuth/GetOAuthUrl"))
            {
                Logger.LogInformation("Ignored middleware for this OAuthgRPC call.");
                return true;
            }

            if (context.Method.StartsWith("/oauth.OAuth/ExchangeCodeForToken"))
            {
                Logger.LogInformation("Ignored middleware for this OAuthgRPC call.");
                return true;
            }

            if (context.Method.StartsWith("/oauth.OAuth/RefreshToken"))
            {
                Logger.LogInformation("Ignored middleware for this OAuthgRPC call.");
                return true;
            }

            if (context.Method.StartsWith("/ping.Ping/"))
            {
                Logger.LogInformation("Ignored middleware for this Ping call.");
                return true;
            }

            if (context.Method.StartsWith("/validation.Validation/"))
            {
                Logger.LogInformation("Ignored middleware for this Ping call.");
                return true;
            }



            return false;
        }
    }
}
