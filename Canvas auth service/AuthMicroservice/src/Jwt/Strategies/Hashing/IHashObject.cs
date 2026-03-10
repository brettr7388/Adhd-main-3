namespace Jwt.Strategies.Hashing
{
    public interface IHashObject
    {
        public string ComputeHash(string plainText);

        public bool VerifyHash(string plainText, string hash);
    }
}
