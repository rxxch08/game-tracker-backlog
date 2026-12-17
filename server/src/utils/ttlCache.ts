type CacheEntry<T> = { value: T; expiresAt: number };

// Minimal in-memory cache with expiry. When full, the oldest entry is evicted.
export const createTtlCache = <T>(ttlMs: number, maxSize: number) => {
  const store = new Map<string, CacheEntry<T>>();

  const get = (key: string): T | undefined => {
    const entry = store.get(key);
    if (!entry) {
      return undefined;
    }
    if (entry.expiresAt < Date.now()) {
      store.delete(key);
      return undefined;
    }
    return entry.value;
  };

  const set = (key: string, value: T) => {
    if (store.size >= maxSize && !store.has(key)) {
      const oldestKey = store.keys().next().value;
      if (oldestKey !== undefined) {
        store.delete(oldestKey);
      }
    }
    store.set(key, { value, expiresAt: Date.now() + ttlMs });
  };

  return { get, set };
};