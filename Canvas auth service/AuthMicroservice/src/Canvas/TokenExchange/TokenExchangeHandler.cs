using Canvas.OAuth;
using Jwt.JwtHandler;
using Microsoft.Extensions.Options;
using Cache;
using Canvas.TokenExchange.Database;
using System.Text.Json;

namespace Canvas.TokenExchange
{
    public class TokenExchangeHandler : ITokenExchange
    {
        private readonly ILogger<TokenExchangeHandler> Logger;
        private readonly IJwtHandler JwtHandler;
        private readonly OAuthOptions Options;
        private readonly ICache<CanvasTokenRecord> CanvasTokenCache; 
        private readonly ITokenExchangeDb Db;
        private readonly CancellationTokenSource cts;

        public TokenExchangeHandler(ILogger<TokenExchangeHandler> logger, IJwtHandler JwtHandler, IOptions<OAuthOptions> Options, ITokenExchangeDb db)
        {
            this.Logger = logger;
            this.JwtHandler = JwtHandler;
            this.Options = Options.Value;
            this.CanvasTokenCache = new LruCache<CanvasTokenRecord>(100, 60 * 60);
            this.Db = db;
            cts = new();
        }

        public async Task<OAuthTokenRecord> RegisterToken(OAuthTokenRecord canvasTokenRecord)
        {
            var dbEntry = new CanvasTokenRecord
            (
                canvasTokenRecord.id,
                canvasTokenRecord.accessToken,
                canvasTokenRecord.refreshToken,
                canvasTokenRecord.issueTimeInUnix + canvasTokenRecord.expiresIn,
                canvasTokenRecord.issueTimeInUnix + (90 * 24 * 60 * 60)
            );
            
            // write the obj to the db
            await Db.InsertAsync(dbEntry, cts.Token);

            // potientally add it to a cache too 
            CanvasTokenCache.Add(canvasTokenRecord.id, dbEntry);

            return new OAuthTokenRecord
            (
                JwtHandler.CreateAccessToken(canvasTokenRecord.id),
                await JwtHandler.CreateRefreshToken(canvasTokenRecord.id),
                15 * 60,
                canvasTokenRecord.id,
                DateTimeOffset.UtcNow.ToUnixTimeSeconds()
            );
        }

        public async Task<string> ExchangeJwtTokenForCanvasToken(string JwtToken)
        {
            if (!JwtHandler.VerifyAccessToken(JwtToken)) return "STALE_JWT_TOKEN";        // change these to enums

            var UserId = JwtHandler.FetchIdFromToken(JwtToken);

            // check the canvas cache for it
            if (CanvasTokenCache.Check(UserId, out var entry) && entry.AccessTokenExpiration < DateTimeOffset.UtcNow.ToUnixTimeSeconds())
            {
                return entry.AccessToken;
            }

            // pull from the db 
            var dbEntry = await Db.GetByIdAsync(UserId, cts.Token);
            if (dbEntry == null)
            {
                Logger.LogWarning("There is an Id mis-match with the cache and database. The database returned null.");
                throw new InvalidOperationException("There is a null entry in the db and/or cache mismatch.");
            }

            return dbEntry.AccessToken;
        }

        public async Task Logout(string UserId)
        {
            CanvasTokenCache.Remove(UserId);            
            await Task.WhenAll(
                Db.RemoveByIdAsync(UserId, cts.Token),
                JwtHandler.RevokeRefreshToken(UserId)
            );
        }

        public async Task<string> GenerateNewToken(string UserId)
        {
            // get the refresh token from the db 
            var dbEntry = await Db.GetByIdAsync(UserId, cts.Token);
            if (dbEntry == null)
            {
                Logger.LogWarning("Trying to generate a refresh on a user with no Token");
                return "FAILED_TO_GENERATE_TOKEN";      // change these to enums
            }

            // send a post request 
            string token;
            try
            {
                var postBody = new Dictionary<string, string>
                {
                    { "grant_type", "refresh_token" },
                    { "client_id", Options.ClientId },
                    { "client_secret", Options.ClientSecret },
                    { "refresh_token", dbEntry.RefreshToken}
                };

                using var client = new HttpClient();
                var response = await client.PostAsync($"{Options.CanvasUrl}/login/oauth2/token", new FormUrlEncodedContent(postBody));
                response.EnsureSuccessStatusCode();

                await using var stream = await response.Content.ReadAsStreamAsync();
                using var document = await JsonDocument.ParseAsync(stream);

                token = document.RootElement.GetProperty("access_token").GetString() ?? throw new ArgumentException();

            }
            catch (Exception e)
            {
                Logger.LogWarning("An exception was caught in GenerateNewToken: {message}", e.Message);
                return "FAILED_TO_GENERATE_TOKEN";      // change these to enum
            }

            // update the db with the new information 
            if(!Db.UpdateAccessToken(UserId, token, 1))
            {
                Logger.LogWarning("There was a failure to update the database while writing the new canvas access token.");
                return "FAILED_TO_GENERATE_TOKEN";      // change these to enums
            }

            return token;
        }
    }
}
