import path from "path";
import type { NextConfig } from "next";
import withSerwistInit from "@serwist/next";

const withSerwist = withSerwistInit({
  swSrc: "src/app/sw.ts",
  swDest: "public/sw.js",
  disable: process.env.NODE_ENV === "development",
});

const nextConfig: NextConfig = {
  output: "standalone",
  outputFileTracingRoot: path.join(__dirname, "../../"),
  ...(process.env.NODE_ENV !== "production"
    ? {
        allowedDevOrigins: [
          "localhost",
          "127.0.0.1",
          "192.168.*",
          "10.*",
          "100.*",
          "172.*",
          "*.local",
          "*.ts.net",
        ],
      }
    : {}),
  transpilePackages: ["@apnutri/db", "@apnutri/flows", "@apnutri/whatsapp", "@apnutri/nutrition", "@apnutri/ai"],
  serverExternalPackages: [
    "@prisma/client",
    "bullmq",
    "ioredis",
    "@googleapis/calendar",
    "@react-pdf/renderer",
    "pdfkit",
    "sharp",
  ],
  outputFileTracingIncludes: {
    "/api/meal-plans/**/*": [
      "../../node_modules/pdfkit/js/standard-fonts/**/*",
      "../../node_modules/pdfkit/js/data/**/*",
    ],
  },
  poweredByHeader: false,
  async headers() {
    // Keep build-time headers safe for both staging (private HTTP) and production (HTTPS)
    // so the exact same immutable Docker image can be promoted across environments.
    // Runtime HSTS, upgrade-insecure-requests, and X-Robots-Tag are enforced in middleware.ts and Caddy.
    const isProd = process.env.NODE_ENV === "production";
    const scriptSrc = [
      "'self'",
      "'unsafe-inline'",
      ...(isProd ? [] : ["'unsafe-eval'"]),
      "https://www.googletagmanager.com",
      "https://www.google-analytics.com",
      "https://connect.facebook.net",
    ].join(" ");
    const csp = [
      "default-src 'self'",
      `script-src ${scriptSrc}`,
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob: https://www.google-analytics.com https://www.facebook.com https://lh3.googleusercontent.com",
      "font-src 'self' data:",
      "connect-src 'self' https://www.google-analytics.com https://analytics.google.com https://www.facebook.com",
      "media-src 'self' blob:",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "frame-ancestors 'none'",
    ].join("; ");

    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(self), microphone=(self), geolocation=()" },
          { key: "Content-Security-Policy", value: csp },
          { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
          { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
        ],
      },
    ];
  },
};

export default withSerwist(nextConfig);
