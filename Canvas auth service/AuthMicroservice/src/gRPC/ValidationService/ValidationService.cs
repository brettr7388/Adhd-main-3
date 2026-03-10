using Grpc.Core;
using Jwt.JwtHandler;

namespace GrpcValidation
{
    public class ValidationService : Validation.ValidationBase
    {

        private readonly ILogger<ValidationService> Logger;
        private readonly IJwtHandler JwtHandler;

        public ValidationService(ILogger<ValidationService> logger, IJwtHandler jwtHandler)
        {
            this.Logger = logger;
            this.JwtHandler = jwtHandler;

            logger.LogInformation("Validation gRPC service has started.");
        }

        public override Task<ValidateTokenReply> ValidateToken(ValidateTokenRequest request, ServerCallContext context)
        {   
            bool isValid = JwtHandler.VerifyAccessToken(request.Token);
            Logger.LogInformation("Token authorized? {isValid}", isValid);

            return Task.FromResult(new ValidateTokenReply
            {
                IsValid = isValid
            });
        }
    }
}
