import { isCacheEntry, parseVaryHeader, type CacheStore } from '@http-client-toolkit/core';

/**
 * The toolkit picks its error fallback before admission, when a different
 * bearer may still be valid. Do not offer a bearer-specific stale fallback.
 * Copy the entry so other clients sharing the store keep their own policy.
 */
export function dataCacheStore(source: CacheStore): CacheStore {
  return {
    async get(key) {
      const entry = await source.get(key);
      if (!isCacheEntry(entry)) return entry;
      const { metadata } = entry;
      if (
        metadata.cacheControl.staleIfError === undefined ||
        !parseVaryHeader(metadata.varyHeaders).includes('authorization')
      )
        return entry;
      return {
        ...entry,
        metadata: {
          ...metadata,
          cacheControl: { ...metadata.cacheControl, staleIfError: undefined },
        },
      };
    },
    set: source.set.bind(source),
    clear: source.clear.bind(source),
    delete: source.delete.bind(source),
    setWithTags: source.setWithTags.bind(source),
    invalidateByTag: source.invalidateByTag.bind(source),
    invalidateByTags: source.invalidateByTags.bind(source),
  };
}
