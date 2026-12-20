import { getSettings } from "@/lib/settings";
import { renderBrandIconResponse } from "@/lib/brand-icon";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const size = { width: 32, height: 32 };
export const contentType = "image/png";

export default async function Icon() {
  const { branding } = await getSettings();
  return renderBrandIconResponse({ branding, size: 32 });
}
