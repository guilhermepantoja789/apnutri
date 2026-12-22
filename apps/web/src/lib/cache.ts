import { getRedis } from "./queue";

export const SETTINGS_CACHE_KEY = "apnutri:cache:settings:default";
export const FOOD_SEARCH_CACHE_PREFIX = "apnutri:cache:food-search:";
export const FOOD_SUBSTITUTIONS_CACHE_PREFIX = "apnutri:cache:food-subs:";
export const PLAN_SNAPSHOT_CACHE_PREFIX = "apnutri:cache:plan-snapshot:";

const REDIS_OP_TIMEOUT_MS = 250;

function isCacheDisabled(): boolean {
  return process.env.NODE_ENV === "test" || process.env.DISABLE_REDIS_CACHE === "true";
}

function withTimeout<T>(promise: Promise<T>, fallback: T, ms = REDIS_OP_TIMEOUT_MS): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | null = null;
  return Promise.race([
    promise.finally(() => {
      if (timer) clearTimeout(timer);
    }),
    new Promise<T>((resolve) => {
      timer = setTimeout(() => resolve(fallback), ms);
      if (typeof timer === "object" && "unref" in timer) {
        timer.unref();
      }
    }),
  ]);
}

/**
 * Fail-open Redis JSON cache helper.
 * Never throws or blocks requests when Redis is unavailable or slow.
 */
export async function cacheGetOrSet<T>(
  key: string,
  ttlSec: number,
  fetcher: () => Promise<T>,
): Promise<{ value: T; hit: boolean }> {
  if (isCacheDisabled() || ttlSec <= 0) {
    return { value: await fetcher(), hit: false };
  }

  try {
    const redis = getRedis();
    if (redis.status === "ready") {
      const cached = await withTimeout(redis.get(key).catch(() => null), null);
      if (cached !== null) {
        try {
          return { value: JSON.parse(cached) as T, hit: true };
        } catch {
          // Corrupted cache entry — regenerate below
        }
      }
    }
  } catch {
    // Fail-open
  }

  const value = await fetcher();

  try {
    const redis = getRedis();
    if (redis.status === "ready") {
      const serialized = JSON.stringify(value);
      // Avoid caching huge payloads in Redis
      if (serialized.length <= 512_000) {
        void redis.set(key, serialized, "EX", ttlSec).catch(() => null);
      }
    }
  } catch {
    // Fail-open
  }

  return { value, hit: false };
}

export async function cacheDelete(...keys: string[]): Promise<void> {
  if (isCacheDisabled() || keys.length === 0) return;
  try {
    const redis = getRedis();
    if (redis.status !== "ready") return;
    await withTimeout(redis.del(...keys).catch(() => 0), 0);
  } catch {
    // Fail-open
  }
}

/**
 * Non-blocking cursor-based SCAN deletion for keys sharing a prefix.
 */
export async function cacheDeletePrefix(prefix: string): Promise<void> {
  if (isCacheDisabled() || !prefix) return;
  try {
    const redis = getRedis();
    if (redis.status !== "ready") return;
    let cursor = "0";
    let iterations = 0;
    do {
      const result = await withTimeout(
        redis.scan(cursor, "MATCH", `${prefix}*`, "COUNT", 100).catch(() => ["0", []] as [string, string[]]),
        ["0", []] as [string, string[]],
      );
      cursor = result[0];
      const matched = result[1];
      if (matched.length > 0) {
        await withTimeout(redis.del(...matched).catch(() => 0), 0);
      }
      iterations += 1;
    } while (cursor !== "0" && iterations < 50);
  } catch {
    // Fail-open
  }
}

export function planSnapshotCacheKey(userId: string): string {
  return `${PLAN_SNAPSHOT_CACHE_PREFIX}${userId}`;
}

export async function invalidateSettingsCache(): Promise<void> {
  await cacheDelete(SETTINGS_CACHE_KEY);
}

export async function invalidateFoodSearchCaches(): Promise<void> {
  await Promise.all([
    cacheDeletePrefix(FOOD_SEARCH_CACHE_PREFIX),
    cacheDeletePrefix(FOOD_SUBSTITUTIONS_CACHE_PREFIX),
  ]);
}

export async function invalidatePatientPlanSnapshotCache(userId: string | null | undefined): Promise<void> {
  if (!userId) return;
  await cacheDelete(planSnapshotCacheKey(userId));
}
