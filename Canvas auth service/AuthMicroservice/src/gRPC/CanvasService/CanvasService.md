# Canvas Service Documentation

## Overview

This directory contains the core gRPC service implementation for Canvas LMS integration, including the main service handler and authentication middleware. The service provides endpoints for fetching course information and relies on JWT-based authentication for secure access.

---

## CanvasService.cs

### Purpose

`CanvasService` is a gRPC service implementation that handles requests to fetch Canvas LMS course data. It implements the `Canvas.CanvasBase` interface and serves as the primary endpoint for Canvas-related operations.

### Class Structure

```csharp
public class CanvasService : Canvas.CanvasBase
```

### Dependencies

- **ILogger<CanvasService>**: Dependency-injected logger for recording service operations
- **IDataFetcher**: Handles communication with Canvas LMS API to retrieve course data

### Key Methods

#### FetchClasses(FetchClassRequest request, ServerCallContext context)

**Purpose**: Retrieves the current courses/classes for an authenticated user

**Parameters**:
- `request`: FetchClassRequest object containing the request details
- `context`: ServerCallContext providing access to request metadata and user state

**Returns**: `Task<FetchClassReply>` containing a list of class records

**Flow**:
1. Extracts JWT token and user ID from the gRPC context (populated by middleware)
2. Calls `DataFetcher.GetCurrentCourses()` to retrieve courses from Canvas
3. Maps each `CourseRecord` to a `ClassRecord` with:
   - `Id`: Course identifier
   - `Name`: Course name
   - `Time`: End time converted to Protocol Buffer Timestamp format
4. Returns the populated `FetchClassReply`

**Authentication**: Requires valid JWT token in request context (validated by middleware before reaching this service)

---

## CanvasServiceMiddleware.cs

### Purpose

`CanvasServiceMiddleware` is a gRPC interceptor that provides authentication and authorization for Canvas service endpoints. It validates incoming requests, extracts authentication information, and injects user context for downstream handlers.

### Class Structure

```csharp
public class CanvasServiceMiddleware : Interceptor
```

### Dependencies

- **ILogger<CanvasServiceMiddleware>**: Logging for authentication events
- **IJwtHandler**: Handles JWT token validation and extraction of user claims

### Key Methods

#### UnaryServerHandler<TRequest, TResponse>(...)

**Purpose**: Intercepts all incoming gRPC requests and applies authentication logic

**Process**:
1. **Path Filtering**: Checks if the request should skip authentication (OAuth and Ping services)
2. **Token Extraction**: Retrieves JWT from `Authorization` header
3. **User Identification**: Extracts user ID from JWT token
4. **Context Population**: Stores JWT and user ID in `ServerCallContext.UserState`
5. **Request Continuation**: Passes request to the appropriate service handler

#### GetJwt(ServerCallContext context)

**Purpose**: Extracts and validates JWT token from request headers

**Validation Steps**:
1. Checks for presence of `authorization` header
   - Throws `RpcException` with `StatusCode.Unauthenticated` if missing
2. Validates header starts with `Bearer ` prefix
   - Throws `RpcException` with `StatusCode.Unauthenticated` if invalid scheme
3. Extracts and trims the token value

**Returns**: Clean JWT token string

#### IgnorePaths(ServerCallContext context)

**Purpose**: Determines if authentication should be bypassed for specific endpoints

**Skipped Paths**:
- `/oauth.OAuth/*`: OAuth service endpoints (used for initial authentication)
- `/ping.Ping/*`: Health check/ping endpoints

**Returns**: `true` if authentication should be skipped, `false` otherwise

### Error Handling

The middleware throws `RpcException` with `StatusCode.Unauthenticated` for:
- Missing Authorization header
- Invalid Authorization scheme (must be `Bearer`)

These exceptions are logged at the `Critical` level for security monitoring.

---

## Integration Flow

```
Incoming gRPC Request
        ↓
CanvasServiceMiddleware (UnaryServerHandler)
        ↓
Check if path should be ignored (OAuth/Ping)
        ↓
Extract JWT from Authorization header
        ↓
Validate and extract user ID from JWT
        ↓
Populate ServerCallContext.UserState
        ↓
Route to CanvasService.FetchClasses (or other handlers)
        ↓
Service uses context to access JWT and userId
```

---

## Usage Example

A client would:
1. Obtain a JWT token through the OAuth service
2. Make a gRPC call to `Canvas.FetchClasses()` with header: `Authorization: Bearer <jwt_token>`
3. Middleware validates token and extracts user info
4. Service retrieves courses for the authenticated user
5. Response is returned with course list

---

## Security Considerations

- **JWT Validation**: Token validation occurs in middleware before reaching the service
- **Middleware Bypass**: OAuth and Ping endpoints bypass JWT validation (necessary for initial authentication and health checks)
- **User Context**: User ID is extracted once in middleware and reused by services
- **Logging**: Authentication failures are logged at Critical level for security auditing