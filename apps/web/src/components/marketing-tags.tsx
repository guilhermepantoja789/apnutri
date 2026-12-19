"use client";

import { useEffect } from "react";
import type { MarketingSettings } from "@/lib/settings";

declare global {
  interface Window {
    dataLayer: unknown[];
    gtag?: (...args: unknown[]) => void;
  }
}

export function MarketingTags({ marketing }: { marketing: MarketingSettings }) {
  useEffect(() => {
    const consent = localStorage.getItem("apnutri-consent");
    if (consent !== "all" && consent !== "metrics") return;

    window.dataLayer = window.dataLayer || [];
    window.gtag = function gtag() {
      window.dataLayer.push(arguments);
    };
    window.gtag("consent", "default", {
      ad_storage: consent === "all" ? "granted" : "denied",
      analytics_storage: "granted",
      ad_user_data: consent === "all" ? "granted" : "denied",
      ad_personalization: consent === "all" ? "granted" : "denied",
    });

    if (marketing.gtmId) {
      if (document.getElementById("gtm-script")) return;
      const s = document.createElement("script");
      s.id = "gtm-script";
      s.async = true;
      s.src = `https://www.googletagmanager.com/gtm.js?id=${marketing.gtmId}`;
      document.head.appendChild(s);
      window.dataLayer.push({ "gtm.start": Date.now(), event: "gtm.js" });
      return;
    }

    if (marketing.ga4Id) {
      const s = document.createElement("script");
      s.async = true;
      s.src = `https://www.googletagmanager.com/gtag/js?id=${marketing.ga4Id}`;
      document.head.appendChild(s);
      window.gtag("js", new Date());
      window.gtag("config", marketing.ga4Id);
    }

    if (marketing.googleAdsId) {
      const s = document.createElement("script");
      s.async = true;
      s.src = `https://www.googletagmanager.com/gtag/js?id=${marketing.googleAdsId}`;
      document.head.appendChild(s);
      window.gtag("config", marketing.googleAdsId);
    }

    if (marketing.metaPixelId && consent === "all") {
      const s = document.createElement("script");
      s.innerHTML = `!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');fbq('init','${marketing.metaPixelId}');fbq('track','PageView');`;
      document.head.appendChild(s);
    }
  }, [marketing]);

  return null;
}

export function track(event: string, params?: Record<string, unknown>) {
  if (typeof window === "undefined") return;
  window.dataLayer = window.dataLayer || [];
  window.dataLayer.push({ event, ...params });
  window.gtag?.("event", event, params);
}
