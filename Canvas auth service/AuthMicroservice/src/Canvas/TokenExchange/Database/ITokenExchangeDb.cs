namespace Canvas.TokenExchange.Database
{
    public interface ITokenExchangeDb
    {
        public Task InsertAsync(CanvasTokenRecord record, CancellationToken ct);

        public Task<CanvasTokenRecord?> GetByIdAsync(string UserId, CancellationToken ct);

        public Task RemoveByIdAsync(string UserId, CancellationToken ct);

        public bool UpdateAccessToken(string Id, string token, long expirationTime);
    }
}
