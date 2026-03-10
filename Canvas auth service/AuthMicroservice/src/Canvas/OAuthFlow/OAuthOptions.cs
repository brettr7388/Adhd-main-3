namespace Canvas.OAuth
{
    public sealed class OAuthOptions
    {
        public string CanvasUrl { get; init; } = default!;
        public string ClientId { get; init; } = default!;
        public string ClientSecret { get; init; } = default!;
        public string CallbackUrl { get; init; } = default!;
    }
}
