using DotNetEnv;
using Microsoft.Extensions.Options;
using Serilog;
using LiteDB;

using Jwt.Strategies.Hashing;
using Jwt.Strategies.Database;
using Jwt.JwtHandler;

using GrpcPing;
using GrpcOAuth;

using Canvas.OAuth;
using Canvas.TokenExchange;
using Canvas.DataFetcher;
using Canvas.TokenExchange.Database;
using GrpcCanvas;
using GrpcValidation;

// Fetch env variables 
var root = Directory.GetParent(Directory.GetCurrentDirectory())?.Parent?.FullName;
var envPath = root != null ? Path.Combine(root, ".env") : null;

if (File.Exists(".env")) {
    Env.Load();
} else if (envPath != null && File.Exists(envPath)) {
    Env.Load(envPath);
} else {
    Console.WriteLine("WARNING: .env file not found.");
}

// Serilog's logger is global and called "Log.Logger"
Log.Logger = new LoggerConfiguration()
    .MinimumLevel.Information()
    .Enrich.FromLogContext()
    .WriteTo.Console()
    .WriteTo.Async(a => a.File("Logs/AuthServiceLogs.log"))
    .CreateLogger();

var builder = WebApplication.CreateBuilder(args);
builder.Logging.ClearProviders();
builder.Logging.AddSerilog(Log.Logger);

// Configure gRPC and dependency injections for it.
builder.Services.AddGrpc(options =>
{
    options.Interceptors.Add<CanvasServiceMiddleware>();
});
builder.Services.Configure<OAuthOptions>(
    builder.Configuration.GetSection("OAuth")
);
builder.Services.AddScoped<IOAuthFlow, OAuthHandler>();

// Inject the databases
builder.Services.AddSingleton<ILiteDatabase>(_ =>
{
    var rawPath = builder.Configuration["LiteDb:DatabasePath"]!;
    var dbPath = Path.IsPathRooted(rawPath)
        ? rawPath
        : Path.Combine(builder.Environment.ContentRootPath, rawPath);

    var dir = Path.GetDirectoryName(dbPath);
    if (!string.IsNullOrEmpty(dir))
        Directory.CreateDirectory(dir);

    return new LiteDatabase($"Filename={dbPath}");
});

builder.Services.AddSingleton<IJwtDatabase>(sp =>
        new LiteDbJwtDb(sp.GetRequiredService<ILiteDatabase>()));

builder.Services.AddSingleton<ITokenExchangeDb>(sp =>
        new LiteDbTokExDb(sp.GetRequiredService<ILiteDatabase>()));

// Hasher 
builder.Services.AddSingleton<IHashObject>(sp =>
{
    var hashSecret = builder.Configuration["Jwt:HashKey"]
        ?? throw new InvalidOperationException("Missing Jwt:HashKey");
    return new HmacShaHasher(hashSecret);
});

// Jwt handler
builder.Services.AddSingleton<IJwtHandler>(sp =>
{
    var hasher = sp.GetRequiredService<IHashObject>();
    var db = sp.GetRequiredService<IJwtDatabase>();

    var signingSecret = builder.Configuration["Jwt:PrivateKey"]
        ?? throw new InvalidOperationException("Missing Jwt:PrivateKey");

    var logger = sp.GetRequiredService<ILogger<JwtHandler>>();

    return new JwtHandler(logger, hasher, signingSecret, db);
});

// Token exchange 
builder.Services.AddScoped<ITokenExchange>(sp =>
{
    var jwt = sp.GetRequiredService<IJwtHandler>();
    var opts = sp.GetRequiredService<IOptions<OAuthOptions>>();
    var db = sp.GetRequiredService<ITokenExchangeDb>();
    var logger = sp.GetRequiredService<ILogger<TokenExchangeHandler>>();

    return new TokenExchangeHandler(logger, jwt, opts, db);
});

// Data fetcher
builder.Services.AddScoped<IDataFetcher>(sp =>
{
    var opts = sp.GetRequiredService<IOptions<OAuthOptions>>();
    var tokEx = sp.GetRequiredService<ITokenExchange>();
    var logger = sp.GetRequiredService<ILogger<DataFetcher>>();

    return new DataFetcher(logger, opts, tokEx);
});


// Build the app and map gRPC endpoints
var app = builder.Build();
if (app.Environment.IsDevelopment())
{
    app.UseHttpsRedirection();
}
app.MapGrpcService<PingService>();
app.MapGrpcService<OAuthService>();
app.MapGrpcService<CanvasService>();
app.MapGrpcService<ValidationService>();

try
{    
    app.Run();
}
finally
{
    Log.CloseAndFlush();
}
