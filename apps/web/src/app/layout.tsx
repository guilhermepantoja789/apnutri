import type { Metadata, Viewport } from "next";
import { connection } from "next/server";
import { Figtree, Fraunces } from "next/font/google";
import "./globals.css";
import { getSettings } from "@/lib/settings";
import { MarketingTags } from "@/components/marketing-tags";
import { ConsentBanner } from "@/components/consent-banner";
import { InstallPrompt } from "@/components/install-prompt";
import { FloatingWhatsapp } from "@/components/floating-whatsapp";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const heading = Fraunces({
  subsets: ["latin"],
  variable: "--font-heading-face",
  display: "swap",
});

const body = Figtree({
  subsets: ["latin"],
  variable: "--font-body-face",
  display: "swap",
});

export async function generateMetadata(): Promise<Metadata> {
  const { branding, content } = await getSettings();
  return {
    title: { default: branding.clinicName, template: `%s · ${branding.clinicName}` },
    description: content.heroSubtitle || branding.tagline,
    applicationName: branding.clinicName,
    appleWebApp: { capable: true, title: branding.clinicName, statusBarStyle: "default" },
    formatDetection: { telephone: false },
    icons: { icon: "/icon", apple: "/apple-icon" },
  };
}

export async function generateViewport(): Promise<Viewport> {
  const { branding } = await getSettings();
  return {
    themeColor: branding.primaryColor,
    width: "device-width",
    initialScale: 1,
    viewportFit: "cover",
  };
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  await connection();
  const settings = await getSettings();
  const b = settings.branding;
  return (
    <html lang="pt-BR" className={`${heading.variable} ${body.variable}`}>
      <body
        className="min-h-dvh antialiased leaf-grid"
        style={
          {
            "--brand": b.primaryColor,
            "--accent": b.accentColor,
            "--paper": b.bgColor,
            "--surface": b.surfaceColor,
            "--ink": b.textColor,
            "--muted": b.mutedColor,
            "--font-heading": "var(--font-heading-face)",
            "--font-body": "var(--font-body-face)",
          } as React.CSSProperties
        }
      >
        <MarketingTags marketing={settings.marketing} />
        {children}
        <ConsentBanner text={settings.lgpd.consentText} />
        <InstallPrompt name={b.clinicName} />
        <FloatingWhatsapp phone={settings.content.whatsappDisplay} enabled={settings.content.floatingWhatsapp} />
      </body>
    </html>
  );
}
