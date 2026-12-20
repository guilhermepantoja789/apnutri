import { NextRequest } from "next/server";
import { getSettings } from "@/lib/settings";
import { renderBrandIconResponse } from "@/lib/brand-icon";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest, ctx: { params: Promise<{ size?: string }> }) {
  const { size } = await ctx.params;
  const n = Math.min(1024, Math.max(16, Number(size) || 192));
  const maskable = req.nextUrl.searchParams.get("maskable") === "1";
  const { branding } = await getSettings();

  return renderBrandIconResponse({ branding, size: n, maskable });
}
