import type { ProfileGetOutput } from "@dropnote/contracts";
import { apiClient } from "~/adapters/web/apiClient";
import { TTL_PROFILE_GET_MS } from "~/config/cacheTtls";
import {
  dedupeInflight,
  invalidateViewCachePrefix,
  readViewCache,
  writeViewCache,
} from "~/utils/view-cache";

const PROFILE_CACHE_KEY = "profile:me";

export async function fetchProfileCached(options?: {
  force?: boolean;
}): Promise<ProfileGetOutput> {
  if (!options?.force) {
    const cached = readViewCache<ProfileGetOutput>(PROFILE_CACHE_KEY, TTL_PROFILE_GET_MS);
    if (cached?.fresh) {
      return cached.data;
    }
  }

  const fetchFn = async () => {
    const res = await apiClient.profile.get();
    writeViewCache(PROFILE_CACHE_KEY, res);
    return res;
  };

  return options?.force ? fetchFn() : dedupeInflight(PROFILE_CACHE_KEY, fetchFn);
}

export function invalidateCachedProfile(): void {
  invalidateViewCachePrefix("profile:");
}
