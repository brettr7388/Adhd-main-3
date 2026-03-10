using Canvas.OAuth;

namespace Canvas.TokenExchange
{
    public interface ITokenExchange
    {
        public Task<OAuthTokenRecord> RegisterToken(OAuthTokenRecord canvasTokenRecord);

        public Task<string> ExchangeJwtTokenForCanvasToken(string JwtToken);

        public Task Logout(string UserId);

        public Task<string> GenerateNewToken(string UserId);
    }
}
