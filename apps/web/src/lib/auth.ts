import { prisma } from "@apnutri/db";
import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { nextCookies } from "better-auth/next-js";
import { twoFactor } from "better-auth/plugins";
import { compare, hash } from "bcryptjs";
import { getRedis } from "./queue";

const isProd = process.env.NODE_ENV === "production";
const appUrl = (process.env.APP_URL || "http://localhost:3000").replace(/\/$/, "");
const betterAuthUrl = (process.env.BETTER_AUTH_URL || appUrl).replace(/\/$/, "");

if (isProd && (!process.env.BETTER_AUTH_SECRET || process.env.BETTER_AUTH_SECRET.length < 32 || process.env.BETTER_AUTH_SECRET === "troque-por-um-segredo-longo")) {
  console.error("[security] BETTER_AUTH_SECRET ausente ou fraco em produção. Gere com: openssl rand -base64 48");
}

const trustedOrigins = Array.from(
  new Set(
    isProd
      ? [appUrl, betterAuthUrl]
      : [
          appUrl,
          betterAuthUrl,
          "http://localhost:3000",
          "http://localhost:3001",
          "http://localhost:8080",
          "http://localhost:8081",
        ],
  ),
);

export const auth = betterAuth({
  database: prismaAdapter(prisma, { provider: "postgresql" }),
  secondaryStorage: {
    get: async (key) => {
      try {
        return await getRedis().get(`ba:${key}`);
      } catch {
        return null;
      }
    },
    getAndDelete: async (key) => {
      try {
        const redis = getRedis();
        const val = await redis.getdel(`ba:${key}`);
        return val;
      } catch {
        return null;
      }
    },
    increment: async (key, ttl) => {
      try {
        const redis = getRedis();
        const res = await redis.eval(
          'local c = redis.call("INCR", KEYS[1]); if c == 1 then redis.call("EXPIRE", KEYS[1], ARGV[1]) end; return c',
          1,
          `ba:${key}`,
          String(Math.max(1, Math.ceil(ttl))),
        );
        return Number(res);
      } catch {
        return 1;
      }
    },
    set: async (key, value, ttl) => {
      try {
        if (ttl) await getRedis().set(`ba:${key}`, value, "EX", ttl);
        else await getRedis().set(`ba:${key}`, value);
      } catch {
        /* ignore transient redis error */
      }
    },
    delete: async (key) => {
      try {
        await getRedis().del(`ba:${key}`);
      } catch {
        /* ignore transient redis error */
      }
    },
  },
  secret: process.env.BETTER_AUTH_SECRET,
  baseURL: betterAuthUrl,
  trustedOrigins,
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 8,
    maxPasswordLength: 72,
    autoSignIn: true,
    password: {
      hash: async (password) => hash(password, 12),
      verify: async ({ hash: hashed, password }) => compare(password, hashed),
    },
  },
  session: {
    cookieCache: { enabled: true, maxAge: 60 * 5 },
    expiresIn: 60 * 60 * 24 * 14,
  },
  user: {
    additionalFields: {
      role: { type: "string", defaultValue: "PATIENT", input: false },
      phone: { type: "string", required: false, input: true },
    },
  },
  plugins: [
    twoFactor({
      issuer: "Apnutri",
    }),
    nextCookies(),
  ],
  advanced: {
    cookiePrefix: "apnutri",
    useSecureCookies: appUrl.startsWith("https://"),
    ipAddress: {
      ipAddressHeaders: ["cf-connecting-ip", "x-forwarded-for", "x-real-ip"],
      trustedProxies: ["10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16", "127.0.0.1/32", "::1/128"],
    },
  },
});

export type Session = typeof auth.$Infer.Session;
