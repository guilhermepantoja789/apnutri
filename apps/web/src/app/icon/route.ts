import { getSettings } from "@/lib/settings";
import { renderBrandIconResponse } from "@/lib/brand-icon";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const { branding } = await getSettings();
  return renderBrandIconResponse({ branding, size: 32 });
}
