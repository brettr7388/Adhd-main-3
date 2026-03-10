using Canvas.OAuth;
using Microsoft.Extensions.Options;
using Cache;
using System.Net.Http.Headers;
using System.Net;
using Canvas.TokenExchange;
using System.Text.Json;
using System.Text.RegularExpressions;
using Serilog;

namespace Canvas.DataFetcher
{
    public class DataFetcher : IDataFetcher
    {
        private readonly ILogger<DataFetcher> Logger;   

        private readonly OAuthOptions Options;
        private readonly ICache<List<CourseRecord>> ClassCache; 
        private readonly ITokenExchange TokenExchange; 

        public DataFetcher(ILogger<DataFetcher> logger, IOptions<OAuthOptions> options, ITokenExchange tokenExchange)
        {
            this.Logger = logger;
            this.Options = options.Value;
            this.ClassCache = new LruCache<List<CourseRecord>>(100, 3 * 24 * 60 * 60);
            this.TokenExchange = tokenExchange;
        }

        public async Task<List<CourseRecord>> GetCurrentCourses(string id, string JwtToken)
        {
            List<CourseRecord> returnList = new();

            // if the cache does not contain the list fetch it 
            if (!ClassCache.Check(id, out returnList))
            {
                Logger.LogInformation("Cache miss while fetching a users' course list");

                try
                {
                    var body = await RequestInfoFromCanvas(id, JwtToken, "courses?per_page=100");
                    returnList = filerCourses(body);
                    ClassCache.Add(id, returnList);
                } 
                catch (Exception e)
                {
                    Logger.LogWarning("An error occured trying to fetch courses: {Error}", e.Message);
                    returnList = new();
                }
            }

            return returnList;
        }

        public async Task<List<CanvasAssignmentRecord>> GetAssignments(string id, string JwtToken)
        {
            var assignments = new List<CanvasAssignmentRecord>();

            try
            {
                var courses = await GetCurrentCourses(id, JwtToken);
                
                if (courses.Count == 0)
                {
                    Logger.LogInformation("No courses found for user {UserId}", id);
                    return assignments;
                }

                var tasks = new List<Task<string>>();
                foreach (var course in courses)
                {
                    tasks.Add(RequestInfoFromCanvas(id, JwtToken, $"courses/{course.Id}/assignments?per_page=100"));
                }

                string[] responses = await Task.WhenAll(tasks);
                var now = DateTimeOffset.UtcNow;

                foreach (var response in responses)
                {
                    var courseAssignments = JsonSerializer.Deserialize<List<CanvasAssignmentRecord>>(response) ?? new List<CanvasAssignmentRecord>();

                    var cutOffDate = now.AddDays(30);
                    var upcomingAssignments = courseAssignments
                        .Where(a => a.DueAt > now && a.DueAt <= cutOffDate && !a.HasSubmittedSubmissions)
                        .ToList();
                    
                    assignments.AddRange(upcomingAssignments);
                }
            }
            catch (Exception e)
            {
                Logger.LogWarning("An error occurred trying to fetch assignments: {Error}", e.Message);
            }

            return assignments;
        }

        private async Task<string> RequestInfoFromCanvas(string id, string JwtToken, string link)
        {
            var canvasToken = await TokenExchange.ExchangeJwtTokenForCanvasToken(JwtToken);

            var client = new HttpClient();
            client.BaseAddress = new Uri($"{Options.CanvasUrl}/api/v1/");
            client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", canvasToken);
            var response = await client.GetAsync(link);

            if (response.StatusCode == HttpStatusCode.Unauthorized)
            {
                Logger.LogInformation("Trying to get a new access token to canvas.");
                var newToken = await TokenExchange.GenerateNewToken(id);
                client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", newToken);
                response = await client.GetAsync(link);
            }

            response.EnsureSuccessStatusCode();

            return await response.Content.ReadAsStringAsync();
        }

        private List<CourseRecord> filerCourses(string body)
        {
            if (string.IsNullOrEmpty(body))
            {
                Log.Warning("An empty body was passed in to filter courses.");
                return new List<CourseRecord>();
            }

            var courses = JsonSerializer.Deserialize<List<CourseRecord>>(body) ?? new List<CourseRecord>();

            var now = DateTimeOffset.UtcNow;
            var regex = new Regex(@"^[A-Za-z]{3}\d");

            return courses
                .Where(c =>
                    c.EndAt.HasValue &&
                    c.EndAt.Value > now &&
                    !string.IsNullOrWhiteSpace(c.Name) &&
                    regex.IsMatch(c.Name))
                .ToList();
        }


    }   // EOC
}   // EON
