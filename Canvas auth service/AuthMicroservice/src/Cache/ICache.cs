namespace Cache
{
    public interface ICache<T>
    {
        public bool Check(string key, out T item);

        public void Add(string key, T item);

        public void Remove(string key);
        
    }   // EOC 
}   // EON
