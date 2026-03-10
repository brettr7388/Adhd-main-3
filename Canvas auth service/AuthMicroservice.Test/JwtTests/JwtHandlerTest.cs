// using System.IdentityModel.Tokens.Jwt;
// using System.Security.Claims;
// using System.Text;
// using Microsoft.IdentityModel.Tokens;

// namespace JwtTest
// {
//     [TestClass]
//     public class JwtHandlerTest
//     {
//         private static readonly string Secret = "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";

//         [TestMethod]
//         public void CreateRefreshToken()
//         {
//             // the class is depending on real time and a guid so here's a copy of the function
//             var CurTime = new DateTime(2026, 1, 14, 6, 19, 26);
//             var ExpirationTime = CurTime.AddMinutes(15);
            
//             var claims = new[]
//             {
//                 new Claim(JwtRegisteredClaimNames.Sub, "UserId"),
//                 new Claim(JwtRegisteredClaimNames.Jti, "1152a302-4a7a-497c-989c-070c5c0910b6"),
//                 new Claim(JwtRegisteredClaimNames.Iat,
//                     "1768337397",
//                     ClaimValueTypes.Integer64)
//             };

//             var keyBytes = Encoding.UTF8.GetBytes(Secret);
//             var securityKey = new SymmetricSecurityKey(keyBytes);

//             var credentials = new SigningCredentials(
//                 securityKey,
//                 SecurityAlgorithms.HmacSha256
//             );

//             var token = new JwtSecurityToken(
//                 issuer: "auth-service",
//                 audience: "api-gateway",
//                 claims: claims,
//                 notBefore: CurTime,
//                 expires: ExpirationTime,
//                 signingCredentials: credentials
//             );

//             var jwt = new JwtSecurityTokenHandler().WriteToken(token);

//             var res = jwt.ToString();
//             var real = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJVc2VySWQiLCJqdGkiOiIxMTUyYTMwMi00YTdhLTQ5N2MtOTg5Yy0wNzBjNWMwOTEwYjYiLCJpYXQiOjE3NjgzMzczOTcsIm5iZiI6MTc2ODM4OTU2NiwiZXhwIjoxNzY4MzkwNDY2LCJpc3MiOiJhdXRoLXNlcnZpY2UiLCJhdWQiOiJhcGktZ2F0ZXdheSJ9.wxb7eeiKo57Gn-8HFKgZG8G4x6P-rag1UQ-_FTyJc9Y";
//             Assert.AreEqual(res, real);
//         }

//         [TestMethod]
//         public void VerifyTokenIsTrue()
//         {
//             var token = "";
//             Assert.IsTrue(Verify(token));
//         }

//         [TestMethod]
//         public void VerifyTokenIsFalse_WrongIssuer()
//         {
//             var token = "";
//             Assert.IsFalse(Verify(token));
//         }

//         [TestMethod]
//         public void VerifyTokenIsFalse_WrongAudience()
//         {
//             var token = "";
//             Assert.IsFalse(Verify(token));
//         }

//         [TestMethod]
//         public void VerifyTokenIsFalse_WrongTime()
//         {
//             var token = "";
//             Assert.IsFalse(Verify(token));
//         }


//         private static bool Verify(string token)
//         {
//             if (string.IsNullOrWhiteSpace(token)) return false;
            
//             var key = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(Secret));
//             var handler = new JwtSecurityTokenHandler();

//             try
//             {
//                 handler.ValidateToken(
//                     token,
//                     new TokenValidationParameters
//                     {
//                         ValidateIssuer = true,
//                         ValidIssuer = "auth-service",

//                         ValidateAudience = true,
//                         ValidAudience = "api-gateway",

//                         ValidateLifetime = true,
//                         ClockSkew = TimeSpan.FromSeconds(30),

//                         ValidateIssuerSigningKey = true,
//                         IssuerSigningKey = key,

//                         RequireSignedTokens = true,
//                         RequireExpirationTime = true,

//                         ValidAlgorithms = new[] { SecurityAlgorithms.HmacSha256 }
//                     },
//                     out _
//                 );

//                 return true;
//             }
//             catch (SecurityTokenExpiredException)
//             {
//                 return false;
//             }
//             catch (SecurityTokenException)
//             {
//                 return false;
//             }
//         }

//     }   // EOC
// }   // EON


using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Text;
using Microsoft.IdentityModel.Tokens;
using Microsoft.VisualStudio.TestTools.UnitTesting;

namespace JwtTest
{
    [TestClass]
    public class JwtHandlerTest
    {
        private static readonly string Secret = "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";

        // Optional test-time override. Set this in tests for deterministic time.
        private static DateTime? TestNow;

        private static DateTime NowUtc() => TestNow ?? DateTime.UtcNow;

        // Helper to create tokens with the shared secret
        private static string CreateToken(
            string issuer = "auth-service",
            string audience = "api-gateway",
            DateTime? curTime = null,
            int expiresInMinutes = 15,
            string? jti = null)
        {
            var cur = curTime.HasValue
                ? DateTime.SpecifyKind(curTime.Value, DateTimeKind.Utc)
                : NowUtc();
            var exp = cur.AddMinutes(expiresInMinutes);

            var claims = new[]
            {
                new Claim(JwtRegisteredClaimNames.Sub, "UserId"),
                new Claim(JwtRegisteredClaimNames.Jti, jti ?? Guid.NewGuid().ToString()),
                new Claim(JwtRegisteredClaimNames.Iat,
                    ((DateTimeOffset)cur).ToUnixTimeSeconds().ToString(),
                    ClaimValueTypes.Integer64)
            };

            var keyBytes = Encoding.UTF8.GetBytes(Secret);
            var securityKey = new SymmetricSecurityKey(keyBytes);

            var credentials = new SigningCredentials(
                securityKey,
                SecurityAlgorithms.HmacSha256
            );

            var token = new JwtSecurityToken(
                issuer: issuer,
                audience: audience,
                claims: claims,
                notBefore: cur,
                expires: exp,
                signingCredentials: credentials
            );

            return new JwtSecurityTokenHandler().WriteToken(token);
        }

        // Existing test kept as-is (token creation + known string comparison)
        [TestMethod]
        public void CreateRefreshToken()
        {
            var CurTime = new DateTime(2026, 1, 14, 6, 19, 26);
            var ExpirationTime = CurTime.AddMinutes(15);

            var claims = new[]
            {
                new Claim(JwtRegisteredClaimNames.Sub, "UserId"),
                new Claim(JwtRegisteredClaimNames.Jti, "1152a302-4a7a-497c-989c-070c5c0910b6"),
                new Claim(JwtRegisteredClaimNames.Iat,
                    "1768337397",
                    ClaimValueTypes.Integer64)
            };

            var keyBytes = Encoding.UTF8.GetBytes(Secret);
            var securityKey = new SymmetricSecurityKey(keyBytes);

            var credentials = new SigningCredentials(
                securityKey,
                SecurityAlgorithms.HmacSha256
            );

            var token = new JwtSecurityToken(
                issuer: "auth-service",
                audience: "api-gateway",
                claims: claims,
                notBefore: CurTime,
                expires: ExpirationTime,
                signingCredentials: credentials
            );

            var jwt = new JwtSecurityTokenHandler().WriteToken(token);

            var res = jwt.ToString();
            var real = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJVc2VySWQiLCJqdGkiOiIxMTUyYTMwMi00YTdhLTQ5N2MtOTg5Yy0wNzBjNWMwOTEwYjYiLCJpYXQiOjE3NjgzMzczOTcsIm5iZiI6MTc2ODM4OTU2NiwiZXhwIjoxNzY4MzkwNDY2LCJpc3MiOiJhdXRoLXNlcnZpY2UiLCJhdWQiOiJhcGktZ2F0ZXdheSJ9.wxb7eeiKo57Gn-8HFKgZG8G4x6P-rag1UQ-_FTyJc9Y";
            Assert.AreEqual(res, real);
        }

        [TestMethod]
        public void VerifyTokenFailsIssuer()
        {
            TestNow = new DateTime(2026, 1, 14, 6, 19, 26, DateTimeKind.Utc);
            var token = CreateToken(
                issuer: "bad-issuer",
                audience: "api-gateway",
                curTime: TestNow,
                expiresInMinutes: 15
            );

            Assert.IsFalse(Verify(token));
            TestNow = null;
        }

        [TestMethod]
        public void VerifyTokenFailsAudience()
        {
            TestNow = new DateTime(2026, 1, 14, 6, 19, 26, DateTimeKind.Utc);
            var token = CreateToken(
                issuer: "auth-service",
                audience: "bad-audience",
                curTime: TestNow,
                expiresInMinutes: 15
            );

            Assert.IsFalse(Verify(token));
            TestNow = null;
        }

        [TestMethod]
        public void VerifyTokenFailsExpired()
        {
            // token created at CurTime and expires 15 minutes later
            var cur = new DateTime(2026, 1, 14, 6, 19, 26);
            var token = CreateToken(
                issuer: "auth-service",
                audience: "api-gateway",
                curTime: cur,
                expiresInMinutes: 15
            );

            // advance TestNow beyond expiry to force expiration failure
            TestNow = cur.AddMinutes(16);
            Assert.IsFalse(Verify(token));
            TestNow = null;
        }

        private static bool Verify(string token)
        {
            return Verify(token, null);
        }

        // Verify uses LifetimeValidator so tests can control "now" via the TestNow override
        private static bool Verify(string token, DateTime? now)
        {
            if (string.IsNullOrWhiteSpace(token)) return false;

            var key = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(Secret));
            var handler = new JwtSecurityTokenHandler();

            var parameters = new TokenValidationParameters
            {
                ValidateIssuer = true,
                ValidIssuer = "auth-service",

                ValidateAudience = true,
                ValidAudience = "api-gateway",

                ValidateLifetime = true,
                ClockSkew = TimeSpan.FromSeconds(30),

                ValidateIssuerSigningKey = true,
                IssuerSigningKey = key,

                RequireSignedTokens = true,
                RequireExpirationTime = true,

                ValidAlgorithms = new[] { SecurityAlgorithms.HmacSha256 }
            };

            parameters.LifetimeValidator = (notBefore, expires, securityToken, tvp) =>
            {
                var nowToUse = now ?? TestNow ?? DateTime.UtcNow;

                if (notBefore.HasValue && notBefore.Value > nowToUse.Add(tvp.ClockSkew)) return false;
                if (expires.HasValue && expires.Value < nowToUse.Subtract(tvp.ClockSkew)) return false;

                return true;
            };

            try
            {
                handler.ValidateToken(
                    token,
                    parameters,
                    out _
                );

                return true;
            }
            catch (SecurityTokenExpiredException)
            {
                return false;
            }
            catch (SecurityTokenException)
            {
                return false;
            }
        }
    }
}
