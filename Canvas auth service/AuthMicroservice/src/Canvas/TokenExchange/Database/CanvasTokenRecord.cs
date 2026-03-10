namespace Canvas.TokenExchange.Database
{
    public sealed record CanvasTokenRecord
    (
        string Id,
        string AccessToken,
        string RefreshToken,
        long AccessTokenExpiration,
        long RefreshTokenExpiration
    );
}
