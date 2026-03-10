using LiteDB;

namespace Jwt.Strategies.Database
{
    public class LiteDbJwtDb : IJwtDatabase
    {
        // internal document for the lite db
        private sealed class LiteDbTokenDoc
        {
            [BsonId]
            public string Sub { get; set; } = default!;
            public string TokenHash { get; set; } = default!;
            public DateTimeOffset CreatedUTC { get; set; }
            public DateTimeOffset ExpieresUTC { get; set; }
        }

        private readonly ILiteCollection<LiteDbTokenDoc> Collection;

        public LiteDbJwtDb(ILiteDatabase db)
        {
            Collection = db.GetCollection<LiteDbTokenDoc>("jwt_refresh_tokens");
            // Collection.EnsureIndex(x => x.Sub, unique: true);
        }

        public Task InsertAsync(TokenRecord record, CancellationToken ct)
        {
            var doc = ToDoc(record);
            Collection.Upsert(doc);
            return Task.CompletedTask;
        }

        public Task<TokenRecord?> GetBySubAsync(string sub, CancellationToken ct)
        {
            var doc = Collection.FindOne(x => x.Sub == sub);
            return Task.FromResult(doc is null ? null : ToRecord(doc));
        }

        public Task RemoveBySubAsync(string sub, CancellationToken ct)
        {
            Collection.DeleteMany(x => x.Sub == sub);
            return Task.CompletedTask;
        }

        private static LiteDbTokenDoc ToDoc(TokenRecord record) => new()
        {
            Sub = record.Sub,
            TokenHash = record.TokenHash,
            CreatedUTC = record.CreatedUTC,
            ExpieresUTC = record.ExpieresUTC
        };

        private static TokenRecord ToRecord(LiteDbTokenDoc doc) => new 
        (
            doc.Sub,
            doc.TokenHash,
            doc.CreatedUTC,
            doc.ExpieresUTC
        );
        
        // debug 
        public IEnumerable<TokenRecord> DebugReadAll()
        {
            foreach (var doc in Collection.FindAll())
            {
                yield return ToRecord(doc);
            }
        }
    }
}
