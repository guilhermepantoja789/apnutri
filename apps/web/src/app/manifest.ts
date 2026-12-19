import type { MetadataRoute } from "next";
import { getSettings } from "@/lib/settings";

export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const { branding } = await getSettings();
  return {
    name: branding.clinicName,
    short_name: branding.clinicName.slice(0, 12),
    description: branding.tagline,
    start_url: "/conta",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: branding.bgColor,
    theme_color: branding.primaryColor,
    lang: "pt-BR",
    categories: ["health", "lifestyle", "medical"],
    icons: [
      { src: "/icon/192", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon/512", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon/512", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Agendar", url: "/conta/agenda", icons: [{ src: "/icon/192", sizes: "192x192" }] },
      { name: "Meu plano", url: "/conta/plano", icons: [{ src: "/icon/192", sizes: "192x192" }] },
      { name: "Chat", url: "/conta/chat", icons: [{ src: "/icon/192", sizes: "192x192" }] },
    ],
    share_target: {
      action: "/conta/chat",
      method: "GET",
      params: { text: "q" },
    },
  };
}
