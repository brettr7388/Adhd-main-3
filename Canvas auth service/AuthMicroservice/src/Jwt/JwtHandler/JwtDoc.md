# JWT service documentation

This JWT service is the authentication service for the microservices. This service will act as a proxy between the canvas lms token and the other microservices dependent on the data from canvas.

The JWT service will implement logic through the strategy pattern to focus on scalability. 

### The JWT service access interface's methods:
* Verify an access token.
* Create an access token.

### The JWT service refresh interface's methods:
* Create a refresh token.
* Revoke a refresh token.
* Verify a refresh token.
---

## Access tokens 
A JWT token is broken into 3 sections: the header, the payload, and the signature.

### The header
The header contains meta data about what is being received. Tokens usually contain the algorithm being used and the type of token thas been received.

```
{
  "alg": "HS256",
  "typ": "JWT"
}
```

### The payload
The payload contains information that must be passed back to the server to perform operations on like a lookup ID. The payload must contain a way to assess the time to live of the token. It usually is a issued at (iat) and/or an experation time (exp) key(s).

```
{
  "sub": "1234567890",
  "name": "John Doe",
  "admin": true,
  "typ": "access",
  "iat": 1516239022,
  "exp": 1516239922
}
```

### The signature
This part is used to verify that the JWT was issued by the correct party and that the token has not been tampered with.

``` 
a-string-secret-at-least-256-bits-long
```

### Final token example
```
eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkpvaG4gRG9lIiwiYWRtaW4iOnRydWUsImlhdCI6MTUxNjIzOTAyMn0.KMUFsIDTnFmyG3nMiGM6H9FNFUROf3wh7SmqJp-QV30
```

### Accesss token flow
The access token is never saved to a database. Since the TTL is usually between 5-15 mins, and we trust the signature, we decrypt the token and use the information in the JWT's payload.

Once the JWT is expiered, we deny authorization and notfy the called so they can call the refresh endpoint.
---

## Refresh token
The refresh token has the same structure as the access token, except the type of token is different, and the tokens usually last significantly longer. They can last up to 90 days. 

If the access token is not being refreshed once it has been used it usually sets a max time limit (90 days) and an invalid span (30 days). If the token's last use was more than 30 days or it has been more than 90 days since the token was issues it forces the user to log in again.
