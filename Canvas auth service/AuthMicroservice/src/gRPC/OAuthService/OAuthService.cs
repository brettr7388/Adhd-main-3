using Canvas.OAuth;
using Canvas.TokenExchange;
using Grpc.Core;
using Jwt.JwtHandler;

namespace GrpcOAuth
{
    public class OAuthService : OAuth.OAuthBase
    {

        private readonly ILogger<OAuthService> Logger;
        private readonly IOAuthFlow OAuthHandler;
        private readonly ITokenExchange TokenExchange;
        private readonly IJwtHandler JwtHandler;
        public OAuthService(ILogger<OAuthService> logger, IOAuthFlow oauthHandler, ITokenExchange tokenExchange, IJwtHandler jwtHandler)
        {
            this.Logger = logger;
            this.OAuthHandler = oauthHandler;
            this.TokenExchange = tokenExchange;
            this.JwtHandler = jwtHandler;

            Logger.LogInformation("OAuth gRPC service has started.");
        }

        public override Task<GetOAuthUrlReply> GetOAuthUrl(GetOAuthUrlRequest request, ServerCallContext context)
        {   
            Logger.LogInformation("An OAuth URL has been generated.");
            return Task.FromResult(new GetOAuthUrlReply
            {
                OAuthUrl = OAuthHandler.GenerateOAuthUrl(request.State)
            });
        }

        public override async Task<ExchangeCodeForTokenResponse> ExchangeCodeForToken(ExchangeCodeForTokenRequest request, ServerCallContext context)
        {
            Logger.LogInformation("Token exchange called");
            var TokenRecord = await OAuthHandler.ExchangeCodeForToken(request.Code);
            var JwtTokenRecord = await TokenExchange.RegisterToken(TokenRecord);

            return new ExchangeCodeForTokenResponse
            {
                AccessToken = JwtTokenRecord.accessToken,
                RefreshToken = JwtTokenRecord.refreshToken,
                ExpiresIn = JwtTokenRecord.expiresIn,
                Id = JwtTokenRecord.id,
                IssueTimeInUnix = JwtTokenRecord.issueTimeInUnix
            };
        }

        public override async Task<RefreshTokenResponse> RefreshToken(RefreshTokenRequest request, ServerCallContext context)
        {
            if(!await JwtHandler.VerifyRefreshToken(request.RefreshToken))
            {
                throw new RpcException(new Status(StatusCode.Unauthenticated, "Invalid refresh token."));
            }

            var id = JwtHandler.FetchIdFromToken(request.RefreshToken);
            return new RefreshTokenResponse {
                AccessToken = JwtHandler.CreateAccessToken(id),
                ExpiresIn = 15 * 60,
                IssueTimeInUnix = DateTimeOffset.UtcNow.ToUnixTimeSeconds()
            };
        }

        public override async Task<GetIdResponse> GetIdFromJwtToken(GetIdRequest request, ServerCallContext context)
        {
            // this NEEDS middleware validation 
            string jwt = (string)context.UserState["jwt"];
            string userId = (string)context.UserState["userId"];

            // this will throw erros if the token is not valid.
            return new GetIdResponse
            {
                UserId = userId
            };
        }
    }
}
