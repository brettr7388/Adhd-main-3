# LRU Cache Documentation

## Overview

The `LruCache<T>` is a thread-safe, generic least-recently-used (LRU) cache implementation with time-to-live (TTL) support. It maintains a bounded collection of cached objects and automatically evicts the least recently used entries when capacity is reached. Additionally, cached items automatically expire after a configurable TTL period.

---

## Design Principles

### LRU Eviction Policy
The cache maintains a strict ordering of items based on recency of access:
- **Most Recently Used**: Items accessed or added move to the front
- **Least Recently Used**: Items not accessed move toward the back
- **Automatic Eviction**: When capacity is reached, the least recently used item (at the back) is evicted

### TTL (Time-To-Live)
Every cached item has an expiration time:
- Items expire after a configurable TTL in seconds
- Expired items are treated as cache misses and automatically removed
- Expiration is checked on every cache lookup

### Thread Safety
All cache operations are protected by a lock mechanism:
- No race conditions during concurrent access
- Safe for use in multi-threaded environments
- Synchronous operations (blocking while holding lock)

---

## Data Structures

The implementation uses a hybrid approach for optimal performance:

### LinkedList<LruEntry>
- **Purpose**: Maintains ordering of entries by recency
- **First Node**: Most recently used item
- **Last Node**: Least recently used item (evicted on capacity overflow)
- **Operation**: O(1) insertion/removal when node reference is known

### Dictionary<string, LinkedListNode<LruEntry>>
- **Purpose**: Fast key-based lookup
- **Key**: Cache key (string)
- **Value**: Reference to linked list node
- **Operation**: O(1) average lookup and insertion

### LruEntry (Sealed Record)
```csharp
record LruEntry(string Key, T Value, DateTimeOffset ExpirationTime)
```
- **Key**: Unique identifier for the cached item
- **Value**: The actual cached object of type T
- **ExpirationTime**: UTC timestamp when the item expires

---

## Class Definition

```csharp
public class LruCache<T> : ICache<T>
```

Generic, thread-safe cache implementing the `ICache<T>` interface.

---

## Constructor

```csharp
public LruCache(uint size, uint ttlSeconds)
```

**Parameters**:
- `size` (uint): Maximum number of items the cache can hold
  - Must be greater than 0
  - Throws `ArgumentException` if 0
- `ttlSeconds` (uint): Time-to-live for each cached item in seconds
  - Must be greater than 0
  - Throws `ArgumentException` if 0

**Initialization**:
```csharp
// Example: Create a cache with 100 items, 5 minute TTL
var cache = new LruCache<string>(100, 300);
```

**Exceptions Thrown**:
- `ArgumentException`: If size is 0
- `ArgumentException`: If ttlSeconds is 0

---

## Interface: ICache<T>

```csharp
public interface ICache<T>
{
    public bool Check(string key, out T item);
    public void Add(string key, T item);
    public void Remove(string key);
}
```

All implementations must support these three core operations.

---

## Methods

### Check(string key, out T item)

**Purpose**: Retrieves an item from the cache and updates its recency status

**Signature**:
```csharp
public bool Check(string key, out T item)
```

**Parameters**:
- `key`: The cache key to look up
- `item`: Output parameter containing the cached item on successful retrieval

**Returns**: 
- `true` if item found and not expired
- `false` if key not found or item has expired

**Process**:
1. **Lookup**: Searches dictionary for the key
   - Returns `false` if key doesn't exist
2. **Expiration Check**: Verifies item hasn't expired
   - If expired: removes from cache and returns `false`
   - If valid: proceeds to step 3
3. **Recency Update**: Moves item to front of linked list (most recently used)
4. **Return**: Sets `item` output parameter and returns `true`

**Output Parameter Behavior**:
- On cache hit: `item` contains the cached value
- On cache miss: `item` is set to `default!` (typically null for reference types)

**Example Usage**:
```csharp
var cache = new LruCache<string>(10, 300);
cache.Add("user123", "John Doe");

// Later...
if (cache.Check("user123", out string userName))
{
    Console.WriteLine($"Found: {userName}"); // Output: Found: John Doe
}
else
{
    Console.WriteLine("User not found or expired");
}
```

**Thread Safety**: Operations are atomic within the lock

---

### Add(string key, T item)

**Purpose**: Adds a new item to the cache with automatic expiration

**Signature**:
```csharp
public void Add(string key, T item)
```

**Parameters**:
- `key`: Unique identifier for the cached item
- `item`: The object to cache (cannot be null)

**Process**:
1. **Null Check**: Validates item is not null
   - Throws `ArgumentNullException` if null
2. **Duplicate Check**: Verifies key doesn't already exist
   - Throws `InvalidOperationException` if key exists
3. **Capacity Check**: If cache is at capacity:
   - Removes the least recently used item (last in linked list)
   - Removes its dictionary entry
4. **Create Entry**: Constructs new LruEntry with expiration time
5. **Insert**: Adds to front of linked list (most recently used)
6. **Register**: Adds key mapping to dictionary

**Exceptions Thrown**:
- `ArgumentNullException`: If item is null
- `InvalidOperationException`: If key already exists in cache

**Expiration Calculation**:
```csharp
DateTimeOffset.UtcNow.AddSeconds(TTL)
```
Item will expire TTL seconds from the current UTC time.

**Example Usage**:
```csharp
var cache = new LruCache<UserProfile>(50, 600); // 10 minute TTL

var user = new UserProfile { Id = "123", Name = "Alice" };
cache.Add("user:123", user);

// Later...
// Cannot add same key twice
try 
{
    cache.Add("user:123", user); // Throws InvalidOperationException
}
catch (InvalidOperationException ex)
{
    Console.WriteLine($"Error: {ex.Message}");
}
```

**Capacity Overflow Behavior**:
```csharp
var cache = new LruCache<int>(2, 300);

cache.Add("a", 1);     // Cache: [a]
cache.Add("b", 2);     // Cache: [b, a]
cache.Add("c", 3);     // Cache: [c, b] - 'a' removed (LRU)

cache.Check("a", out _); // false - 'a' was evicted
```

**Thread Safety**: Entire operation is atomic within the lock

---

### Remove(string key)

**Purpose**: Manually removes an item from the cache by key

**Signature**:
```csharp
public void Remove(string key)
```

**Parameters**:
- `key`: The cache key to remove

**Process**:
1. **Lookup**: Attempts to find the key in the dictionary
   - Returns silently if key not found (idempotent)
2. **Remove from List**: Removes the node from linked list
3. **Remove from Map**: Removes the key from dictionary

**Behavior on Missing Key**:
- Does not throw exception
- Silently returns
- Safe to call multiple times on same key (idempotent)

**Example Usage**:
```csharp
var cache = new LruCache<string>(10, 300);

cache.Add("session:abc", "user_token_xyz");
cache.Remove("session:abc");

// Attempting to retrieve returns false
if (!cache.Check("session:abc", out _))
{
    Console.WriteLine("Session removed successfully");
}

// Safe to remove again
cache.Remove("session:abc"); // No error
```

**When to Use**:
- User logout (invalidate session)
- Manual cache invalidation
- Cleanup when business logic requires forced expiration
- Usually not needed (automatic LRU/TTL eviction handles most cases)

**Thread Safety**: Entire operation is atomic within the lock

---

## Thread Safety

### Implementation Details

The cache uses a `ReaderWriterLockSlim`-like pattern via `lock` statement:
```csharp
private readonly object ThreadLock;

lock (ThreadLock)
{
    // All cache operations
}
```

### Guarantees

- **No Race Conditions**: Concurrent threads cannot corrupt internal state
- **Atomic Operations**: Each method call completes fully before another thread accesses the cache
- **Safe for Multi-threading**: Can be safely shared across multiple threads

### Performance Implications

- **Lock Contention**: High concurrency may reduce performance due to lock contention
- **Blocking**: Threads wait while lock is held
- **No Deadlocks**: Simple single-lock design prevents deadlock scenarios

### Example Multi-threaded Usage

```csharp
var cache = new LruCache<string>(1000, 3600);

// Multiple threads can safely access
Task t1 = Task.Run(() => {
    cache.Add("key1", "value1");
});

Task t2 = Task.Run(() => {
    if (cache.Check("key1", out var value))
    {
        Console.WriteLine(value);
    }
});

await Task.WhenAll(t1, t2); // Safe execution
```

---

## Error Handling

| Scenario | Exception Type | Message | Cause |
|----------|----------------|---------|-------|
| Cache size = 0 | `ArgumentException` | "The size needs to be larger than 0" | Invalid constructor parameter |
| TTL = 0 | `ArgumentException` | "Entry TTL needs to be larger than 0" | Invalid constructor parameter |
| Add null item | `ArgumentNullException` | "Cannot store null in the cache." | Attempted to cache null value |
| Duplicate add | `InvalidOperationException` | "Key '{key}' already exists in cache." | Key already in cache |
| Internal consistency | `ArgumentNullException` | "A null node has been cached" | Defensive check (should not occur) |

### Error Handling Best Practices

```csharp
try
{
    cache.Add("user:123", userObject);
}
catch (ArgumentNullException)
{
    Console.WriteLine("Cannot cache null values");
}
catch (InvalidOperationException)
{
    Console.WriteLine("User already cached, remove first");
    cache.Remove("user:123");
    cache.Add("user:123", userObject);
}
```

---

## Performance Characteristics

| Operation | Time Complexity | Space Complexity | Notes |
|-----------|-----------------|------------------|-------|
| Check | O(1) average | N/A | Dictionary lookup + list reordering |
| Add | O(1) average | O(1) | May evict one item |
| Remove | O(1) average | N/A | Dictionary lookup + list removal |
| **Space** | N/A | O(n) | Where n = cache capacity |

### Optimization Notes

- **Linked List vs Array**: LinkedList allows O(1) reordering without shifting
- **Dictionary for Lookup**: Avoids O(n) search through linked list
- **Sealed Record**: Immutable entries prevent accidental modifications

---

## Practical Examples

### Session Cache

```csharp
// Cache user sessions for 30 minutes
var sessionCache = new LruCache<UserSession>(5000, 1800);

// Store session
sessionCache.Add("session:user123", new UserSession 
{ 
    UserId = "user123", 
    LoginTime = DateTime.UtcNow 
});

// Later, retrieve session
if (sessionCache.Check("session:user123", out var session))
{
    Console.WriteLine($"Session valid: {session.UserId}");
}
else
{
    Console.WriteLine("Session expired or not found");
}
```

### Course Data Cache

```csharp
// Cache course information - most recently accessed 100 courses
var courseCache = new LruCache<CourseRecord>(100, 3600); // 1 hour TTL

foreach (var course in fetchedCourses)
{
    courseCache.Add($"course:{course.Id}", course);
}

// Retrieving a course moves it to "most recently used"
if (courseCache.Check("course:CS101", out var course))
{
    // Less frequently accessed courses eventually evicted
}
```

### API Response Cache

```csharp
// Cache API responses - keep 500 most recent
var responseCache = new LruCache<ApiResponse>(500, 600); // 10 minute TTL

public async Task<ApiResponse> GetUserData(string userId)
{
    // Check cache first
    if (responseCache.Check($"user:{userId}", out var cached))
    {
        return cached;
    }
    
    // Not cached, fetch from API
    var response = await FetchFromApi(userId);
    responseCache.Add($"user:{userId}", response);
    
    return response;
}
```

---

## Edge Cases and Considerations

### Expired Item Retrieval
```csharp
var cache = new LruCache<string>(10, 1); // 1 second TTL
cache.Add("key", "value");

// Immediately retrievable
cache.Check("key", out var v1); // true

// Wait for expiration
System.Threading.Thread.Sleep(1100);

// Now expired
cache.Check("key", out var v2); // false - automatically removed
```

### Adding Duplicate Keys
```csharp
cache.Add("user:123", "Alice");

// Cannot add duplicate
try 
{
    cache.Add("user:123", "Bob"); // Throws
}
catch (InvalidOperationException)
{
    cache.Remove("user:123");
    cache.Add("user:123", "Bob"); // Now succeeds
}
```

### Capacity at Limit
```csharp
var cache = new LruCache<int>(3, 300);

cache.Add("a", 1);           // [a]
cache.Add("b", 2);           // [b, a]
cache.Add("c", 3);           // [c, b, a]
cache.Check("a", out _);     // [a, c, b] - 'a' moved to front
cache.Add("d", 4);           // [d, a, c] - 'b' evicted (LRU)
```

---

## Related Files

- [ICache.cs](ICache.cs) - Interface definition
- [LruCache.cs](LruCache.cs) - Implementation
- [LruCacheTest.cs](../../AuthMicroservice.Test/CacheTests/LruCacheTest.cs) - Unit tests 
