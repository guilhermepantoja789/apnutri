import { NextRequest } from "next/server";
import { ImageResponse } from "next/og";
import { getSettings } from "@/lib/settings";

export const runtime = "nodejs";

export const dynamic = "force-dynamic";

export async function GET(_req: NextRequest, ctx: { params: Promise<{ size?: string }> }) {
  const { size } = await ctx.params;
  const n = Math.min(1024, Math.max(32, Number(size) || 192));
  const { branding } = await getSettings();
  return new ImageResponse(
    (
      <div
        style={{
          width: n,
          height: n,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: branding.primaryColor,
          color: "white",
          fontSize: n * 0.42,
          fontWeight: 700,
          borderRadius: n * 0.22,
        }}
      >
        {(branding.clinicName || "A").slice(0, 1).toUpperCase()}
      </div>
    ),
    { width: n, height: n },
  );
}
