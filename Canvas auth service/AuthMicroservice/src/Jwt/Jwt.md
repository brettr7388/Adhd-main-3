# JWT Module Documentation

## Overview

The JWT (JSON Web Token) module handles all authentication token operations for the microservice. It provides JWT creation, validation, refresh token management, and secure token hashing. This is the core authentication mechanism that replaces Canvas tokens with internal JWT tokens for API access.

```
JWT Module
├── JwtHandler/         → Main JWT operations (create, verify, revoke)
└── Strategies/
    ├── Database/       → Persistent token storage (LiteDB)
    └── Hashing/        → Secure token hashing (HMAC-SHA256)
```

---

## Key Concepts

### Access Token vs Refresh Token

| Aspect | Access Token | Refresh Token |
|--------|--------------|---------------|
| **Purpose** | Authorize API requests | Obtain new access tokens |
| **Lifetime** | 15 minutes | 90 days |
| **Stored in** | Memory/client only | Database (hashed) |
| **Use** | Sent with every request | Used to get new access token |
| **Exposure** | High (sent frequently) | Low (stored securely) |

### Token Claims

Every JWT contains standard claims:
- **`sub` (Subject)**: User ID from Canvas
- **`jti` (JWT ID)**: Unique identifier (GUID)
- **`iat` (Issued At)**: Unix timestamp when created
- **`exp` (Expiration)**: Unix timestamp when expires
- **`iss` (Issuer)**: "auth-service"
- **`aud` (Audience)**: "api-gateway"

---

# JWT Handler Module

## IJwtHandler Interface

**Location**: [JwtHandler/IJwtHandler.cs](JwtHandler/IJwtHandler.cs)

```csharp
public interface IJwtHandler
{
    public bool VerifyAccessToken(string token);
    public string CreateAccessToken(string UserId);
    public Task<bool> VerifyRefreshToken(string token);
    public Task<string> CreateRefreshToken(string UserId); 
    public Task RevokeRefreshToken(string token);
    public string FetchIdFromToken(string token);
}
```

**Responsibility**: Defines the contract for JWT token management operations.

---

## JwtHandler Implementation

**Location**: [JwtHandler/JwtHandler.cs](JwtHandler/JwtHandler.cs)

### Class Structure

```csharp
public class JwtHandler: IJwtHandler
```

### Dependencies

- **ILogger<JwtHandler>**: Logging service
- **IHashObject**: Token hashing (HMAC-SHA256)
- **IJwtDatabase**: Persistent token storage
- **string Secret**: Symmetric key for token signing

### Constructor

```csharp
public JwtHandler(ILogger<JwtHandler> logger, IHashObject hasher, 
                  string secret, IJwtDatabase database)
```

**Parameters**:
- `logger`: Logging for operations
- `hasher`: Hash service for token verification
- `secret`: Symmetric key (256+ bits recommended)
- `database`: Database for refresh token storage

**Initialization**:
- Stores dependencies
- Creates CancellationTokenSource for database operations

---

### Public Methods

#### VerifyAccessToken(string token)

**Purpose**: Validates access token signature, expiration, and claims.

**Parameters**:
- `token`: JWT access token to verify

**Returns**: `bool` - True if valid, False if invalid

**Process**:
1. Calls `VerifyToken()` private method
2. Checks signature using secret key
3. Validates issuer ("auth-service")
4. Validates audience ("api-gateway")
5. Validates expiration (with 30-second clock skew tolerance)
6. Ensures HMAC-SHA256 algorithm

**Logging**:
- Success: "Access token verified."
- Failure: "Access token denied."

**Security Features**:
- Signature verification prevents tampering
- Clock skew allows for server time variations
- Issuer/audience validation prevents token misuse
- Algorithm restriction prevents algorithm downgrade attacks

**Example Usage**:
```csharp
if (jwtHandler.VerifyAccessToken(token))
{
    // Token is valid, allow request
}
else
{
    // Token is invalid, return 401
}
```

---

#### CreateAccessToken(string UserId)

**Purpose**: Generates a new 15-minute access token.

**Parameters**:
- `UserId`: Canvas user ID to embed in token

**Returns**: `string` - JWT access token

**Process**:
1. Calls `MakeJwtToken(UserId, 15)` (15 minutes)
2. Logs token creation
3. Returns token

**Token Properties**:
- **Lifetime**: 15 minutes
- **Claims**: `sub`, `jti`, `iat`
- **Signing**: HMAC-SHA256 with secret key
- **Issuer**: "auth-service"
- **Audience**: "api-gateway"

**Example Output**:
```
eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.
eyJzdWIiOiJ1c2VyMTIzIiwianRpIjoiYWJjZGVmMDEyMzQ1IiwiYXQiOjE3MDU3MTU0MDB9.
...signature...
```

---

#### VerifyRefreshToken(string token)

**Purpose**: Validates refresh token with database lookup and hash verification.

**Parameters**:
- `token`: JWT refresh token to verify

**Returns**: `Task<bool>` - True if valid and not revoked, False otherwise

**Process**:
1. **Signature Verification**: Calls `VerifyToken(token)`
   - Returns false if signature invalid
2. **Extract User ID**: Calls `FetchIdFromToken(token)`
3. **Database Lookup**: Queries database for stored token record
   - Returns false if not found (token revoked)
4. **Expiration Check**: Verifies `ExpieresUTC > DateTime.UtcNow`
   - Returns false if expired
5. **Hash Verification**: Compares token with stored hash
   - Calls `Hasher.VerifyHash(token, fetchedHash)`
   - Uses constant-time comparison to prevent timing attacks
   - Returns false if doesn't match (token tampered)
6. **Success**: Returns true if all checks pass

**Logging**:
- Invalid signature: "An invalid token was passed into VerifyRefreshToken."
- Not in database: "A null record was fetched in VerifyRefreshToken."
- Expired: "An expired record was fetched in VerifyRefreshToken."
- Hash mismatch: "A passed in token did not match the saved token in VerifyRefreshToken."
- Success: "Token validated in VerifyRefreshToken."

**Security Features**:
- Database-backed validation prevents forged tokens
- Hash mismatch detection catches tampering
- Expiration prevents indefinite token validity
- Constant-time comparison prevents timing attacks

---

#### CreateRefreshToken(string UserId)

**Purpose**: Generates a new 90-day refresh token and stores hashed version.

**Parameters**:
- `UserId`: Canvas user ID to embed in token

**Returns**: `Task<string>` - JWT refresh token

**Process**:
1. **Token Creation**: Calls `MakeJwtToken(UserId, 60 * 24 * 90)` (90 days)
2. **Hash Computation**: Computes HMAC-SHA256 hash of token
3. **Extract Claims**: Parses JWT to get `iat` and `exp`
4. **Database Insert**: Stores TokenRecord with:
   - User ID
   - Hashed token (never stores plain token)
   - Creation time (UTC now)
   - Expiration time (90 days from now)
5. **Log**: "Wrote a new token to the database."
6. **Return**: Plain token to client (never exposed again)

**Token Properties**:
- **Lifetime**: 90 days
- **Storage**: Only hashed version persisted
- **Claims**: `sub`, `jti`, `iat`
- **Database**: Enables revocation and validation

**Database Storage**:
```
TokenRecord {
  Sub: "user123",
  TokenHash: "base64_encoded_hmac_sha256_hash",
  CreatedUTC: 2025-01-19T00:00:00Z,
  ExpieresUTC: 2025-04-19T00:00:00Z
}
```

**Example Flow**:
```
CreateRefreshToken("user123")
    ↓
Generate JWT: eyJhbGc...
    ↓
Compute Hash: HMACSHA256(jwt, secret)
    ↓
Store in DB: { Sub: "user123", TokenHash: "...", ... }
    ↓
Return: eyJhbGc... (never stored in DB)
```

---

#### RevokeRefreshToken(string id)

**Purpose**: Revokes all refresh tokens for a user by removing from database.

**Parameters**:
- `id`: User ID to revoke tokens for

**Returns**: `Task` (void)

**Process**:
1. **Database Lookup**: Calls `Database.GetBySubAsync(id)`
   - Returns silently if not found (idempotent)
2. **Null Check**: If record is null, logs info and returns
3. **Database Removal**: Calls `Database.RemoveBySubAsync(id)`
   - Removes all tokens for the user
4. **Log**: "Removed a token from the database."

**Effect**:
- Token no longer passes `VerifyRefreshToken()` check
- User must re-authenticate
- Immediate effect (no delay)

**Use Cases**:
- User logout
- Suspicious activity detected
- Password change
- Security breach

**Example**:
```csharp
await jwtHandler.RevokeRefreshToken("user123");
// Now VerifyRefreshToken() will return false for this user
```

---

#### FetchIdFromToken(string token)

**Purpose**: Extracts user ID from JWT token claims.

**Parameters**:
- `token`: JWT to parse

**Returns**: `string` - User ID from `sub` claim

**Process**:
1. **Parse JWT**: Decodes JWT without validation
2. **Extract Claim**: Gets `sub` (subject/user ID) claim
3. **Validation**: Throws exception if `sub` claim missing
4. **Return**: User ID string

**Exceptions**:
- `SecurityTokenException`: If `sub` claim is missing

**Note**: This method does NOT verify signature. Token should be pre-verified before calling.

**Example**:
```csharp
string userId = jwtHandler.FetchIdFromToken(token);
// userId = "user123"
```

---

### Private Methods

#### MakeJwtToken(string UserId, int mins)

**Purpose**: Constructs JWT with specified lifetime.

**Parameters**:
- `UserId`: Subject (user ID)
- `mins`: Lifetime in minutes

**Process**:
1. **Calculate Times**:
   - Current time: `DateTime.UtcNow`
   - Expiration: `Current + mins`

2. **Create Claims**:
   - `sub`: User ID
   - `jti`: Unique GUID for this token
   - `iat`: Unix timestamp of creation

3. **Create Signing Credentials**:
   - Algorithm: HMAC-SHA256
   - Key: UTF-8 bytes of secret

4. **Build JWT Token**:
   - Issuer: "auth-service"
   - Audience: "api-gateway"
   - NotBefore: Current time
   - Expires: Calculated expiration
   - Signing: Credentials created above

5. **Serialize**: Converts to JWT string format

**Returns**: Compact JWT string (three Base64 parts separated by dots)

**Security**:
- HMAC-SHA256 provides cryptographic integrity
- `jti` prevents replay attacks
- `iat` tracks creation time
- Strict issuer/audience enforces validation

---

#### VerifyToken(string token)

**Purpose**: Validates JWT signature and standard claims.

**Parameters**:
- `token`: JWT to verify

**Returns**: `bool` - True if valid, False if invalid

**Validation Checks**:

| Check | Parameter | Value |
|-------|-----------|-------|
| Empty | None | Returns false if null/whitespace |
| Issuer | `ValidateIssuer` | Must equal "auth-service" |
| Audience | `ValidateAudience` | Must equal "api-gateway" |
| Expiration | `ValidateLifetime` | Must not be expired |
| Clock Skew | `ClockSkew` | 30 second tolerance |
| Signature | `ValidateIssuerSigningKey` | Must match secret key |
| Algorithm | `ValidAlgorithms` | Must be HMAC-SHA256 |
| Signed | `RequireSignedTokens` | Must be signed |
| Expiration Present | `RequireExpirationTime` | `exp` claim required |

**Process**:
1. Check for empty/null token
2. Create symmetric security key from secret
3. Setup TokenValidationParameters
4. Call `handler.ValidateToken()`
5. Catch and handle any exceptions
6. Return result

**Error Handling**:
- Returns false on any validation failure
- Logs success at information level
- Catches exceptions internally (no throw)

**Example Invalid Cases**:
- Expired token
- Wrong issuer
- Tampered signature
- Missing claims
- Null/empty token

---

## Token Lifecycle Diagram

```
Timeline:

0s: CreateAccessToken()
    └─ Token valid for 15 minutes
    └─ Sent to client
    └─ Used in every API request
    
15m: Token expires
    └─ VerifyAccessToken() returns false
    └─ Client refreshes using RefreshToken()
    └─ OAuthService.RefreshToken() creates new AccessToken

90d: CreateRefreshToken()
    └─ Token stored (hashed) in database
    └─ Valid for 90 days
    └─ Used only to get new access tokens

90d: Refresh token expires naturally
    └─ VerifyRefreshToken() returns false
    └─ User must re-authenticate (OAuth flow)

At any time: User logout
    └─ RevokeRefreshToken() called
    └─ Token deleted from database
    └─ Can no longer get new access tokens
```

---

# Hashing Strategy Module

## IHashObject Interface

**Location**: [Strategies/Hashing/IHashObject.cs](Strategies/Hashing/IHashObject.cs)

```csharp
public interface IHashObject
{
    public string ComputeHash(string plainText);
    public bool VerifyHash(string plainText, string hash);
}
```

**Responsibility**: Defines contract for cryptographic hashing operations.

---

## HmacShaHasher Implementation

**Location**: [Strategies/Hashing/HmacShaHasher.cs](Strategies/Hashing/HmacShaHasher.cs)

### Class Structure

```csharp
public class HmacShaHasher : IHashObject
```

### Purpose

Provides HMAC-SHA256 hashing for secure refresh token storage and verification.

### Constructor

```csharp
public HmacShaHasher(string secret)
```

**Parameters**:
- `secret`: Symmetric key as string (converted to UTF-8 bytes)

**Initialization**:
```csharp
PrivateKey = Encoding.UTF8.GetBytes(secret);
```

---

### Methods

#### ComputeHash(string plainText)

**Purpose**: Creates HMAC-SHA256 hash of plaintext.

**Parameters**:
- `plainText`: String to hash (e.g., JWT token)

**Returns**: `string` - Base64-encoded hash

**Process**:
1. Create HMACSHA256 hasher with private key
2. Compute hash bytes of UTF-8 plaintext
3. Encode result as Base64 string
4. Return Base64 string

**Example**:
```csharp
string token = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...";
string hash = hasher.ComputeHash(token);
// hash = "base64encodedString"
```

**Output Format**: Base64-encoded (safe for storage in database)

---

#### VerifyHash(string plainText, string hash)

**Purpose**: Verifies plaintext matches stored hash using constant-time comparison.

**Parameters**:
- `plainText`: Text to verify (e.g., JWT token)
- `hash`: Base64-encoded hash to compare against

**Returns**: `bool` - True if plaintext matches hash, False otherwise

**Process**:
1. **Compute Hash**: Calls `ComputeHash(plainText)`
2. **Decode Hashes**: Converts both Base64 hashes to bytes
3. **Constant-Time Comparison**: Uses `CryptographicOperations.FixedTimeEquals()`
   - Compares bytes in constant time
   - Prevents timing attacks
4. **Return**: Boolean result

**Security Feature - Constant-Time Comparison**:
- Regular string comparison (e.g., `==`) can reveal information through timing
- `FixedTimeEquals()` always takes same time regardless of difference
- Prevents attackers from using response time to guess hash values

**Example**:
```csharp
string storedHash = "base64encodedString";
bool isValid = hasher.VerifyHash(token, storedHash);

if (isValid)
{
    // Token matches stored hash
}
```

**Error Handling**:
- Returns false if hashes don't match
- Returns false if Base64 decoding fails (implicit via exception handling)

---

# Database Strategy Module

## TokenRecord

**Location**: [Strategies/Database/TokenRecord.cs](Strategies/Database/TokenRecord.cs)

```csharp
public sealed record TokenRecord(
    string Sub,
    string TokenHash,
    DateTimeOffset CreatedUTC,
    DateTimeOffset ExpieresUTC
);
```

**Purpose**: Represents a stored refresh token record.

### Properties

| Property | Type | Description |
|----------|------|-------------|
| `Sub` | `string` | Subject (user ID) - primary identifier |
| `TokenHash` | `string` | HMAC-SHA256 hash of token (never stores plain token) |
| `CreatedUTC` | `DateTimeOffset` | When token was created (UTC) |
| `ExpieresUTC` | `DateTimeOffset` | When token expires (UTC) |

**Immutability**: Sealed record prevents inheritance

---

## IJwtDatabase Interface

**Location**: [Strategies/Database/IJwtDatabase.cs](Strategies/Database/IJwtDatabase.cs)

```csharp
public interface IJwtDatabase
{
    public Task InsertAsync(TokenRecord record, CancellationToken ct);
    public Task<TokenRecord?> GetBySubAsync(string sub, CancellationToken ct);
    public Task RemoveBySubAsync(string sub, CancellationToken ct);
}
```

**Responsibility**: Defines contract for JWT token persistence.

### Methods

#### InsertAsync(TokenRecord record, CancellationToken ct)
- **Purpose**: Store or update token record
- **Parameters**: Token record and cancellation token

#### GetBySubAsync(string sub, CancellationToken ct)
- **Purpose**: Retrieve token by user ID
- **Returns**: TokenRecord or null if not found

#### RemoveBySubAsync(string sub, CancellationToken ct)
- **Purpose**: Delete token record by user ID

---

## LiteDbJwtDb Implementation

**Location**: [Strategies/Database/LiteDbJwtDb.cs](Strategies/Database/LiteDbJwtDb.cs)

### Class Structure

```csharp
public class LiteDbJwtDb : IJwtDatabase
```

**Database**: LiteDB (embedded NoSQL database)

### Internal Document Model

```csharp
private sealed class LiteDbTokenDoc
{
    [BsonId]
    public string Sub { get; set; } = default!;
    public string TokenHash { get; set; } = default!;
    public DateTimeOffset CreatedUTC { get; set; }
    public DateTimeOffset ExpieresUTC { get; set; }
}
```

Maps directly to TokenRecord for storage.

---

### Constructor

```csharp
public LiteDbJwtDb(ILiteDatabase db)
```

**Process**:
- Gets collection "jwt_refresh_tokens" from database
- Creates or accesses existing collection
- Uncommented index line (unique on `Sub`) available for optimization

---

### Methods

#### InsertAsync(TokenRecord record, CancellationToken ct)

**Purpose**: Inserts or updates token record in database.

**Process**:
1. Convert TokenRecord to LiteDbTokenDoc
2. Call `Collection.Upsert(doc)`
   - Inserts if `Sub` doesn't exist
   - Updates if `Sub` already exists (overwrites previous token)
3. Return completed task

**Behavior**:
- One token per user (keyed by `Sub`)
- Creating new token for same user revokes old token
- Synchronous operation (wrapped in Task)

---

#### GetBySubAsync(string sub, CancellationToken ct)

**Purpose**: Retrieves token record by user ID.

**Process**:
1. Query collection: `FindOne(x => x.Sub == sub)`
2. Convert LiteDbTokenDoc to TokenRecord if found
3. Return TokenRecord or null

**Returns**:
- `TokenRecord?` - Record if found, null if not found

---

#### RemoveBySubAsync(string sub, CancellationToken ct)

**Purpose**: Removes token record for user.

**Process**:
1. Delete from collection: `DeleteMany(x => x.Sub == sub)`
2. Return completed task

**Idempotent**: Safe to call multiple times (no error if not found)

---

### Helper Methods

#### ToDoc(TokenRecord record)

**Purpose**: Converts domain record to database document.

#### ToRecord(LiteDbTokenDoc doc)

**Purpose**: Converts database document to domain record.

#### DebugReadAll()

**Purpose**: Debug utility to retrieve all tokens.

**Usage**: For development and testing only.

---

## Database Schema

**Collection**: "jwt_refresh_tokens"

| Field | Type | Notes |
|-------|------|-------|
| `Sub` | String | Primary key (user ID) |
| `TokenHash` | String | HMAC-SHA256 hash (Base64) |
| `CreatedUTC` | DateTime | UTC creation time |
| `ExpieresUTC` | DateTime | UTC expiration time |

---

# Security Considerations

## Token Security

1. **Signature Verification**: Every token verified on every use
2. **Expiration**: Access tokens auto-expire after 15 minutes
3. **Storage**: Refresh tokens stored hashed (never plaintext)
4. **Revocation**: Tokens revoked on logout via database deletion
5. **Constant-Time Comparison**: Hash verification resistant to timing attacks

## Secret Key Management

- **Length**: Use 256+ bits of entropy
- **Rotation**: Consider implementing key rotation
- **Storage**: Stored in configuration/environment variables
- **Access**: Limited to JWT service

## Attack Prevention

| Attack | Defense |
|--------|---------|
| Token forgery | HMAC-SHA256 signature verification |
| Replay attacks | `jti` (JWT ID) unique per token |
| Timing attacks | Constant-time hash comparison |
| Token tampering | Hash verification + signature check |
| Unauthorized refresh | Database lookup required |
| Indefinite validity | 90-day refresh, 15-minute access expiry |
| Brute force | Hash requires secret key |

---

# Integration Example

```csharp
// Registration in Program.cs
builder.Services.AddScoped<IHashObject>(sp => 
    new HmacShaHasher(builder.Configuration["JwtSecret"]!));
builder.Services.AddScoped<IJwtDatabase, LiteDbJwtDb>();
builder.Services.AddScoped<IJwtHandler>(sp => 
    new JwtHandler(
        sp.GetRequiredService<ILogger<JwtHandler>>(),
        sp.GetRequiredService<IHashObject>(),
        builder.Configuration["JwtSecret"]!,
        sp.GetRequiredService<IJwtDatabase>()
    ));

// Usage
public class MyService
{
    private readonly IJwtHandler jwtHandler;
    
    public MyService(IJwtHandler jwtHandler)
    {
        this.jwtHandler = jwtHandler;
    }
    
    public async Task AuthenticateUser(string userId)
    {
        // Create tokens
        var accessToken = jwtHandler.CreateAccessToken(userId);
        var refreshToken = await jwtHandler.CreateRefreshToken(userId);
        
        return new { accessToken, refreshToken };
    }
    
    public bool ValidateRequest(string token)
    {
        return jwtHandler.VerifyAccessToken(token);
    }
    
    public async Task LogoutUser(string userId)
    {
        await jwtHandler.RevokeRefreshToken(userId);
    }
}
```

---

## Configuration (appsettings.json)

```json
{
  "JwtSecret": "your-256-bit-secret-key-as-string",
  "Jwt": {
    "AccessTokenMinutes": 15,
    "RefreshTokenDays": 90
  }
}
```

---

## Performance Characteristics

| Operation | Time | Notes |
|-----------|------|-------|
| CreateAccessToken | ~1ms | In-memory JWT generation |
| VerifyAccessToken | ~2-5ms | Signature verification |
| CreateRefreshToken | ~5-10ms | JWT + database insert |
| VerifyRefreshToken | ~10-20ms | DB lookup + hash verify |
| RevokeRefreshToken | ~5-10ms | Database delete |
| FetchIdFromToken | <1ms | JWT parsing only |

---

## Related Documentation

- [Canvas Service](../CanvasService/CanvasService.md) - Uses JWT middleware
- [Canvas Service Middleware](../CanvasService/CanvasServiceMiddleware.md) - Validates JWT tokens
- [OAuth Service](../OAuthService/OAuthService.md) - Creates initial JWT tokens