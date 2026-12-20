"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import type { MarketingSettings } from "@/lib/settings";

const GTM_ID_RE = /^GTM-[A-Z0-9]{4,16}$/;
const GA4_ID_RE = /^G-[A-Z0-9]{6,16}$/;
const ADS_ID_RE = /^AW-\d{6,16}$/;
const META_PIXEL_RE = /^\d{8,20}$/;

type FbqFn = ((...args: unknown[]) => void) & {
  callMethod?: (...args: unknown[]) => void;
  queue?: unknown[];
  push?: (...args: unknown[]) => void;
  loaded?: boolean;
  version?: string;
};

declare global {
  interface Window {
    dataLayer: unknown[];
    gtag?: (...args: unknown[]) => void;
    fbq?: FbqFn;
    _fbq?: FbqFn;
  }
}

export function MarketingTags({ marketing }: { marketing: MarketingSettings }) {
  const pathname = usePathname() || "/";

  useEffect(() => {
    // LGPD Art. 11: NEVER inject third-party marketing/analytics pixels inside clinical or admin portals
    if (pathname.startsWith("/conta") || pathname.startsWith("/admin")) return;

    const consent = localStorage.getItem("apnutri-consent");
    if (consent !== "all" && consent !== "metrics") return;

    const gtmId = marketing.gtmId && GTM_ID_RE.test(marketing.gtmId) ? marketing.gtmId : "";
    const ga4Id = marketing.ga4Id && GA4_ID_RE.test(marketing.ga4Id) ? marketing.ga4Id : "";
    const googleAdsId = marketing.googleAdsId && ADS_ID_RE.test(marketing.googleAdsId) ? marketing.googleAdsId : "";
    const metaPixelId = marketing.metaPixelId && META_PIXEL_RE.test(marketing.metaPixelId) ? marketing.metaPixelId : "";

    if (!gtmId && !ga4Id && !googleAdsId && !metaPixelId) return;

    window.dataLayer = window.dataLayer || [];
    window.gtag = function gtag(...args: unknown[]) {
      window.dataLayer.push(args);
    };
    window.gtag("consent", "default", {
      ad_storage: consent === "all" ? "granted" : "denied",
      analytics_storage: "granted",
      ad_user_data: consent === "all" ? "granted" : "denied",
      ad_personalization: consent === "all" ? "granted" : "denied",
    });

    if (gtmId) {
      if (document.getElementById("gtm-script")) return;
      const s = document.createElement("script");
      s.id = "gtm-script";
      s.async = true;
      s.src = `https://www.googletagmanager.com/gtm.js?id=${encodeURIComponent(gtmId)}`;
      document.head.appendChild(s);
      window.dataLayer.push({ "gtm.start": Date.now(), event: "gtm.js" });
      return;
    }

    if (ga4Id && !document.getElementById("ga4-script")) {
      const s = document.createElement("script");
      s.id = "ga4-script";
      s.async = true;
      s.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(ga4Id)}`;
      document.head.appendChild(s);
      window.gtag("js", new Date());
      window.gtag("config", ga4Id);
    }

    if (googleAdsId && !document.getElementById("gads-script")) {
      const s = document.createElement("script");
      s.id = "gads-script";
      s.async = true;
      s.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(googleAdsId)}`;
      document.head.appendChild(s);
      window.gtag("config", googleAdsId);
    }

    if (metaPixelId && consent === "all" && !document.getElementById("meta-pixel-script")) {
      if (!window.fbq) {
        const fbq: FbqFn = function fbqStub(...args: unknown[]) {
          if (fbq.callMethod) fbq.callMethod(...args);
          else fbq.queue?.push(args);
        };
        fbq.push = fbq;
        fbq.loaded = true;
        fbq.version = "2.0";
        fbq.queue = [];
        window.fbq = fbq;
        window._fbq = fbq;
      }
      const s = document.createElement("script");
      s.id = "meta-pixel-script";
      s.async = true;
      s.src = "https://connect.facebook.net/en_US/fbevents.js";
      document.head.appendChild(s);
      window.fbq("init", metaPixelId);
      window.fbq("track", "PageView");
    }
  }, [marketing, pathname]);

  return null;
}

export function track(event: string, params?: Record<string, unknown>) {
  if (typeof window === "undefined") return;
  if (window.location.pathname.startsWith("/conta") || window.location.pathname.startsWith("/admin")) return;
  window.dataLayer = window.dataLayer || [];
  window.dataLayer.push({ event, ...params });
  window.gtag?.("event", event, params);
}
