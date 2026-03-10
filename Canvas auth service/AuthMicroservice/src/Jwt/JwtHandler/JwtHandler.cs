using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Text;
using Microsoft.IdentityModel.Tokens;
using Jwt.Strategies.Hashing;
using Jwt.Strategies.Database;
using Serilog;

namespace Jwt.JwtHandler
{
    public class JwtHandler: IJwtHandler
    {
        private readonly string Secret;
        private readonly ILogger<JwtHandler> Logger;
        private readonly IHashObject Hasher;
        private readonly IJwtDatabase Database;
        private readonly CancellationTokenSource cts;

        public JwtHandler(ILogger<JwtHandler> logger, IHashObject hasher, string secret, IJwtDatabase database)
        {
            Logger = logger;
            Hasher = hasher;
            Secret = secret;
            Database = database;
            cts = new();
        }

        public bool VerifyAccessToken(string token)
        {
            if (!VerifyToken(token, "access"))
            {
                Logger.LogInformation("Access token denied.");
                return false;
            }

            Logger.LogInformation("Access token verified.");
            return true;
        }

        public string CreateAccessToken(string UserId)
        {
            string token = MakeJwtToken(UserId, 15, "access");
            Logger.LogInformation("Created new access token for {UserId}", UserId);

            return token;
        }

        public async Task<bool> VerifyRefreshToken(string token)
        {
            if (!VerifyToken(token, "refresh"))
            {
                Logger.LogInformation("An invalid token was passed into VerifyRefreshToken.");
                return false;
            }
                
            string id = FetchIdFromToken(token);
            TokenRecord? record = await Database.GetBySubAsync(id, cts.Token);

            if (record == null)
            {
                Logger.LogWarning("A null record was fetched in VerifyRefreshToken.");
                return false; 
            }
            if (record.ExpieresUTC < DateTime.UtcNow) 
            {
                Logger.LogWarning("An expired record was fetched in VerifyRefreshToken.");
                return false;
            }

            string fetchedHash = record.TokenHash;
            if (!Hasher.VerifyHash(token, fetchedHash))
            {
                Logger.LogWarning("A passed in token did not match the saved token in VerifyRefreshToken.");
                return false;
            }

            Logger.LogInformation("Token validated in VerifyRefreshToken.");
            return true;
        }

        public async Task<string> CreateRefreshToken(string UserId)
        {
            int DAYS = 90;
            string token = MakeJwtToken(UserId, 60 * 24 * DAYS, "refresh");
            Logger.LogInformation("Created new refresh token for {UserId}", UserId);

            string hashedToken = Hasher.ComputeHash(token);
            var jwt = new JwtSecurityTokenHandler().ReadJwtToken(token);
            var iat = jwt.Claims.FirstOrDefault(c => c.Type == JwtRegisteredClaimNames.Iat)?.Value;
            var exp = jwt.Claims.FirstOrDefault(c => c.Type == JwtRegisteredClaimNames.Exp)?.Value;

            // write the token to the db
            await Database.InsertAsync(new TokenRecord(
                UserId, 
                hashedToken, 
                DateTimeOffset.UtcNow,
                DateTimeOffset.UtcNow.AddDays(DAYS)
                ), cts.Token
            );
            Logger.LogInformation("Wrote a new token to the database.");
            return token;
        }

        public async Task RevokeRefreshToken(string id)
        {

            // fetch the entry from the db 
            TokenRecord? entry = await Database.GetBySubAsync(id, cts.Token);
            if (entry == null)
            {
                Logger.LogInformation("A null record was fetched in RevokeRefreshToken.");
                return;
            }

            // remove that id from the db 
            await Database.RemoveBySubAsync(id, cts.Token);
            Logger.LogInformation("Removed a token from the database.");
        }
        
        public string FetchIdFromToken(string token)
        {
            var jwt = new JwtSecurityTokenHandler().ReadJwtToken(token);
            var sub = jwt.Claims.FirstOrDefault(c => c.Type == JwtRegisteredClaimNames.Sub)?.Value;

            if (sub == null) throw new SecurityTokenException("Verified JWT is missing 'sub' claim");

            return sub;
        }

        private string MakeJwtToken(string UserId, int mins, string tokenType)
        {
            var CurTime = DateTime.UtcNow;
            var ExpirationTime = CurTime.AddMinutes(mins);
            
            var claims = new[]
            {
                new Claim(JwtRegisteredClaimNames.Sub, UserId),
                new Claim(JwtRegisteredClaimNames.Jti, Guid.NewGuid().ToString()),
                new Claim(JwtRegisteredClaimNames.Iat,
                    DateTimeOffset.UtcNow.ToUnixTimeSeconds().ToString(),
                    ClaimValueTypes.Integer64),
                new Claim("token_type", tokenType)
            };

            var keyBytes = Encoding.UTF8.GetBytes(Secret);
            var securityKey = new SymmetricSecurityKey(keyBytes);

            var credentials = new SigningCredentials(
                securityKey,
                SecurityAlgorithms.HmacSha256
            );

            var token = new JwtSecurityToken(
                issuer: "auth-service",
                audience: "api-gateway",
                claims: claims,
                notBefore: CurTime,
                expires: ExpirationTime,
                signingCredentials: credentials
            );

            var jwt = new JwtSecurityTokenHandler().WriteToken(token);
            return jwt.ToString();
        }

        private bool VerifyToken(string token, string expectedType)
        {
            if (string.IsNullOrWhiteSpace(token)) return false;
            if (string.IsNullOrWhiteSpace(expectedType)) return false;
            
            var key = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(Secret));
            var handler = new JwtSecurityTokenHandler();

            try
            {
                // use the handler obj & set the params to check
                handler.ValidateToken(
                    token,
                    new TokenValidationParameters
                    {
                        ValidateIssuer = true,
                        ValidIssuer = "auth-service",

                        ValidateAudience = true,
                        ValidAudience = "api-gateway",

                        ValidateLifetime = true,
                        ClockSkew = TimeSpan.FromSeconds(30),

                        ValidateIssuerSigningKey = true,
                        IssuerSigningKey = key,

                        RequireSignedTokens = true,
                        RequireExpirationTime = true,

                        ValidAlgorithms = new[] { SecurityAlgorithms.HmacSha256 },


                    },
                    out var validToken
                );

                JwtSecurityToken jwt = (JwtSecurityToken)validToken;
                var type = jwt.Claims.FirstOrDefault(c => c.Type == "token_type")?.Value;
                if (!string.Equals(type, expectedType, StringComparison.Ordinal))
                {
                    Log.Warning("Got a {type} token insteaed of a {expectedType} token", type, expectedType);
                    return false;
                }

                Logger.LogInformation("Validated an access token.");
                return true;
            }
            catch (SecurityTokenExpiredException ex)
            {
                Logger.LogWarning(ex, "Access token validation failed: expired");
                return false;
            }
            catch (SecurityTokenException ex)
            {
                Logger.LogWarning(ex, "Access token validation failed");
                return false;
            }
        }

    }   // EOC
}   // EON
