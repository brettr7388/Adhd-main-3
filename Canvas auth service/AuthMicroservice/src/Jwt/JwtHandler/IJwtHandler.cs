namespace Jwt.JwtHandler
{
    public interface IJwtHandler
    {
        public bool VerifyAccessToken(string token);

        public string CreateAccessToken(string UserId);

        public Task<bool> VerifyRefreshToken(string token);

        public Task<string> CreateRefreshToken(string UserId); 

        public Task RevokeRefreshToken(string token);

        public string FetchIdFromToken(string token);
    }
}
