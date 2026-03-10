using Cache;
using Grpc.Net.Client;
using GrpcCanvas;
using GrpcLLM;
using GrpcOAuth;
using GrpcValidation;

var builder = WebApplication.CreateBuilder(args);

// CORS
builder.Services.AddCors(options =>
{
    options.AddPolicy("DevCors", policy =>
    {
        policy
            .AllowAnyOrigin()
            .AllowAnyHeader()
            .AllowAnyMethod();
    });
});


// Add services to the container.
builder.Services.AddControllers();
builder.Services.AddKeyedSingleton<ICache<char>>(
    "oauth-state",
    (sp, key) => new LruCache<char>(25, 5 * 60)
);

AppContext.SetSwitch("System.Net.Http.SocketsHttpHandler.Http2UnencryptedSupport", true);
var authServiceAddress = builder.Configuration["Grpc:AuthServiceAddress"]
    ?? throw new Exception("Could not get auth service link");
var userServiceAddress = builder.Configuration["Grpc:UserServiceAddress"]
    ?? throw new Exception("Could not get user service link");
var llmServiceAddress = builder.Configuration["Grpc:LLMServiceAddress"]
    ?? throw new Exception("Could not get LLM service link");
var quizPageUrl = builder.Configuration["Quiz:QuizPageUrl"]
    ?? throw new Exception("Could not get quiz page URL");

builder.Services.AddKeyedSingleton("quiz-page-url", quizPageUrl);

HttpClientHandler httpHandler = new HttpClientHandler();
if (builder.Environment.IsDevelopment())
{
    httpHandler.ServerCertificateCustomValidationCallback = HttpClientHandler.DangerousAcceptAnyServerCertificateValidator;
}

builder.Services.AddSingleton(sp => GrpcChannel.ForAddress(authServiceAddress, new GrpcChannelOptions { HttpHandler = httpHandler }));
builder.Services.AddKeyedSingleton("UserChannel", (sp, key) => GrpcChannel.ForAddress(userServiceAddress, new GrpcChannelOptions { HttpHandler = httpHandler }));
builder.Services.AddKeyedSingleton("LlmChannel", (sp, key) => GrpcChannel.ForAddress(llmServiceAddress, new GrpcChannelOptions { HttpHandler = httpHandler }));

builder.Services.AddSingleton(sp => new OAuth.OAuthClient(sp.GetRequiredService<GrpcChannel>()));
builder.Services.AddSingleton(sp => new Canvas.CanvasClient(sp.GetRequiredService<GrpcChannel>()));
builder.Services.AddSingleton(sp => new Validation.ValidationClient(sp.GetRequiredService<GrpcChannel>()));
builder.Services.AddSingleton(sp => new GatewayService.Protos.UserService.UserServiceClient(sp.GetRequiredKeyedService<GrpcChannel>("UserChannel")));
builder.Services.AddSingleton(sp => new Llm.LlmClient(sp.GetRequiredKeyedService<GrpcChannel>("LlmChannel")));
builder.Services.AddKeyedSingleton<ICache<Dictionary<string, object>>>(
    "handoff-tokens",
    (sp, key) => new LruCache<Dictionary<string, object>>(100, 30)
);
builder.Services.AddTransient<ValidationMiddleware>();

var app = builder.Build();

if (app.Environment.IsDevelopment())
{
    app.UseCors("DevCors");
}
else
{
    // once we have a chrome extension make "ProdCors"
    app.UseCors("DevCors");
}

app.UseAuthorization();
app.UseMiddleware<ValidationMiddleware>();
app.MapControllers();

app.Run();
