import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient;
  prismaSlowQueryAttached?: boolean;
};

export interface PoolConfigOptions {
  connectionLimit?: number;
  poolTimeoutSec?: number;
}

/**
 * Appends explicit connection_limit and pool_timeout query params to a PostgreSQL
 * DATABASE_URL when not already configured, allowing web and worker processes to
 * share PostgreSQL's max_connections budget safely.
 */
export function buildPooledDatabaseUrl(
  rawUrl: string | undefined,
  opts: PoolConfigOptions = {},
): string | undefined {
  if (!rawUrl) return rawUrl;
  try {
    const parsed = new URL(rawUrl);
    if (!parsed.protocol.startsWith("postgres")) return rawUrl;

    const envLimit = Number.parseInt(process.env.DATABASE_CONNECTION_LIMIT || "", 10);
    const limit = opts.connectionLimit ?? (Number.isFinite(envLimit) && envLimit > 0 ? envLimit : undefined);
    if (limit && !parsed.searchParams.has("connection_limit")) {
      parsed.searchParams.set("connection_limit", String(limit));
    }

    const envTimeout = Number.parseInt(process.env.DATABASE_POOL_TIMEOUT || "", 10);
    const timeout = opts.poolTimeoutSec ?? (Number.isFinite(envTimeout) && envTimeout > 0 ? envTimeout : undefined);
    if (timeout && !parsed.searchParams.has("pool_timeout")) {
      parsed.searchParams.set("pool_timeout", String(timeout));
    }

    return parsed.toString();
  } catch {
    return rawUrl;
  }
}

export function getSlowQueryThresholdMs(): number {
  const parsed = Number.parseInt(process.env.SLOW_QUERY_MS || "200", 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 200;
}

function createPrismaClient(): PrismaClient {
  const enableSlowQueryLog = process.env.LOG_SLOW_QUERIES !== "false" && process.env.NODE_ENV !== "test";
  const pooledUrl = buildPooledDatabaseUrl(process.env.DATABASE_URL);

  const client = new PrismaClient({
    ...(pooledUrl ? { datasources: { db: { url: pooledUrl } } } : {}),
    log: [
      ...(process.env.NODE_ENV === "development" ? (["error", "warn"] as const) : (["error"] as const)),
      ...(enableSlowQueryLog ? ([{ emit: "event", level: "query" }] as const) : []),
    ],
  });

  if (enableSlowQueryLog && !globalForPrisma.prismaSlowQueryAttached) {
    const thresholdMs = getSlowQueryThresholdMs();
    client.$on("query", (event) => {
      if (event.duration >= thresholdMs) {
        // Never log query parameter values (LGPD PII protection)
        const compactSql = event.query.replace(/\s+/g, " ").trim().slice(0, 160);
        console.warn(`[prisma:slow-query] ${event.duration}ms (>=${thresholdMs}ms) ${compactSql}`);
      }
    });
    globalForPrisma.prismaSlowQueryAttached = true;
  }

  return client;
}

export const prisma = globalForPrisma.prisma ?? createPrismaClient();

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;
