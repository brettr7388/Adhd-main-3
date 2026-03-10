namespace Canvas.OAuth
{
    public record OAuthTokenRecord
    (
        string accessToken,
        string refreshToken,
        int expiresIn,
        string id,
        long issueTimeInUnix
    );
}
