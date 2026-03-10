using Grpc.Core;
using GrpcCanvas;
using Microsoft.AspNetCore.Mvc;

namespace GatewayService.Controllers;

[ApiController]
[Route("")]
public sealed class CanvasController : ControllerBase
{
    private readonly Canvas.CanvasClient _canvasClient;

    public CanvasController(Canvas.CanvasClient canvasClient)
    {
        _canvasClient = canvasClient;
    }

    [HttpGet("classes")]
    public async Task<IActionResult> GetClasses()
    {
        string jwt = HttpContext.Items["jwt"] as string ?? "";
        
        if (string.IsNullOrWhiteSpace(jwt)) return Unauthorized();     

        var headers = new Metadata
        {
            { "authorization", "Bearer " + jwt }
        };

        var reply = await _canvasClient.FetchClassesAsync(
            new FetchClassRequest(),
            headers
        );

        return Ok(reply.ClassRecordList);
    }

        [HttpGet("assignments")]
        public async Task<IActionResult> GetAssignments()
        {
            string jwt = HttpContext.Items["jwt"] as string ?? "";
            
            if (string.IsNullOrWhiteSpace(jwt)) return Unauthorized();     

            var headers = new Metadata
            {
                { "authorization", "Bearer " + jwt }
            };

            var reply = await _canvasClient.FetchAssignmentsAsync(
                new FetchAssignmentsRequest(),
                headers
            );

            return Ok(reply.AssignmentRecordList);
        }

}
