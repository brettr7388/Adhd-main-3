# Ping Service Documentation

## Overview

`PingService` is a lightweight gRPC service designed to confirm connectivity and health status of the authentication microservice. It serves as a simple echo service that responds to client pings, allowing clients to verify that the server is running and responsive. This service is commonly used for health checks, load balancer verification, and connection testing.

---

## Class Structure

```csharp
public class PingService : Ping.PingBase
```

The service implements the `Ping.PingBase` gRPC interface and provides a minimal endpoint for connection verification.

---

## Dependencies

- **ILogger<PingService>**: Logs ping requests and service startup events

---

## Constructor

```csharp
public PingService(ILogger<PingService> logger)
```

**Initialization**:
- Stores the logger dependency
- Logs service startup for monitoring purposes

---

## Methods

### Ping(PingRequest request, ServerCallContext context)

**Purpose**: Responds to ping requests by echoing back an incremented value, confirming server connectivity

**Parameters**:
- `request`: PingRequest containing:
  - `Request`: An integer value to be echoed and incremented
- `context`: ServerCallContext for gRPC metadata

**Returns**: `Task<PingReply>` containing the incremented value

**Process**:
1. Receives ping request with an integer value
2. Logs the incoming ping request with the value
3. Increments the value by 1
4. Returns the incremented value in the reply

**Example**:
```
Client sends: PingRequest { Request = 5 }
Server returns: PingReply { Reply = 6 }
```

**Logging**:
- Logs all ping requests at `Information` level
- Includes the request value for tracking and debugging

---

## Use Cases

### 1. Health Checks
Clients can periodically send ping requests to verify the service is operational:
```
Client: Send ping every 30 seconds
Server: Returns incremented value
Result: Confirms service is alive
```

### 2. Load Balancer Verification
Load balancers can use ping to determine which service instances are healthy:
```
Load Balancer: Sends ping to all instances
Server: Responds with ping reply
Load Balancer: Routes traffic only to responding instances
```

### 3. Connection Testing
New clients can verify connectivity before attempting authenticated requests:
```
Client: Initial ping to test connection
Server: Returns reply
Result: Confirms gRPC connectivity works
```

### 4. Network Diagnostics
Can be used to measure latency and connection quality:
```
Client: Measures round-trip time of ping
Server: Quick response
Result: Confirms network path is functional
```

---

## Middleware Bypass

The Ping service is configured to bypass the `CanvasServiceMiddleware` authentication check. This is intentional because:

- **No Authentication Required**: Health checks should not require JWT tokens
- **Pre-Authentication Testing**: Clients need to test connectivity before obtaining tokens
- **Load Balancer Compatibility**: Load balancers typically cannot provide JWT tokens
- **Always Available**: Should work even if authentication system has issues

In `CanvasServiceMiddleware.cs`:
```csharp
if (context.Method.StartsWith("/ping.Ping/"))
{
    Logger.LogInformation("Ignored middleware for this Ping call.");
    return true;
}
```

---

## Response Behavior

The service is deterministic and predictable:
- **Input**: Integer value `N`
- **Output**: Integer value `N + 1`
- **No Side Effects**: Does not modify state or perform operations
- **Always Succeeds**: No validation or failure conditions

---

## Integration Points

### With CanvasServiceMiddleware
- Explicitly bypassed to allow unauthenticated access
- Registered as an exception path in middleware

### With gRPC Server
- Registered like other services in `Program.cs`
- Responds on the same gRPC endpoint as Canvas and OAuth services

---

## Performance Characteristics

- **Latency**: Minimal (no I/O, database, or external service calls)
- **Resource Usage**: Negligible
- **Throughput**: Can handle high volume of ping requests
- **Reliability**: Always succeeds (no failure modes)

---

## Client Usage Example

### gRPC Client (C#)
```csharp
var channel = GrpcChannel.ForAddress("http://localhost:5000");
var client = new Ping.PingClient(channel);

// Perform a ping
var response = await client.PingAsync(new PingRequest { Request = 10 });
Console.WriteLine($"Ping response: {response.Reply}"); // Output: 11
```

### Health Check Pattern
```csharp
// Periodically verify server is alive
while (true)
{
    try
    {
        var response = await client.PingAsync(new PingRequest { Request = 1 });
        if (response.Reply == 2)
        {
            Console.WriteLine("Server is healthy");
        }
    }
    catch (Exception ex)
    {
        Console.WriteLine($"Health check failed: {ex.Message}");
    }
    
    await Task.Delay(TimeSpan.FromSeconds(30));
}
```

---

## Logging

### Service Startup
```
Ping gRPC service has started.
```

### Ping Request
```
A ping request has come in with the value of {value}
```

All logs are at `Information` level for non-intrusive monitoring.

---

## Security Considerations

- **No Authentication**: Intentionally public and unauthenticated
- **Read-Only**: Does not modify any state
- **Rate Limiting**: Consider implementing rate limiting if used for legitimate traffic
- **Information Disclosure**: Does not expose sensitive information

---

## Deployment Notes

- **Essential Service**: Should always be enabled for health monitoring
- **Load Balancer Compatible**: Works with most gRPC load balancers and health check systems
- **Kubernetes Ready**: Compatible with Kubernetes gRPC liveness and readiness probes
- **Monitoring**: Log messages can be aggregated for service availability monitoring

---

## Related Services

- [Canvas Service](../CanvasService/CanvasService.md) - Requires authentication
- [OAuth Service](../OAuthService/OAuthService.md) - Authentication endpoint
- [Canvas Service Middleware](../CanvasService/CanvasServiceMiddleware.md) - Handles authentication