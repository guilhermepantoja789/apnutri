import { getRedis } from "./queue";

export async function rateLimit(key: string, limit: number, windowSec: number) {
  const redis = getRedis();
  const k = `rl:${key}`;
  const n = await redis.incr(k);
  if (n === 1) await redis.expire(k, windowSec);
  return n <= limit;
}
