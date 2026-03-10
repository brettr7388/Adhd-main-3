# Canvas Module Documentation

## Overview

The Canvas module is responsible for managing all interactions with the Canvas LMS API, including OAuth authentication flows, token management, and course data retrieval. It's organized into three main subsystems: **DataFetcher**, **OAuthFlow**, and **TokenExchange**.

```
Canvas Module
├── DataFetcher/        → Fetch course data from Canvas API
├── OAuthFlow/          → Handle Canvas OAuth 2.0 authentication
└── TokenExchange/      → Manage Canvas tokens and JWT conversion
```

---

## Architecture Overview

### Data Flow

```
Client Request (with JWT)
        ↓
OAuthService / CanvasService
        ↓
TokenExchange (JWT → Canvas Token)
        ↓
DataFetcher (Canvas API Call)
        ↓
Canvas API
        ↓
Response back through layers
```

---

# DataFetcher Module

## Purpose

The DataFetcher module retrieves course information from Canvas LMS API and caches results for performance optimization.

---

## IDataFetcher Interface

**Location**: [DataFetcher/IDataFetcher.cs](DataFetcher/IDataFetcher.cs)

```csharp
public interface IDataFetcher
{
    public Task<List<CourseRecord>> GetCurrentCourses(string id, string JwtToken);
}
```

**Responsibility**: Defines contract for fetching course data from Canvas.

### Methods

#### GetCurrentCourses(string id, string JwtToken)

**Parameters**:
- `id`: User ID from Canvas
- `JwtToken`: JWT token for accessing internal resources

**Returns**: `Task<List<CourseRecord>>` - List of current active courses

---

## CourseRecord

**Location**: [DataFetcher/CourseRecord.cs](DataFetcher/CourseRecord.cs)

```csharp
public record CourseRecord(
    long Id,
    string? Name,
    string? CourseCode,
    DateTimeOffset? StartAt,
    DateTimeOffset? EndAt
);
```

**Purpose**: Represents a Canvas course with JSON serialization support.

### Properties

| Property | Type | Description |
|----------|------|-------------|
| `Id` | `long` | Canvas course ID |
| `Name` | `string?` | Course name (nullable) |
| `CourseCode` | `string?` | Course code like "CS101" (nullable) |
| `StartAt` | `DateTimeOffset?` | Course start date in UTC (nullable) |
| `EndAt` | `DateTimeOffset?` | Course end date in UTC (nullable) |

**JSON Mapping**: Uses JsonPropertyName attributes for Canvas API response deserialization
- `"id"` → `Id`
- `"name"` → `Name`
- `"course_code"` → `CourseCode`
- `"start_at"` → `StartAt`
- `"end_at"` → `EndAt`

---

## DataFetcher Implementation

**Location**: [DataFetcher/DataFetcher.cs](DataFetcher/DataFetcher.cs)

### Class Structure

```csharp
public class DataFetcher : IDataFetcher
```

### Dependencies

- **ILogger<DataFetcher>**: Logging service
- **OAuthOptions**: Canvas API configuration (URL, client credentials)
- **ITokenExchange**: Token management service
- **ICache<List<CourseRecord>>**: LRU cache for course lists (100 items, 3-day TTL)

### Constructor

```csharp
public DataFetcher(ILogger<DataFetcher> logger, IOptions<OAuthOptions> options, 
                   ITokenExchange tokenExchange)
```

**Initialization**:
- Creates LRU cache with capacity 100, TTL 3 days (259,200 seconds)
- Stores configuration and dependencies

### Public Methods

#### GetCurrentCourses(string id, string JwtToken)

**Purpose**: Retrieves active courses for a user with caching.

**Process**:
1. **Cache Check**: Attempts to retrieve from cache using user ID
   - If found: Returns cached list immediately
   - If miss: Proceeds to fetch from Canvas
2. **Canvas Request**: Calls `RequestInfoFromCanvas()` to fetch courses
   - Endpoint: `/api/v1/courses?per_page=100`
   - Per page limit: 100 courses per request
3. **Course Filtering**: Calls `filerCourses()` to process raw response
4. **Cache Update**: Adds filtered courses to cache for future requests
5. **Error Handling**: Logs warnings but returns empty list on failure

**Cache Behavior**:
```
Cache hit (most common):
  User → Cache hit → Return cached courses [~1ms]

Cache miss (first request or expired):
  User → Canvas API → Filter → Cache → Return [~500-1000ms]
```

### Private Methods

#### RequestInfoFromCanvas(string id, string JwtToken, string link)

**Purpose**: Makes authenticated HTTP requests to Canvas API with token refresh.

**Parameters**:
- `id`: User ID
- `JwtToken`: Internal JWT token
- `link`: API endpoint (relative path)

**Process**:
1. **Token Exchange**: Gets Canvas access token from JWT using `TokenExchange`
2. **HTTP Setup**: Creates HttpClient with Canvas base URL and Bearer authorization
3. **Request**: Sends GET request to Canvas API
4. **Unauthorized Handling**: If receives 401 status:
   - Generates new Canvas token via `TokenExchange.GenerateNewToken()`
   - Retries request with refreshed token
   - Logs token refresh attempt
5. **Validation**: Ensures successful HTTP status
6. **Return**: Returns response body as string

**Error Scenarios**:
- Network errors: Propagates exception
- 401 Unauthorized after retry: Propagates exception
- Other HTTP errors: Throws via `EnsureSuccessStatusCode()`

#### filerCourses(string body)

**Purpose**: Parses and filters Canvas courses by business rules.

**Process**:
1. **Null Check**: Returns empty list if body is empty or null
2. **Deserialization**: Parses JSON into CourseRecord list
3. **Filter Criteria**: Keeps only courses matching:
   - Has an end date (`EndAt` is not null)
   - End date is in the future (not yet concluded)
   - Has a name (not empty/whitespace)
   - Course code matches pattern: **3 letters + 1+ digits** (e.g., "CS101", "MATH201")

**Regex Pattern**:
```regex
^[A-Za-z]{3}\d
```
Matches courses starting with exactly 3 letters followed by at least 1 digit.

**Example Filtering**:
```
Input:  [CS101, CS, MATH201, OLD101 (ended), CS101 (ended)]
Output: [CS101, MATH201] (only CS101 and MATH201 match all criteria)
```

---

# OAuthFlow Module

## Purpose

Manages Canvas OAuth 2.0 authentication, generating authorization URLs and exchanging authorization codes for tokens.

---

## OAuthOptions Configuration

**Location**: [OAuthFlow/OAuthOptions.cs](OAuthFlow/OAuthOptions.cs)

```csharp
public sealed class OAuthOptions
{
    public string CanvasUrl { get; init; } = default!;
    public string ClientId { get; init; } = default!;
    public string ClientSecret { get; init; } = default!;
    public string CallbackUrl { get; init; } = default!;
}
```

**Purpose**: Configuration model for Canvas OAuth provider settings.

### Properties

| Property | Description |
|----------|-------------|
| `CanvasUrl` | Canvas instance base URL (e.g., https://canvas.instructure.com) |
| `ClientId` | OAuth app client ID from Canvas |
| `ClientSecret` | OAuth app client secret (keep secure!) |
| `CallbackUrl` | Redirect URI for OAuth callback |

**Typical Configuration** (appsettings.json):
```json
{
  "OAuthOptions": {
    "CanvasUrl": "https://canvas.instructure.com",
    "ClientId": "your_client_id",
    "ClientSecret": "your_client_secret",
    "CallbackUrl": "https://yourdomain.com/callback"
  }
}
```

---

## OAuthTokenRecord

**Location**: [OAuthFlow/OAuthTokenRecord.cs](OAuthFlow/OAuthTokenRecord.cs)

```csharp
public record OAuthTokenRecord(
    string accessToken,
    string refreshToken,
    int expiresIn,
    string id,
    long issueTimeInUnix
);
```

**Purpose**: Represents a Canvas OAuth token response.

### Properties

| Property | Type | Description |
|----------|------|-------------|
| `accessToken` | `string` | Canvas access token for API calls |
| `refreshToken` | `string` | Canvas refresh token for obtaining new access tokens |
| `expiresIn` | `int` | Access token lifetime in seconds (typically 3600 = 1 hour) |
| `id` | `string` | Canvas user ID |
| `issueTimeInUnix` | `long` | Unix timestamp when token was issued |

---

## IOAuthFlow Interface

**Location**: [OAuthFlow/IOAuthFlow.cs](OAuthFlow/IOAuthFlow.cs)

```csharp
public interface IOAuthFlow
{
    public string GenerateOAuthUrl();
    public Task<OAuthTokenRecord> ExchangeCodeForToken(string code);
}
```

**Responsibility**: Defines Canvas OAuth operations.

### Methods

#### GenerateOAuthUrl()

Returns: Canvas authorization URL for user login

#### ExchangeCodeForToken(string code)

Parameters: Authorization code from Canvas redirect
Returns: OAuth token record with Canvas tokens

---

## OAuthHandler Implementation

**Location**: [OAuthFlow/OAuthHandler.cs](OAuthFlow/OAuthHandler.cs)

### Class Structure

```csharp
public class OAuthHandler : IOAuthFlow
```

### Dependencies

- **OAuthOptions**: Canvas OAuth configuration
- **ILogger<OAuthHandler>**: Logging service

### Methods

#### GenerateOAuthUrl()

**Purpose**: Creates Canvas authorization URL for user authentication.

**Implementation**:
```csharp
return $"{Options.CanvasUrl}/login/oauth2/auth?client_id={Options.ClientId}&response_type=code&redirect_uri={Options.CallbackUrl}";
```

**Example Output**:
```
https://canvas.instructure.com/login/oauth2/auth?
  client_id=abc123&
  response_type=code&
  redirect_uri=https://yourdomain.com/callback
```

**Usage Flow**:
1. Client requests OAuth URL from OAuthService
2. Client receives URL
3. User clicks link and is redirected to Canvas
4. User logs in and authorizes application
5. Canvas redirects to callback URL with `code` parameter

---

#### ExchangeCodeForToken(string code)

**Purpose**: Exchanges authorization code from Canvas for access/refresh tokens.

**Parameters**:
- `code`: Authorization code from Canvas redirect

**Returns**: `Task<OAuthTokenRecord>` with Canvas tokens

**Process**:

1. **Validation**: Checks if code is empty
   - Returns empty token record on empty code (logged as warning)

2. **Token Request**: Builds POST request body
   ```csharp
   {
     "grant_type": "authorization_code",
     "code": "<code>",
     "redirect_uri": "<callback_url>",
     "client_id": "<client_id>",
     "client_secret": "<client_secret>"
   }
   ```

3. **HTTP Request**: Sends POST to Canvas token endpoint
   - Endpoint: `{CanvasUrl}/login/oauth2/token`
   - Content: Form URL encoded

4. **Response Parsing**: Extracts from JSON response
   - `access_token`: Canvas access token
   - `refresh_token`: Canvas refresh token
   - `expires_in`: Token expiration in seconds
   - `user.id`: Canvas user ID

5. **Token Creation**: Constructs OAuthTokenRecord with:
   - Current Unix timestamp as issue time
   - Extracted values from Canvas response

6. **Error Handling**: 
   - Returns empty/invalid record on any exception
   - Logs warnings with exception details
   - Does not throw exceptions (handles internally)

**Error Response** (on failure):
```csharp
new OAuthTokenRecord("", "", default, "", default)
```

**Example Flow**:
```
Canvas redirects → callback?code=xyz123
       ↓
ExchangeCodeForToken("xyz123")
       ↓
POST to Canvas /login/oauth2/token
       ↓
Receive: { access_token, refresh_token, expires_in, user.id }
       ↓
Return OAuthTokenRecord with values
```

---

# TokenExchange Module

## Purpose

Manages Canvas token lifecycle, converting between JWT and Canvas tokens, handling token refresh, and storing tokens persistently.

---

## TokenExchange Database Models

### CanvasTokenRecord

**Location**: [TokenExchange/Database/CanvasTokenRecord.cs](TokenExchange/Database/CanvasTokenRecord.cs)

```csharp
public sealed record CanvasTokenRecord(
    string Id,
    string AccessToken,
    string RefreshToken,
    long AccessTokenExpiration,
    long RefreshTokenExpiration
);
```

**Purpose**: Persistent storage model for Canvas tokens.

### Properties

| Property | Type | Description |
|----------|------|-------------|
| `Id` | `string` | Canvas user ID (primary key) |
| `AccessToken` | `string` | Current Canvas access token |
| `RefreshToken` | `string` | Canvas refresh token |
| `AccessTokenExpiration` | `long` | Unix timestamp when access token expires |
| `RefreshTokenExpiration` | `long` | Unix timestamp when refresh token expires |

---

## ITokenExchange Interface

**Location**: [TokenExchange/ITokenExchange.cs](TokenExchange/ITokenExchange.cs)

```csharp
public interface ITokenExchange
{
    public Task<OAuthTokenRecord> RegisterToken(OAuthTokenRecord canvasTokenRecord);
    public Task<string> ExchangeJwtTokenForCanvasToken(string JwtToken);
    public Task Logout(string UserId);
    public Task<string> GenerateNewToken(string UserId);
}
```

**Responsibility**: Manages Canvas token operations.

### Methods

#### RegisterToken(OAuthTokenRecord canvasTokenRecord)
Registers new Canvas tokens, generates JWT tokens

#### ExchangeJwtTokenForCanvasToken(string JwtToken)
Converts JWT to Canvas access token

#### Logout(string UserId)
Revokes all tokens for user

#### GenerateNewToken(string UserId)
Refreshes Canvas access token using refresh token

---

## ITokenExchangeDb Interface

**Location**: [TokenExchange/Database/ITokenExchangeDb.cs](TokenExchange/Database/ITokenExchangeDb.cs)

```csharp
public interface ITokenExchangeDb
{
    public Task InsertAsync(CanvasTokenRecord record, CancellationToken ct);
    public Task<CanvasTokenRecord?> GetByIdAsync(string UserId, CancellationToken ct);
    public Task RemoveByIdAsync(string UserId, CancellationToken ct);
    public bool UpdateAccessToken(string Id, string token, long expirationTime);
}
```

**Responsibility**: Database access layer for Canvas tokens.

---

## TokenExchangeDb Implementation

**Location**: [TokenExchange/Database/TokenExchangeDb.cs](TokenExchange/Database/TokenExchangeDb.cs)

### Class Structure

```csharp
public class LiteDbTokExDb : ITokenExchangeDb
```

**Database**: LiteDB (embedded NoSQL database)

### Internal LiteDbTokenDoc

```csharp
private sealed class LiteDbTokenDoc
{
    [BsonId]
    public string Id { get; set; } = default!;
    public string AccessToken { get; set; } = default!;
    public string RefreshToken { get; set; } = default!;
    public long AccessTokenExpiration { get; set; }
    public long RefreshTokenExpiration { get; set; }
}
```

Maps to CanvasTokenRecord for storage.

### Methods

#### InsertAsync(CanvasTokenRecord record, CancellationToken ct)
- **Purpose**: Inserts or updates token record (upsert)
- **Collection**: "canvas_refresh_tokens"
- **Operation**: Synchronous (wrapped in completed task)

#### GetByIdAsync(string UserId, CancellationToken ct)
- **Purpose**: Retrieves token by user ID
- **Returns**: CanvasTokenRecord or null if not found
- **Query**: Finds by `Id` field

#### RemoveByIdAsync(string UserId, CancellationToken ct)
- **Purpose**: Deletes token record for user
- **Operation**: DeleteMany (handles multiple matches gracefully)

#### UpdateAccessToken(string Id, string token, long expirationTime)
- **Purpose**: Updates Canvas access token and expiration
- **Parameters**:
  - `Id`: User ID
  - `token`: New Canvas access token
  - `expirationTime`: Additional seconds until expiration
- **Calculation**: Expiration = Current UTC + expirationTime
- **Returns**: `bool` - True if updated, False if user not found

#### DebugReadAll()
- **Purpose**: Debugging utility to read all tokens
- **Returns**: Enumerable of all CanvasTokenRecords
- **Note**: For development/debugging only

---

## TokenExchangeHandler Implementation

**Location**: [TokenExchange/TokenExchangeHandler.cs](TokenExchange/TokenExchangeHandler.cs)

### Class Structure

```csharp
public class TokenExchangeHandler : ITokenExchange
```

### Dependencies

- **ILogger<TokenExchangeHandler>**: Logging service
- **IJwtHandler**: JWT token creation and validation
- **OAuthOptions**: Canvas API configuration
- **ITokenExchangeDb**: Database access for tokens
- **ICache<CanvasTokenRecord>**: Token cache (100 items, 1 hour TTL)

### Constructor

```csharp
public TokenExchangeHandler(ILogger<TokenExchangeHandler> logger, IJwtHandler JwtHandler, 
                            IOptions<OAuthOptions> Options, ITokenExchangeDb db)
```

**Initialization**:
- Creates token cache: 100 items, 3600 seconds (1 hour) TTL
- Initializes CancellationTokenSource for database operations

### Public Methods

#### RegisterToken(OAuthTokenRecord canvasTokenRecord)

**Purpose**: Registers new Canvas tokens and generates JWT replacements.

**Process**:

1. **Create Database Record**:
   ```csharp
   var dbEntry = new CanvasTokenRecord
   (
       canvasTokenRecord.id,
       canvasTokenRecord.accessToken,
       canvasTokenRecord.refreshToken,
       canvasTokenRecord.issueTimeInUnix + canvasTokenRecord.expiresIn,      // Access token expiration
       canvasTokenRecord.issueTimeInUnix + (90 * 24 * 60 * 60)              // Refresh token 90 days
   );
   ```
   - Access token expires: Now + Canvas expiresIn (typically 1 hour)
   - Refresh token expires: Now + 90 days

2. **Persist to Database**: Inserts/upserts record to LiteDB

3. **Cache Token**: Adds to local LRU cache for quick retrieval

4. **Generate JWT Tokens**:
   - Access token: Via `JwtHandler.CreateAccessToken()`
   - Refresh token: Via `JwtHandler.CreateRefreshToken()`
   - TTL: 15 minutes (900 seconds)
   - Issue time: Current UTC Unix timestamp

5. **Return**: OAuthTokenRecord with JWT tokens

**Response**:
```csharp
{
  accessToken: "JWT_ACCESS_TOKEN",
  refreshToken: "JWT_REFRESH_TOKEN",
  expiresIn: 900,                    // 15 minutes
  id: "<canvas_user_id>",
  issueTimeInUnix: 1705715400
}
```

---

#### ExchangeJwtTokenForCanvasToken(string JwtToken)

**Purpose**: Converts internal JWT to Canvas access token.

**Process**:

1. **Validate JWT**: Calls `JwtHandler.VerifyAccessToken()`
   - Returns `"STALE_JWT_TOKEN"` if invalid

2. **Extract User ID**: Calls `JwtHandler.FetchIdFromToken()`

3. **Check Cache**: Attempts to retrieve from token cache
   - If cache hit and token not expired: Returns Canvas access token
   - If cache miss or expired: Proceeds to database

4. **Fetch from Database**: Calls `Db.GetByIdAsync()`
   - If null: Logs warning, throws InvalidOperationException (cache/db mismatch)
   - If found: Returns Canvas access token

**Error Cases**:
- Invalid JWT: Returns "STALE_JWT_TOKEN"
- Missing in database: Throws InvalidOperationException
- Database error: Propagates exception

**Token Flow**:
```
JWT Token → Validate → Extract ID → Check Cache/DB → Canvas Token
```

---

#### GenerateNewToken(string UserId)

**Purpose**: Refreshes Canvas access token using stored refresh token.

**Process**:

1. **Fetch from Database**: Gets current token record
   - Returns "FAILED_TO_GENERATE_TOKEN" if not found

2. **Refresh Request**: Sends POST to Canvas with refresh token
   ```
   POST {CanvasUrl}/login/oauth2/token
   {
     grant_type: "refresh_token",
     client_id: "<client_id>",
     client_secret: "<client_secret>",
     refresh_token: "<stored_refresh_token>"
   }
   ```

3. **Extract New Token**: Parses JSON response for new access_token

4. **Update Database**: Calls `Db.UpdateAccessToken()`
   - Calculates new expiration: Current UTC + 1 second (hardcoded)
   - Returns "FAILED_TO_GENERATE_TOKEN" on update failure

5. **Return**: New Canvas access token

**Error Handling**:
- No token in database: Logs warning, returns error string
- Canvas request fails: Catches exception, logs, returns error string
- Database update fails: Logs warning, returns error string

**Note**: Update calculation uses hardcoded `expirationTime = 1` (1 second), which may be a bug

---

#### Logout(string UserId)

**Purpose**: Revokes all tokens for user on logout.

**Process**:

1. **Remove from Cache**: Calls `CanvasTokenCache.Remove()`

2. **Parallel Operations**:
   - Delete from database: `Db.RemoveByIdAsync()`
   - Revoke refresh token: `JwtHandler.RevokeRefreshToken()`

3. **Await Completion**: Waits for all operations via `Task.WhenAll()`

**Cleanup**:
- Canvas tokens: Removed from database
- Refresh tokens: Revoked internally by JwtHandler
- Cache: Cleared for user
- Result: User must re-authenticate

---

## Token Lifecycle

```
Timeline Example:
├── 0s: User authenticates with Canvas
│      └─ Receives Canvas tokens (1 hour expiry, 90 day refresh)
│      └─ Stored in database
│      └─ Generates JWT (15 min expiry)
│
├─ 15m: JWT expires
│       └─ Client must refresh using refresh token
│       └─ OAuthService.RefreshToken() generates new JWT
│
├─ 1h: Canvas access token expires
│      └─ DataFetcher gets 401 response
│      └─ Calls GenerateNewToken()
│      └─ Refresh token used to get new Canvas access token
│
├─ 90d: Canvas refresh token expires
│       └─ User must re-authenticate
│       └─ OAuthService.ExchangeCodeForToken() gets new tokens
│
└─ User Logout:
   └─ Logout() called
   └─ All tokens revoked/deleted
   └─ User must re-authenticate
```

---

## Caching Strategy

The module uses two levels of caching:

### 1. Canvas Token Cache (In-Memory)
- **Location**: TokenExchangeHandler
- **Capacity**: 100 users
- **TTL**: 1 hour
- **Purpose**: Fast repeated access to same user's Canvas token
- **Eviction**: LRU policy

### 2. Course List Cache (In-Memory)
- **Location**: DataFetcher
- **Capacity**: 100 users
- **TTL**: 3 days
- **Purpose**: Minimize Canvas API calls for course lists
- **Eviction**: LRU policy

### 3. Persistent Storage (LiteDB)
- **Purpose**: Survive application restart
- **Collection**: "canvas_refresh_tokens"
- **Key**: User ID
- **Data**: Canvas tokens and expiration times

---

## Integration Diagram

```
┌─────────────────────────────────────────────┐
│ OAuthService                                │
│ ├─ GetOAuthUrl()                            │
│ └─ ExchangeCodeForToken()  ─────────┐       │
└─────────────────────────────────────┼───────┘
                                      │
                          RegisterToken()
                                      │
                    ┌─────────────────▼──────────────┐
                    │ TokenExchangeHandler           │
                    │ ├─ RegisterToken()             │
                    │ ├─ ExchangeJwtToken..()        │
                    │ ├─ GenerateNewToken()          │
                    │ └─ Logout()                    │
                    └─────────────────┬──────────────┘
                                      │
                ┌─────────────────────┼─────────────────────┐
                │                     │                     │
           Cache Hit          DB Lookup          JWT Handler
       (Canvas Token)       (Persistent)        (Token Creation)
                │                     │                     │
                └─────────────────────┼─────────────────────┘
                                      │
                          ExchangeJwtTokenForCanvasToken()
                                      │
         ┌────────────────────────────▼────────────────────┐
         │ DataFetcher                                      │
         │ └─ GetCurrentCourses()                           │
         │    ├─ Check Cache (Course List Cache)           │
         │    └─ RequestInfoFromCanvas()                   │
         │       ├─ Exchange JWT for Canvas Token          │
         │       ├─ Call Canvas API                        │
         │       └─ Handle 401 → GenerateNewToken()        │
         └────────────────────────────┬────────────────────┘
                                      │
                              ┌───────▼────────┐
                              │ Canvas API     │
                              └────────────────┘
```

---

## Error Handling Summary

| Component | Error | Action |
|-----------|-------|--------|
| DataFetcher | Empty courses body | Return empty list |
| DataFetcher | Canvas 401 | Refresh token and retry once |
| OAuthHandler | Empty code | Return empty token record |
| OAuthHandler | Token request fails | Return empty token record, log warning |
| TokenExchange | Invalid JWT | Return "STALE_JWT_TOKEN" |
| TokenExchange | Missing in DB | Throw InvalidOperationException |
| TokenExchange | Refresh fails | Return "FAILED_TO_GENERATE_TOKEN" |

---

## Configuration Example

**appsettings.json**:
```json
{
  "OAuthOptions": {
    "CanvasUrl": "https://yourinstitution.canvas.com",
    "ClientId": "12345",
    "ClientSecret": "secret_key_here",
    "CallbackUrl": "https://yourdomain.com/auth/canvas/callback"
  }
}
```

**Program.cs**:
```csharp
builder.Services.Configure<OAuthOptions>(
    builder.Configuration.GetSection("OAuthOptions"));

// Register interfaces
builder.Services.AddScoped<IOAuthFlow, OAuthHandler>();
builder.Services.AddScoped<ITokenExchange, TokenExchangeHandler>();
builder.Services.AddScoped<IDataFetcher, DataFetcher>();
builder.Services.AddScoped<ITokenExchangeDb, LiteDbTokExDb>();
```

---

## Performance Considerations

### Bottlenecks

1. **Canvas API Calls**: ~500-1000ms per request
   - **Mitigation**: 3-day course cache reduces most calls
   
2. **Database Lookups**: ~1-10ms per query
   - **Mitigation**: 1-hour token cache reduces DB hits
   
3. **Token Refresh**: Canvas call required
   - **Mitigation**: Refresh only on 401 response
   - **Optimization**: Use 1-hour Canvas token TTL wisely

### Optimization Tips

- Monitor cache hit rates
- Adjust cache TTLs based on usage patterns
- Use pagination for large course lists
- Consider token pre-refresh before expiration (proactive)
- Batch refresh requests if multiple users need updates

---

## Related Documentation

- [Canvas Service](../CanvasService/CanvasService.md) - Service consuming this module
- [OAuth Service](../OAuthService/OAuthService.md) - Service initiating authentication
- [LRU Cache Documentation](../Cache/LruCacheDocs.md) - Cache implementation details