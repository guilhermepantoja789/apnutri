import { NextRequest } from "next/server";
import { ImageResponse } from "next/og";
import { getSettings } from "@/lib/settings";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest, ctx: { params: Promise<{ size?: string }> }) {
  const { size } = await ctx.params;
  const n = Math.min(1024, Math.max(32, Number(size) || 192));
  const maskable = req.nextUrl.searchParams.get("maskable") === "1";
  const { branding } = await getSettings();
  const initial = (branding.clinicName || "A").slice(0, 1).toUpperCase();

  return new ImageResponse(
    (
      <div
        style={{
          width: n,
          height: n,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: branding.primaryColor || "#214e3d",
          color: "#ffffff",
          fontSize: maskable ? Math.round(n * 0.36) : Math.round(n * 0.44),
          fontWeight: 700,
          borderRadius: maskable ? 0 : Math.round(n * 0.22),
          letterSpacing: "-0.04em",
        }}
      >
        {initial}
      </div>
    ),
    { width: n, height: n },
  );
}
