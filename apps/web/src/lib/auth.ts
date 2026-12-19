import { prisma } from "@apnutri/db";
import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { nextCookies } from "better-auth/next-js";
import { twoFactor } from "better-auth/plugins";
import { compare, hash } from "bcryptjs";

export const auth = betterAuth({
  database: prismaAdapter(prisma, { provider: "postgresql" }),
  secret: process.env.BETTER_AUTH_SECRET,
  baseURL: process.env.BETTER_AUTH_URL || process.env.APP_URL || "http://localhost:3000",
  trustedOrigins: [
    process.env.APP_URL || "http://localhost:3000",
    "http://localhost:3000",
    "http://localhost:3001",
    "http://localhost:8080",
    "http://localhost:8081",
  ],
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 8,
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
    useSecureCookies: (process.env.APP_URL || "").startsWith("https://"),
  },
});

export type Session = typeof auth.$Infer.Session;
