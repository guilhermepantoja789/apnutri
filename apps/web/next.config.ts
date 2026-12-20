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
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(self), microphone=(self), geolocation=()" },
        ],
      },
    ];
  },
};

export default withSerwist(nextConfig);
