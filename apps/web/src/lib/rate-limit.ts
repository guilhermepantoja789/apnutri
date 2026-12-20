import { getRedis } from "./queue";

const ATOMIC_INCR_EXPIRE = `
local current = redis.call("INCR", KEYS[1])
if current == 1 then
  redis.call("EXPIRE", KEYS[1], ARGV[1])
end
return current
`;

export async function rateLimit(key: string, limit: number, windowSec: number): Promise<boolean> {
  const redis = getRedis();
  const k = `rl:${key}`;
  const n = Number(await redis.eval(ATOMIC_INCR_EXPIRE, 1, k, String(windowSec)));
  return n <= limit;
}

export function getClientIp(req: { headers: { get(name: string): string | null } }): string {
  const cf = req.headers.get("cf-connecting-ip")?.trim();
  if (cf) return cf;
  const xff = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  if (xff) return xff;
  return req.headers.get("x-real-ip")?.trim() || "unknown";
}
