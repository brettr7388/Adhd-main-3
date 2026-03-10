using Grpc.Core;
using Grpc.Net.Client;
using UserMicroservice.Protos;

// The port the UserMicroservice is listening on. Check appsettings.Development.json or launchSettings.json.
// Usually 7048 or 7049 for HTTPS.

var httpHandler = new HttpClientHandler();
httpHandler.ServerCertificateCustomValidationCallback = HttpClientHandler.DangerousAcceptAnyServerCertificateValidator;
var channel = GrpcChannel.ForAddress("https://localhost:8080", new GrpcChannelOptions { HttpHandler = httpHandler });
var client = new UserService.UserServiceClient(channel);

Console.WriteLine("--- Quiz Service Test Client ---");
Console.WriteLine("Enter valid JWT Token (Bearer token):");
var token = Console.ReadLine();

if (string.IsNullOrWhiteSpace(token))
{
    Console.WriteLine("Token is required required to run tests.");
    return;
}

var headers = new Metadata
{
    { "Authorization", $"Bearer {token}" }
};

Console.WriteLine("\n--- Creating a Quiz ---");
try
{
    var createResponse = await client.CreateQuizAsync(new CreateQuizRequest
    {
        Title = "ADHD Focus Quiz",
        Questions = 
        {
            new Question 
            { 
                Text = "What is the capital of France?", 
                Choices = { "London", "Berlin", "Paris", "Madrid" },
                CorrectAnswerIndex = 2
            },
            new Question 
            { 
                Text = "Which one is a fruit?", 
                Choices = { "Carrot", "Apple", "Potato", "Broccoli" },
                CorrectAnswerIndex = 1
            }
        }
    }, headers);

    Console.WriteLine($"Quiz Created successfully!");
    Console.WriteLine($"ID: {createResponse.Id}");
    Console.WriteLine($"Title: {createResponse.Title}");
    Console.WriteLine($"Questions: {createResponse.Questions.Count}");

    Console.WriteLine("\n--- Retrieving All Quizzes ---");
    var getQuizzesResponse = await client.GetQuizzesAsync(new GetQuizzesRequest(), headers);
    Console.WriteLine($"Found {getQuizzesResponse.Quizzes.Count} quizzes for this user.");
    foreach (var q in getQuizzesResponse.Quizzes)
    {
        Console.WriteLine($"- {q.Id}: {q.Title}");
    }

    Console.WriteLine("\n--- Retrieving Specific Quiz ---");
    var getQuizResponse = await client.GetQuizAsync(new GetQuizRequest
    {
        QuizId = createResponse.Id
    }, headers);

    Console.WriteLine($"Quiz Retrieved successfully!");
    Console.WriteLine($"Title: {getQuizResponse.Title}");
    Console.WriteLine($"User ID: {getQuizResponse.UserId}");

    Console.WriteLine("\n--- Retrieving Quizzes (Limit 1) ---");
    var getQuizzesLimited = await client.GetQuizzesAsync(new GetQuizzesRequest { Limit = 1 }, headers);
    Console.WriteLine($"Found {getQuizzesLimited.Quizzes.Count} quizzes (should be 1).");
    foreach (var q in getQuizzesLimited.Quizzes)
    {
        Console.WriteLine($"- {q.Id}: {q.Title}");
    }

    Console.WriteLine("\n--- Deleting Quiz ---");
    var deleteResponse = await client.DeleteQuizAsync(new DeleteQuizRequest { QuizId = createResponse.Id }, headers);
    Console.WriteLine($"Delete Success: {deleteResponse.Success}, Message: {deleteResponse.Message}");

    Console.WriteLine("\n--- Generating & Getting Summarized Docs ---");
    // Generate a dummy doc
    var uuidResp = await client.GenerateUuidAsync(new GenerateUuidRequest 
    { 
        Url = $"https://example.com/test-{DateTime.UtcNow.Ticks}",
        DocContent = "This is some test content for summary."
    }, headers);
    Console.WriteLine($"Generated UUID: {uuidResp.Uuid}");

    // Fetch summaries
    var getDocsResp = await client.GetSummarizedDocumentsAsync(new GetSummarizedDocumentsRequest { Limit = 3 }, headers);
    Console.WriteLine($"Found {getDocsResp.Documents.Count} summarized docs.");
    foreach (var d in getDocsResp.Documents)
    {
        Console.WriteLine($"- {d.Id} | {d.Url} | {d.CreatedAt}");
    }
}
catch (RpcException ex) 
{
    Console.WriteLine($"RPC Error: {ex.Status.StatusCode} - {ex.Status.Detail}");
}
catch (Exception ex)
{
    Console.WriteLine($"Error: {ex.Message}");
}

Console.WriteLine("\nPress any key to exit...");
Console.ReadKey();
