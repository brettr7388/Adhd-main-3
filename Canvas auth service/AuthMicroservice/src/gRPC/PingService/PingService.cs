using Grpc.Core;

namespace GrpcPing
{
    public class PingService : Ping.PingBase
    {

        private readonly ILogger<PingService> Logger;
        public PingService(ILogger<PingService> logger)
        {
            this.Logger = logger;

            logger.LogInformation("Ping gRPC service has started.");
        }

        public override Task<PingReply> Ping(PingRequest request, ServerCallContext context)
        {   
            Logger.LogInformation("A ping request has come in with the value of {value}", request.Request);
            
            return Task.FromResult(new PingReply
            {
                Reply = request.Request + 1
            });
        }
    }
}
