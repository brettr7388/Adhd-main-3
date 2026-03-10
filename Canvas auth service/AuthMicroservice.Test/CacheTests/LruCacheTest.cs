using Cache;

namespace LruCacheTest
{
    [TestClass]
    public class LruCacheTest
    {

        [TestMethod]
        public void Constructor_throws_argException()
        {
            Assert.ThrowsExactly<ArgumentException>(() =>
            {
                var lru = new LruCache<int>(0, 0); 
            });
        }

        [TestMethod]
        public void CacheHitTest()
        {
            string key = "1";
            int value = 1;

            var Lru = new LruCache<int>(1, 86_400);
            Lru.Add(key, value);
            
            int res;
            Assert.IsTrue(Lru.Check(key, out res));
            Assert.AreEqual(res, value);
        }

        [TestMethod]
        public void CacheMissTest()
        {
            var Lru = new LruCache<string>(1, 86_400);

            Assert.AreNotEqual(true, Lru.Check("key", out var item));
        }

        [TestMethod]
        public void RemoveMethodTest()
        {
            var Lru = new LruCache<int>(10, 86_400);

            Lru.Add("1", 1);
            Assert.IsTrue(Lru.Check("1", out var _));

            Lru.Remove("1");
            Assert.IsFalse(Lru.Check("1", out var _));
        } 

        [TestMethod]
        public void CacheSizeTest()
        {
            // init a cache of size n 
            var Lru = new LruCache<string>(3, 86_400);

            // add n + 1 items 
            for (uint i = 0; i < 4; i++)
            {
                Lru.Add($"{i}", $"Item#{i}");
            }    

            // check for a cache miss on the first item
            string expected = "Item#{0}";
            Assert.IsFalse(Lru.Check("0", out string actual));
            Assert.AreNotEqual(expected, actual);
        }

        [TestMethod]
        public void StaleCache()
        {
            var Lru = new LruCache<string>(3, 1);
            Lru.Add("1", "1");
            Assert.IsTrue(Lru.Check("1", out _));

            Thread.Sleep(1500);
            Assert.IsFalse(Lru.Check("1", out _));
            
        }
    }
}
