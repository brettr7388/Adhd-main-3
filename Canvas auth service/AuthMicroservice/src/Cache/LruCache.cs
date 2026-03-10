namespace Cache
{
    public class LruCache<T> : ICache<T>
    {   
        private sealed record LruEntry(string Key, T Value, DateTimeOffset ExpirationTime);
        private readonly object ThreadLock;
        private readonly LinkedList<LruEntry> LruList;
        private readonly Dictionary<string, LinkedListNode<LruEntry>> LruMap;
        private readonly uint CacheCapacity;
        private readonly uint TTL;


        public LruCache(uint size, uint ttlSeconds)
        {
            if (size == 0) throw new ArgumentException(nameof(size), "The size needs to be larger than 0");
            if (ttlSeconds == 0) throw new ArgumentException(nameof(ttlSeconds), "Entry TTL needs to be larger than 0");

            ThreadLock = new object();
            LruList = new LinkedList<LruEntry>();
            LruMap = new Dictionary<string, LinkedListNode<LruEntry>>();
            CacheCapacity = size;
            TTL = ttlSeconds;
        }

        public bool Check(string key, out T item)
        {
            item = default!;

            lock (ThreadLock)
            {
                if (!LruMap.TryGetValue(key, out LinkedListNode<LruEntry>? node))
                {
                    return false;
                }

                if (node == null) throw new ArgumentNullException(nameof(node), "A null node has been cached"); 

                if (node.Value.ExpirationTime <= DateTimeOffset.UtcNow)
                {
                    LruList.Remove(node);
                    LruMap.Remove(node.Value.Key);
                    return false;
                }

                LruList.Remove(node);
                LruList.AddFirst(node);
                item = node.Value.Value;
            }

            return true;
        }

        public void Add(string key, T item)
        {
            if (item == null) throw new ArgumentNullException(nameof(item), "Cannot store null in the cache.");
            lock (ThreadLock)
            {
                // if the item is in the LRU already, throw an error 
                if (LruMap.TryGetValue(key, out LinkedListNode<LruEntry>? _)) throw new InvalidOperationException($"Key '{key}' already exists in cache.");

                if (CacheCapacity == LruList.Count)
                {
                    LruEntry oldNode = LruList.Last();
                    LruList.RemoveLast();
                    LruMap.Remove(oldNode.Key);
                }

                LruEntry newNode = new LruEntry(key, item, DateTimeOffset.UtcNow.AddSeconds(TTL));
                LruList.AddFirst(newNode);
                LruMap.Add(key, LruList.First!);
            }
            
        }

        public void Remove(string key)
        {
            LinkedListNode<LruEntry> node;

            lock (ThreadLock)
            {
                if (!LruMap.TryGetValue(key, out node!)) return;

                LruList.Remove(node);
                LruMap.Remove(node.Value.Key);
            }
        }
        
    }   // EOC
}   // EON
