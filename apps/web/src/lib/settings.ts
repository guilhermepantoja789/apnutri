import { prisma } from "@apnutri/db";
import { cache } from "react";
import { cacheGetOrSet, SETTINGS_CACHE_KEY } from "./cache";

export type Branding = {
  clinicName: string;
  tagline: string;
  primaryColor: string;
  accentColor: string;
  bgColor: string;
  surfaceColor: string;
  textColor: string;
  mutedColor: string;
  fontHeading: string;
  fontBody: string;
  logoUrl: string;
  heroImageUrl: string;
};

export type SiteContent = {
  heroTitle: string;
  heroSubtitle: string;
  about: string;
  address: string;
  city: string;
  instagram: string;
  whatsappDisplay: string;
  whatsappMessage?: string;
  floatingWhatsapp: boolean;
  faq: { q: string; a: string }[];
  services: { title: string; description: string }[];
};

export type PixSettings = {
  key: string;
  keyType: string;
  merchantName: string;
  merchantCity: string;
  enabled: boolean;
};

export type MarketingSettings = {
  gtmId: string;
  ga4Id: string;
  metaPixelId: string;
  googleAdsId: string;
  googleAdsScheduleLabel: string;
  googleAdsSignupLabel: string;
  googleAdsPurchaseLabel: string;
};

export type LgpdSettings = {
  privacyUrl: string;
  termsUrl?: string;
  consentText: string;
  controllerName?: string;
  controllerDocument?: string;
  contactEmail?: string;
  privacyCustomText?: string;
  termsCustomText?: string;
  policyUpdatedAt?: string;
};

export type IntegrationsSettings = {
  googleCalendarConnected: boolean;
  whatsappConnected: boolean;
  aiPlateDailyLimit?: number;
  sharePatientsAcrossClinic?: boolean;
};

export const getSettings = cache(async () => {
  const fallback = {
    branding: {
      clinicName: "Apnutri",
      tagline: "Nutrição com acompanhamento de verdade",
      primaryColor: "#3F6B4B",
      accentColor: "#C4785A",
      bgColor: "#F6F1E7",
      surfaceColor: "#FFFCF7",
      textColor: "#1C2B24",
      mutedColor: "#5C6B63",
      fontHeading: "Fraunces",
      fontBody: "Figtree",
      logoUrl: "/brand/icon.png",
      heroImageUrl: "",
    } satisfies Branding,
    content: {
      heroTitle: "Cuidado nutricional que cabe na sua rotina",
      heroSubtitle: "Agende, acompanhe e converse pelo site ou WhatsApp.",
      about: "",
      address: "",
      city: "",
      instagram: "",
      whatsappDisplay: "",
      whatsappMessage: "",
      floatingWhatsapp: true,
      faq: [],
      services: [],
    } satisfies SiteContent,
    pix: { key: "", keyType: "aleatoria", merchantName: "APNUTRI", merchantCity: "SAO PAULO", enabled: false } satisfies PixSettings,
    marketing: {
      gtmId: "",
      ga4Id: "",
      metaPixelId: "",
      googleAdsId: "",
      googleAdsScheduleLabel: "",
      googleAdsSignupLabel: "",
      googleAdsPurchaseLabel: "",
    } satisfies MarketingSettings,
    lgpd: {
      privacyUrl: "/privacidade",
      termsUrl: "/termos",
      consentText: "",
      controllerName: "",
      controllerDocument: "",
      contactEmail: "",
      privacyCustomText: "",
      termsCustomText: "",
      policyUpdatedAt: "",
    } satisfies LgpdSettings,
    integrations: { googleCalendarConnected: false, whatsappConnected: false } as IntegrationsSettings,
  };
  try {
    const { value } = await cacheGetOrSet(SETTINGS_CACHE_KEY, 120, async () => {
      const row = await prisma.siteSettings.findUnique({ where: { id: "default" } });
      if (!row) return fallback;
      return {
        branding: row.branding as Branding,
        content: { ...fallback.content, ...((row.content as Partial<SiteContent> | null) || {}) },
        pix: row.pix as PixSettings,
        marketing: row.marketing as MarketingSettings,
        lgpd: { ...fallback.lgpd, ...((row.lgpd as Partial<LgpdSettings> | null) || {}) },
        integrations: {
          ...fallback.integrations,
          ...((row.integrations as Partial<IntegrationsSettings> | null) || {}),
        },
      };
    });
    return value;
  } catch {
    return fallback;
  }
});
