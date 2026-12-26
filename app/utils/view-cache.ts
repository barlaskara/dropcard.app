export interface ViewCacheEntry<T> {
  data: T;
  updatedAt: number;
}

export interface ViewCacheReadResult<T> {
  data: T;
  updatedAt: number;
  fresh: boolean;
}

const MAX_MEMORY_ENTRIES = 64;

const memoryCache = new Map<string, ViewCacheEntry<unknown>>();
const inflightRequests = new Map<string, Promise<unknown>>();

function touchMemoryEntry<T>(key: string, entry: ViewCacheEntry<T>): void {
  if (memoryCache.has(key)) {
    memoryCache.delete(key);
  }
  memoryCache.set(key, entry);
  while (memoryCache.size > MAX_MEMORY_ENTRIES) {
    const oldestKey = memoryCache.keys().next().value;
    if (oldestKey === undefined) break;
    memoryCache.delete(oldestKey);
  }
}

export function readViewCache<T>(
  key: string,
  ttlMs: number,
): ViewCacheReadResult<T> | null {
  const entry = memoryCache.get(key) as ViewCacheEntry<T> | undefined;
  if (!entry) return null;

  touchMemoryEntry(key, entry);
  return {
    data: entry.data,
    updatedAt: entry.updatedAt,
    fresh: Date.now() - entry.updatedAt < ttlMs,
  };
}

export function writeViewCache<T>(key: string, data: T): number {
  const updatedAt = Date.now();
  touchMemoryEntry(key, { data, updatedAt });
  return updatedAt;
}

export function invalidateViewCachePrefix(prefix: string): void {
  for (const key of Array.from(memoryCache.keys())) {
    if (key.startsWith(prefix)) {
      memoryCache.delete(key);
    }
  }
}

export function dedupeInflight<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const existing = inflightRequests.get(key);
  if (existing) {
    return existing as Promise<T>;
  }
  let rawPromise: Promise<T>;
  try {
    rawPromise = Promise.resolve(fn());
  } catch (err) {
    return Promise.reject(err);
  }
  const promise = rawPromise.finally(() => {
    if (inflightRequests.get(key) === promise) {
      inflightRequests.delete(key);
    }
  });
  inflightRequests.set(key, promise);
  return promise;
}

export function clearAllViewCaches(): void {
  memoryCache.clear();
  inflightRequests.clear();
}
