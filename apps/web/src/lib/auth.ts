import { prisma } from "@apnutri/db";
import { betterAuth } from "better-auth";
import { getOAuthState } from "better-auth/api";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { nextCookies } from "better-auth/next-js";
import { twoFactor } from "better-auth/plugins";
import { compare, hash } from "bcryptjs";
import { getRedis } from "./queue";
import {
  getGoogleAuthConfig,
  handleGoogleAccountLinked,
  validateGoogleOAuthPolicy,
} from "./google-auth";
import { isProductionEnvironment, resolveTrustedOrigins } from "./env";

const isProd = process.env.NODE_ENV === "production";
const isBuildPhase = process.env.NEXT_PHASE === "phase-production-build";
const appUrl = (process.env.APP_URL || "http://localhost:3000").replace(/\/$/, "");
const betterAuthUrl = (process.env.BETTER_AUTH_URL || appUrl).replace(/\/$/, "");
const googleAuthConfig = getGoogleAuthConfig();

if (
  isProd &&
  !isBuildPhase &&
  (!process.env.BETTER_AUTH_SECRET ||
    process.env.BETTER_AUTH_SECRET.length < 32 ||
    process.env.BETTER_AUTH_SECRET === "troque-por-um-segredo-longo")
) {
  console.error("[security] BETTER_AUTH_SECRET ausente ou fraco em produção. Gere com: openssl rand -base64 48");
}

const staticTrustedOrigins = resolveTrustedOrigins();

function isPrivateDevOrigin(origin: string): boolean {
  try {
    const u = new URL(origin);
    if (u.protocol !== "http:" && u.protocol !== "https:") return false;
    const h = u.hostname.toLowerCase();
    if (h === "localhost" || h === "127.0.0.1" || h === "::1") return true;
    if (h.endsWith(".local") || h.endsWith(".ts.net")) return true;
    if (/^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(h)) return true;
    if (/^192\.168\.\d{1,3}\.\d{1,3}$/.test(h)) return true;
    if (/^172\.(1[6-9]|2\d|3[0-1])\.\d{1,3}\.\d{1,3}$/.test(h)) return true;
    // Tailscale CGNAT 100.64.0.0/10
    if (/^100\.(6[4-9]|[7-9]\d|1[0-1]\d|12[0-7])\.\d{1,3}\.\d{1,3}$/.test(h)) return true;
    return false;
  } catch {
    return false;
  }
}

const trustedOrigins = isProductionEnvironment()
  ? staticTrustedOrigins
  : (request?: Request) => {
      const origin = request?.headers?.get("origin");
      if (origin && isPrivateDevOrigin(origin)) {
        return [...staticTrustedOrigins, origin];
      }
      return staticTrustedOrigins;
    };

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
  secret:
    process.env.BETTER_AUTH_SECRET ||
    (isBuildPhase ? "next-build-placeholder-".padEnd(32, "0") : undefined),
  baseURL: betterAuthUrl,
  trustedOrigins,
  onAPIError: {
    errorURL: "/entrar",
  },
  ...(googleAuthConfig
    ? {
        socialProviders: {
          google: {
            clientId: googleAuthConfig.clientId,
            clientSecret: googleAuthConfig.clientSecret,
            prompt: "select_account",
            includeGrantedScopes: false,
            accessType: "online",
            // Do NOT enable better-auth's `requireEmailVerification` here: in v1.7.0
            // link-account.mjs updates user.emailVerified in DB on auto-link but checks
            // the stale in-memory `user.emailVerified` before creating the session,
            // causing a false `email_not_verified` error on first link.
            // Google email_verified === true is strictly enforced in `validateGoogleOAuthPolicy`.
          },
        },
      }
    : {}),
  account: {
    encryptOAuthTokens: true,
    accountLinking: {
      enabled: true,
      trustedProviders: ["google"],
      requireLocalEmailVerified: false,
      allowDifferentEmails: false,
      updateUserInfoOnLink: false,
    },
  },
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
    validateUserInfo: async ({ user, source }) =>
      validateGoogleOAuthPolicy({ user, source }, (userId) =>
        prisma.user.findUnique({
          where: { id: userId },
          select: { deletedAt: true, role: true, twoFactorEnabled: true },
        }),
      ),
  },
  databaseHooks: {
    user: {
      create: {
        after: async (user) => {
          try {
            await prisma.patientProfile.upsert({
              where: { userId: user.id },
              update: {},
              create: { userId: user.id },
            });
          } catch (err) {
            console.error("[auth] Failed to create default PatientProfile:", err);
          }
        },
      },
    },
    account: {
      create: {
        after: async (account) => {
          if (account.providerId !== "google") return;
          try {
            const oauthState = await getOAuthState().catch(() => null);
            await handleGoogleAccountLinked(account.userId, Boolean(oauthState?.link), {
              findUserEmailVerified: async (userId) => {
                const row = await prisma.user.findUnique({
                  where: { id: userId },
                  select: { emailVerified: true },
                });
                return row ? row.emailVerified : null;
              },
              clearUnverifiedCredentials: async (userId) => {
                const [deletedCreds] = await prisma.$transaction([
                  prisma.account.deleteMany({
                    where: { userId, providerId: "credential" },
                  }),
                  prisma.session.deleteMany({
                    where: { userId },
                  }),
                ]);
                return deletedCreds.count;
              },
              recordAudit: async (action, userId, meta) => {
                await prisma.auditLog
                  .create({
                    data: {
                      userId,
                      actorRole: "PATIENT",
                      action,
                      entity: "User",
                      entityId: userId,
                      meta: meta ? (meta as object) : undefined,
                    },
                  })
                  .catch(() => null);
              },
            });
          } catch (err) {
            console.error("[auth] Failed post-link hygiene for Google account:", err);
          }
        },
      },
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
      trustedProxies: ["10.0.0.0/8", "100.64.0.0/10", "172.16.0.0/12", "192.168.0.0/16", "127.0.0.1/32", "::1/128"],
    },
  },
});

export type Session = typeof auth.$Infer.Session;
