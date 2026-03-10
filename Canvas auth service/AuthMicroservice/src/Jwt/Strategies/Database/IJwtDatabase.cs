namespace Jwt.Strategies.Database
{
    public interface IJwtDatabase
    {
        public Task InsertAsync(TokenRecord record, CancellationToken ct);

        public Task<TokenRecord?> GetBySubAsync(string sub, CancellationToken ct);

        public Task RemoveBySubAsync(string sub, CancellationToken ct);
    }
}
