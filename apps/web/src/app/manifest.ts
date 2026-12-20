import type { MetadataRoute } from "next";
import { getSettings } from "@/lib/settings";
import { getBrandIconVersion } from "@/lib/brand-icon";

export const dynamic = "force-dynamic";

export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const { branding } = await getSettings();
  const v = getBrandIconVersion(branding);
  return {
    id: "/",
    name: branding.clinicName,
    short_name: branding.clinicName.slice(0, 12),
    description: branding.tagline,
    start_url: "/conta?source=pwa",
    scope: "/",
    display: "standalone",
    display_override: ["standalone", "minimal-ui"],
    orientation: "portrait-primary",
    background_color: branding.bgColor || "#f6f1e7",
    theme_color: branding.surfaceColor || branding.bgColor || "#fffcf7",
    lang: "pt-BR",
    dir: "ltr",
    prefer_related_applications: false,
    categories: ["health", "lifestyle", "medical"],
    icons: [
      { src: `/icon/192?v=${v}`, sizes: "192x192", type: "image/png", purpose: "any" },
      { src: `/icon/512?v=${v}`, sizes: "512x512", type: "image/png", purpose: "any" },
      { src: `/icon/192?maskable=1&v=${v}`, sizes: "192x192", type: "image/png", purpose: "maskable" },
      { src: `/icon/512?maskable=1&v=${v}`, sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      {
        name: "Meu Plano",
        short_name: "Plano",
        url: "/conta/plano",
        icons: [{ src: `/icon/192?v=${v}`, sizes: "192x192", type: "image/png" }],
      },
      {
        name: "Diário & Água",
        short_name: "Diário",
        url: "/conta/diario",
        icons: [{ src: `/icon/192?v=${v}`, sizes: "192x192", type: "image/png" }],
      },
      {
        name: "Agendar Consulta",
        short_name: "Agendar",
        url: "/conta/agenda",
        icons: [{ src: `/icon/192?v=${v}`, sizes: "192x192", type: "image/png" }],
      },
      {
        name: "Falar com a Nutri",
        short_name: "Chat",
        url: "/conta/chat",
        icons: [{ src: `/icon/192?v=${v}`, sizes: "192x192", type: "image/png" }],
      },
    ],
    share_target: {
      action: "/conta/chat",
      method: "GET",
      enctype: "application/x-www-form-urlencoded",
      params: { text: "q" },
    },
  };
}
