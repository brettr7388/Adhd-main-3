# OAuth Service Documentation

## Overview

`OAuthService` is a gRPC service that handles OAuth 2.0 authentication flows for Canvas LMS integration. It manages the complete authentication lifecycle including generating OAuth URLs, exchanging authorization codes for tokens, and refreshing expired tokens. This service is a critical component that bridges Canvas's OAuth provider with the microservice's JWT-based authentication system.

---

## Class Structure

```csharp
public class OAuthService : OAuth.OAuthBase
```

The service implements the `OAuth.OAuthBase` gRPC interface and provides the server-side implementation for OAuth operations.

---

## Dependencies

- **ILogger<OAuthService>**: Logs service operations and authentication events
- **IOAuthFlow**: Handles OAuth 2.0 flow interactions with Canvas provider
- **ITokenExchange**: Manages token registration and conversion
- **IJwtHandler**: Creates, validates, and manages JWT tokens for internal authentication

---

## Constructor

```csharp
public OAuthService(ILogger<OAuthService> logger, IOAuthFlow oauthHandler, 
                    ITokenExchange tokenExchange, IJwtHandler jwtHandler)
```

**Initialization**:
- Stores all dependencies
- Logs service startup for monitoring

---

## Methods

### GetOAuthUrl(GetOAuthUrlRequest request, ServerCallContext context)

**Purpose**: Generates and returns a Canvas OAuth authorization URL for client login

**Parameters**:
- `request`: GetOAuthUrlRequest (request details, unused in current implementation)
- `context`: ServerCallContext for gRPC metadata

**Returns**: `Task<GetOAuthUrlReply>` containing the OAuth authorization URL

**Process**:
1. Calls `OAuthHandler.GenerateOAuthUrl()` to create a Canvas OAuth URL
2. Logs the URL generation event
3. Returns the URL to the client

**Client Usage**:
- Client receives the OAuth URL
- Redirects user to Canvas authorization endpoint
- User logs in and authorizes the application
- Canvas redirects back with authorization code

**Example Response**:
```
https://canvas.instructure.com/login/oauth2/auth?client_id=...&response_type=code&redirect_uri=...&state=...
```

---

### ExchangeCodeForToken(ExchangeCodeForTokenRequest request, ServerCallContext context)

**Purpose**: Exchanges Canvas authorization code for access and refresh tokens, then registers them in the system

**Parameters**:
- `request`: ExchangeCodeForTokenRequest containing:
  - `Code`: Authorization code from Canvas OAuth redirect
- `context`: ServerCallContext for gRPC metadata

**Returns**: `Task<ExchangeCodeForTokenResponse>` containing JWT tokens and metadata

**Process**:
1. **OAuth Exchange**: Calls `OAuthHandler.ExchangeCodeForToken(request.Code)`
   - Sends code to Canvas provider
   - Receives Canvas access token and refresh token
2. **Token Registration**: Calls `TokenExchange.RegisterToken(TokenRecord)`
   - Registers Canvas tokens in the system
   - Generates internal JWT access token
   - Generates internal JWT refresh token
3. **Response**: Returns JWT tokens with metadata

**Response Fields**:
- `AccessToken`: JWT access token for API calls (short-lived, ~15 minutes)
- `RefreshToken`: JWT refresh token for obtaining new access tokens
- `ExpiresIn`: Access token expiration time in seconds
- `Id`: User identifier from Canvas
- `IssueTimeInUnix`: Unix timestamp when token was issued

**Error Handling**:
- Implicit error handling if Canvas exchange fails (propagates to gRPC error)
- Implicit error handling if token registration fails

**Typical Flow**:
```
Client has authorization code from Canvas redirect
        ↓
Calls ExchangeCodeForToken with code
        ↓
Service exchanges with Canvas provider
        ↓
Service registers token and creates JWT
        ↓
Client receives JWT tokens for authenticated requests
```

---

### RefreshToken(RefreshTokenRequest request, ServerCallContext context)

**Purpose**: Generates a new access token using a valid refresh token without requiring re-authentication

**Parameters**:
- `request`: RefreshTokenRequest containing:
  - `RefreshToken`: Current refresh token (JWT format)
- `context`: ServerCallContext for gRPC metadata

**Returns**: `Task<RefreshTokenResponse>` containing new access token and metadata

**Process**:
1. **Validation**: Verifies refresh token validity
   - Calls `JwtHandler.VerifyRefreshToken(request.RefreshToken)`
   - Throws `RpcException` with `StatusCode.Unauthenticated` if invalid
2. **User Extraction**: Retrieves user ID from refresh token
   - Calls `JwtHandler.FetchIdFromToken(request.RefreshToken)`
3. **Token Generation**: Creates new access token
   - Calls `JwtHandler.CreateAccessToken(id)`
4. **Metadata**: Calculates expiration and issue time
   - `ExpiresIn`: 15 minutes (900 seconds)
   - `IssueTimeInUnix`: Current UTC time as Unix timestamp

**Response Fields**:
- `AccessToken`: New JWT access token
- `ExpiresIn`: 900 seconds (15 minutes)
- `IssueTimeInUnix`: Token issue time as Unix timestamp

**Error Handling**:
- **Invalid Refresh Token**: Throws `RpcException` with `Unauthenticated` status
  - Client should trigger re-authentication flow

**Typical Usage**:
```
Client's access token is expiring
        ↓
Calls RefreshToken with stored refresh token
        ↓
Service validates and generates new access token
        ↓
Client receives new token without re-login
```

---

## Authentication Flow Diagram

```
┌─────────────────────────────────────────────────────┐
│ Initial Authentication                              │
└─────────────────────────────────────────────────────┘

Client                  OAuthService              Canvas Provider
  │                         │                           │
  │─ GetOAuthUrl ──────────→│                           │
  │                         │─ GenerateOAuthUrl ──────→│
  │ ← OAuth URL ────────────│                           │
  │                         │                           │
  │─ Redirect to URL ───────────────────────────────────→│
  │                         │                           │
  │←──── Auth Code ─────────────────────────────────────│
  │                         │                           │
  │─ ExchangeCodeForToken ─→│                           │
  │   (with code)           │─ Exchange Code ─────────→│
  │                         │← Token Response ────────→│
  │                         │                           │
  │                         │─ RegisterToken ────────→ DB
  │                         │                           │
  │ ← JWT Tokens ──────────→│
  │                         │

┌─────────────────────────────────────────────────────┐
│ Token Refresh                                       │
└─────────────────────────────────────────────────────┘

Client              OAuthService
  │                     │
  │─ RefreshToken ─────→│
  │  (refresh token)    │
  │                     │─ Verify Token
  │                     │─ Extract User ID
  │                     │─ Create Access Token
  │ ← New Access Token ─│
  │                     │
```

---

## Integration Points

### With IOAuthFlow
- Used for Canvas provider communication
- Generates OAuth URLs
- Exchanges authorization codes for Canvas tokens

### With ITokenExchange
- Registers Canvas tokens in the system database
- Generates JWT representations of tokens
- Manages token lifecycle

### With IJwtHandler
- Validates refresh tokens
- Extracts user information from tokens
- Creates new access tokens

---

## Security Considerations

- **No Middleware Bypass**: OAuth service is excluded from Canvas middleware but implements its own validation
- **Refresh Token Validation**: Refresh tokens are cryptographically verified before generating new access tokens
- **Token Expiration**: Access tokens are short-lived (15 minutes) to limit exposure
- **Error Messages**: Invalid refresh tokens return generic `Unauthenticated` status without revealing token structure
- **Logging**: Operations are logged for audit trails

---

## State Management

The service is stateless and relies on external services:
- Token state is managed by `ITokenExchange` (typically in a database)
- JWT verification uses `IJwtHandler` which maintains secret keys
- OAuth provider state is managed by Canvas

---

## Error Codes

| Scenario | Status Code | Message |
|----------|-------------|---------|
| Invalid refresh token | `Unauthenticated` | "Invalid refresh token." |
| Canvas provider failure | (from IOAuthFlow) | Provider-specific error |
| Registration failure | (from ITokenExchange) | Failure details |

---

## Usage Examples

### Client: Initial Login
```
1. Call GetOAuthUrl()
2. Redirect user to returned URL
3. User authorizes on Canvas
4. Canvas redirects with authorization code
5. Call ExchangeCodeForToken(code)
6. Receive JWT tokens for authenticated API calls
```

### Client: Token Refresh
```
1. Access token approaching expiration
2. Call RefreshToken(refresh_token)
3. Receive new access token
4. Continue API calls without re-authentication
```