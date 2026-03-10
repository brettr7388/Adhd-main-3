using MongoDB.Driver;
using Serilog;
using UserMicroservice.Services;
using UserMicroservice.Data;
using Microsoft.EntityFrameworkCore;
using GrpcOAuth;

// Load .env before creating builder so environment-backed configuration can pick it up.
// I changed the path from ../.env to .env @kyle
DotNetEnv.Env.Load(".env");

var builder = WebApplication.CreateBuilder(args);

// Ensure environment variables are part of the configuration pipeline.
builder.Configuration.AddEnvironmentVariables();

// Configure Serilog
Log.Logger = new LoggerConfiguration()
    .WriteTo.Console()
    .CreateLogger();

builder.Host.UseSerilog();

// Add services to the container.
builder.Services.AddGrpc();

var llmUrl = builder.Configuration["Llm:LlmUrl"]
    ?? throw new InvalidOperationException("Missing configuration: Llm:LlmUrl");

var authServiceAddress = builder.Configuration["Grpc:AuthServiceAddress"]
    ?? throw new InvalidOperationException("Missing configuration: Grpc:AuthServiceAddress");

var mongoConnectionString = builder.Configuration["Mongo:ConnectionString"]
    ?? throw new InvalidOperationException("Missing configuration: Mongo:ConnectionString (set Mongo__ConnectionString in .env)");

var mongoDbName = builder.Configuration["Mongo:DbName"]
    ?? builder.Configuration["MongoDbName"]
    ?? throw new InvalidOperationException("Missing configuration: Mongo:DbName or MongoDbName");

var sqlConnectionString = builder.Configuration.GetConnectionString("SqlServer")
    ?? throw new InvalidOperationException("Missing configuration: ConnectionStrings:SqlServer");

// SQL Configuration
builder.Services.AddDbContext<UserDbContext>(options =>
    options.UseSqlServer(sqlConnectionString));

// HttpClient for LLM Service
builder.Services.AddHttpClient("LLMService", client =>
{
    client.BaseAddress = new Uri(llmUrl);
    client.Timeout = TimeSpan.FromMinutes(5); // Increase timeout for long polling if needed
});

// MongoDB Configuration
builder.Services.AddSingleton<IMongoClient>(_ =>
    new MongoClient(mongoConnectionString));

builder.Services.AddSingleton<IMongoDatabase>(sp =>
{
    var client = sp.GetRequiredService<IMongoClient>();
    return client.GetDatabase(mongoDbName);
});

// Register gRPC Client for Auth Service
builder.Services.AddGrpcClient<GrpcOAuth.OAuth.OAuthClient>(o =>
{
    o.Address = new Uri(authServiceAddress);
})
.ConfigurePrimaryHttpMessageHandler(() =>
{
    var handler = new HttpClientHandler();
    handler.ServerCertificateCustomValidationCallback = HttpClientHandler.DangerousAcceptAnyServerCertificateValidator;
    return handler;
});

var app = builder.Build();

// INITIALIZATION: Create Indices (Temporary) & Migrate SQL
using (var scope = app.Services.CreateScope())
{
    var db = scope.ServiceProvider.GetRequiredService<IMongoDatabase>();
    // Optional: Index creation for Quizzes if needed (e.g. UserId)
    // var quizzesCollection = db.GetCollection<QuizEntity>("quizzes");

    // Migrate SQL
    var sqlDb = scope.ServiceProvider.GetRequiredService<UserDbContext>();
    sqlDb.Database.Migrate();
}

// Configure the HTTP request pipeline.
app.MapGrpcService<UserService>();

app.MapGet("/", () => "Communication with gRPC endpoints must be made through a gRPC client. To learn how to create a client, visit: https://go.microsoft.com/fwlink/?linkid=2086909");

app.Run();
