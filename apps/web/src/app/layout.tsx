import type { Metadata, Viewport } from "next";
import { connection } from "next/server";
import { Figtree, Fraunces } from "next/font/google";
import "./globals.css";
import { getSettings } from "@/lib/settings";
import { getBrandIconVersion } from "@/lib/brand-icon";
import { MarketingTags } from "@/components/marketing-tags";
import { ConsentBanner } from "@/components/consent-banner";
import { InstallPrompt } from "@/components/install-prompt";
import { FloatingWhatsapp } from "@/components/floating-whatsapp";
import { PwaRuntime } from "@/components/pwa-runtime";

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
  const v = getBrandIconVersion(branding);
  return {
    title: { default: branding.clinicName, template: `%s · ${branding.clinicName}` },
    description: content.heroSubtitle || branding.tagline,
    applicationName: branding.clinicName,
    appleWebApp: {
      capable: true,
      title: branding.clinicName,
      statusBarStyle: "default",
    },
    formatDetection: {
      telephone: false,
      date: false,
      email: false,
      address: false,
    },
    other: {
      "mobile-web-app-capable": "yes",
      "msapplication-tap-highlight": "no",
    },
    icons: {
      icon: [
        { url: `/icon?v=${v}`, sizes: "32x32", type: "image/png" },
        { url: `/icon/192?v=${v}`, sizes: "192x192", type: "image/png" },
      ],
      shortcut: [{ url: `/icon?v=${v}`, type: "image/png" }],
      apple: [{ url: `/apple-icon?v=${v}`, sizes: "180x180", type: "image/png" }],
    },
  };
}

export async function generateViewport(): Promise<Viewport> {
  const { branding } = await getSettings();
  const surfaceColor = branding.surfaceColor || branding.bgColor || "#fffcf7";
  return {
    colorScheme: "light",
    themeColor: [
      { media: "(prefers-color-scheme: light)", color: surfaceColor },
      { media: "(prefers-color-scheme: dark)", color: surfaceColor },
    ],
    width: "device-width",
    initialScale: 1,
    maximumScale: 1,
    userScalable: false,
    viewportFit: "cover",
    interactiveWidget: "resizes-content",
  };
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  await connection();
  const settings = await getSettings();
  const b = settings.branding;
  const surfaceColor = b.surfaceColor || b.bgColor || "#fffcf7";
  return (
    <html
      lang="pt-BR"
      className={`${heading.variable} ${body.variable}`}
      style={
        {
          backgroundColor: surfaceColor,
          "--brand": b.primaryColor,
          "--accent": b.accentColor,
          "--paper": b.bgColor,
          "--surface": surfaceColor,
          "--ink": b.textColor,
          "--muted": b.mutedColor,
          "--font-heading": "var(--font-heading-face)",
          "--font-body": "var(--font-body-face)",
        } as React.CSSProperties
      }
    >
      <body className="min-h-dvh antialiased leaf-grid">
        <PwaRuntime />
        <MarketingTags marketing={settings.marketing} />
        {children}
        <ConsentBanner
          text={settings.lgpd.consentText}
          privacyUrl={settings.lgpd.privacyUrl}
          termsUrl={settings.lgpd.termsUrl}
        />
        <InstallPrompt name={b.clinicName} logoUrl={b.logoUrl} />
        <FloatingWhatsapp
          phone={settings.content.whatsappDisplay}
          enabled={settings.content.floatingWhatsapp}
          message={settings.content.whatsappMessage}
          clinicName={b.clinicName}
        />
      </body>
    </html>
  );
}
