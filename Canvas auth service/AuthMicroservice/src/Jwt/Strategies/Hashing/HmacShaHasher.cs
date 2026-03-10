using System.Security.Cryptography;
using System.Text;

namespace Jwt.Strategies.Hashing
{
    public class HmacShaHasher : IHashObject
    {
        private readonly byte[] PrivateKey;

        public HmacShaHasher(string secret)
        {
            PrivateKey = Encoding.UTF8.GetBytes(secret);
        }

        public string ComputeHash(string plainText)
        {
            using var hmac = new HMACSHA256(PrivateKey);
            var bytes = hmac.ComputeHash(Encoding.UTF8.GetBytes(plainText));
            return Convert.ToBase64String(bytes);
        }

        public bool VerifyHash(string plainText, string hash)
        {
            var hashedInput = ComputeHash(plainText);
            
            return CryptographicOperations.FixedTimeEquals(
                Convert.FromBase64String(hashedInput),
                Convert.FromBase64String(hash)
            );
        }
    }   // EOC 
}   // EOC
