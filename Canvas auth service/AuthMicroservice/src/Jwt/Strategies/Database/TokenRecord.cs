namespace Jwt.Strategies.Database
{
    public sealed record TokenRecord
    (
        string Sub,
        string TokenHash,
        DateTimeOffset CreatedUTC,
        DateTimeOffset ExpieresUTC
    );
}
