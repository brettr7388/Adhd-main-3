using Microsoft.Extensions.Options;
using System.Text.Json;

namespace Canvas.OAuth
{
    public class OAuthHandler : IOAuthFlow
    {
        private readonly OAuthOptions Options;
        private readonly ILogger<OAuthHandler> Logger;


        public OAuthHandler(ILogger<OAuthHandler> logger, IOptions<OAuthOptions> Options)
        {
            this.Options = Options.Value;
            this.Logger = logger;
        }

        public string GenerateOAuthUrl(string state)
        {
            return $"{Options.CanvasUrl}/login/oauth2/auth?client_id={Options.ClientId}&state={state}&response_type=code&redirect_uri={Options.CallbackUrl}";
        }

        public async Task<OAuthTokenRecord> ExchangeCodeForToken(string code)
        {
            if (String.IsNullOrEmpty(code))
            {
                Logger.LogWarning("An empty code was passed into ExchangeCodeForToken.");
                return new OAuthTokenRecord("", "", default, "", default);
            }
            
             Logger.LogInformation("Recieved code {code}", code);
            var postBody = new Dictionary<string, string>
            {
                { "grant_type", "authorization_code" },
                { "code", code },
                { "redirect_uri", Options.CallbackUrl },
                { "client_id", Options.ClientId },
                { "client_secret", Options.ClientSecret }
            };

        
            OAuthTokenRecord token;
            try 
            {
                using var client = new HttpClient();
                var response = await client.PostAsync($"{Options.CanvasUrl}/login/oauth2/token", new FormUrlEncodedContent(postBody));
                response.EnsureSuccessStatusCode();
                
                await using var stream = await response.Content.ReadAsStreamAsync();
                using var document = await JsonDocument.ParseAsync(stream);

                token = new OAuthTokenRecord(
                    document.RootElement.GetProperty("access_token").GetString() ?? throw new ArgumentNullException(),
                    document.RootElement.GetProperty("refresh_token").GetString() ?? throw new ArgumentNullException(),
                    document.RootElement.GetProperty("expires_in").GetInt32(),
                    document.RootElement.GetProperty("user").GetProperty("id").ToString(),
                    DateTimeOffset.UtcNow.ToUnixTimeSeconds()
                );
            }
            catch (Exception e)
            {
                Logger.LogWarning("An exception was caught in ExchangeCodeForToken: {message}", e.Message);
                token = new OAuthTokenRecord("", "", default, "", default);
            }

            return token;
        }

    }   // EOC
}   // EON
