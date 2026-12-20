import { getSettings } from "@/lib/settings";
import { renderBrandIconResponse } from "@/lib/brand-icon";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default async function AppleIcon() {
  const { branding } = await getSettings();
  return renderBrandIconResponse({ branding, size: 180, appleTouch: true });
}
