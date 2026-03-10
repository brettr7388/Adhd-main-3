using LiteDB;

namespace Canvas.TokenExchange.Database
{
    public class LiteDbTokExDb : ITokenExchangeDb
    {
        // internal document for the lite db
        private sealed class LiteDbTokenDoc
        {
            [BsonId]
            public string Id { get; set; } = default!;
            public string AccessToken { get; set; } = default!;
            public string RefreshToken { get; set; } = default!;
            public long AccessTokenExpiration { get; set; }
            public long RefreshTokenExpiration { get; set; }
        }

        private readonly ILiteCollection<LiteDbTokenDoc> Collection;

        public LiteDbTokExDb(ILiteDatabase db)
        {
            Collection = db.GetCollection<LiteDbTokenDoc>("canvas_refresh_tokens");
            // Collection.EnsureIndex(x => x.Id, unique: true);
        }

        public Task InsertAsync(CanvasTokenRecord record, CancellationToken ct)
        {
            var doc = ToDoc(record);
            Collection.Upsert(doc);
            return Task.CompletedTask;
        }

        public Task<CanvasTokenRecord?> GetByIdAsync(string UserId, CancellationToken ct)
        {
            var doc = Collection.FindOne(x => x.Id == UserId);
            return Task.FromResult(doc is null ? null : ToRecord(doc));
        }

        public Task RemoveByIdAsync(string UserId, CancellationToken ct)
        {
            Collection.DeleteMany(x => x.Id == UserId);
            return Task.CompletedTask;
        }

        public bool UpdateAccessToken(string Id, string token, long expirationTime)
        {
            var doc = Collection.FindById(Id);
            if (doc == null)
            {
                return false;
            }

            doc.AccessToken = token;
            doc.AccessTokenExpiration = DateTimeOffset.UtcNow.ToUnixTimeSeconds() + expirationTime;

            return Collection.Update(doc);
        }

        private static LiteDbTokenDoc ToDoc(CanvasTokenRecord record) => new()
        {
            Id = record.Id,
            AccessToken = record.AccessToken,
            RefreshToken = record.RefreshToken,
            AccessTokenExpiration = record.AccessTokenExpiration,
            RefreshTokenExpiration = record.RefreshTokenExpiration
        };

        private static CanvasTokenRecord ToRecord(LiteDbTokenDoc doc) => new 
        (
            doc.Id,
            doc.AccessToken,
            doc.RefreshToken,
            doc.AccessTokenExpiration,
            doc.RefreshTokenExpiration
        );
        
        // debug 
        public IEnumerable<CanvasTokenRecord> DebugReadAll()
        {
            foreach (var doc in Collection.FindAll())
            {
                yield return ToRecord(doc);
            }
        }
    }
}
