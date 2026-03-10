namespace Canvas.OAuth
{
    public interface IOAuthFlow
    {
        public string GenerateOAuthUrl(string state);

        public Task<OAuthTokenRecord> ExchangeCodeForToken(string code);
    }
}

