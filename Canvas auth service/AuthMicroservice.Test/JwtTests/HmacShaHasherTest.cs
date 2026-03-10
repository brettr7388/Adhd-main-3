using Jwt.Strategies.Hashing;

namespace JwtTest
{
    [TestClass]
    public class HmacShaHasherTest
    {
        private string secret;
        public HmacShaHasherTest()
        {
            secret = "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";
        }

        [TestMethod]
        public void ComputeHash()
        {
            var hasher = new HmacShaHasher(secret);
            var output = hasher.ComputeHash("Hello");
            var expected = "Z16rW4AKjrWfPisgowaxKoR9YkXv4S3QpI4Ymo0kQRs=";

            Assert.AreEqual(expected, output);
        }

        [TestMethod]
        public void VerifyIsTrue()
        {
            var hasher = new HmacShaHasher(secret);
            var hash = "Z16rW4AKjrWfPisgowaxKoR9YkXv4S3QpI4Ymo0kQRs=";

            Assert.IsTrue(hasher.VerifyHash("Hello", hash));
        }

        [TestMethod]
        public void VerifyIsFalse()
        {
            var hasher = new HmacShaHasher(secret);
            var hash = "Z16rW4AKjrWfPisgowaxKoR9YkXv4S3QpI4Ymo0kQRs=";

            Assert.IsFalse(hasher.VerifyHash("hello", hash));
        }
    }
}
