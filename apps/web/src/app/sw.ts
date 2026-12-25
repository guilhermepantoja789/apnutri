/// <reference lib="webworker" />
import { defaultCache } from "@serwist/next/worker";
import type { PrecacheEntry, SerwistGlobalConfig } from "serwist";
import { CacheFirst, CacheableResponsePlugin, ExpirationPlugin, NetworkFirst, Serwist } from "serwist";

declare global {
  interface WorkerGlobalScope extends SerwistGlobalConfig {
    __SW_MANIFEST: (PrecacheEntry | string)[] | undefined;
  }
}

declare const self: ServiceWorkerGlobalScope;

const CACHEABLE_MEDIA_PREFIXES = ["/api/files/foods/", "/api/files/feed/", "/api/files/vitrine/", "/uploads/brand/"];

function isCacheablePatientVisualAsset(pathname: string): boolean {
  return CACHEABLE_MEDIA_PREFIXES.some((prefix) => pathname.startsWith(prefix));
}

const serwist = new Serwist({
  precacheEntries: self.__SW_MANIFEST,
  skipWaiting: true,
  clientsClaim: true,
  navigationPreload: true,
  runtimeCaching: [
    {
      matcher: ({ url, request }) =>
        request.method === "GET" && isCacheablePatientVisualAsset(url.pathname),
      handler: new CacheFirst({
        cacheName: "apnutri-food-feed-images",
        plugins: [
          new CacheableResponsePlugin({ statuses: [200] }),
          new ExpirationPlugin({
            maxEntries: 250,
            maxAgeSeconds: 30 * 24 * 60 * 60,
            purgeOnQuotaError: true,
          }),
        ],
      }),
    },
    {
      matcher: ({ url }) =>
        url.pathname === "/api/patient/plan-snapshot" ||
        url.pathname === "/conta" ||
        url.pathname === "/conta/plano" ||
        url.pathname === "/conta/diario" ||
        url.pathname === "/conta/evolucao" ||
        url.pathname === "/conta/feed" ||
        url.pathname === "/conta/vitrine",
      handler: new NetworkFirst({
        cacheName: "apnutri-patient-offline",
        networkTimeoutSeconds: 4,
        plugins: [
          new CacheableResponsePlugin({ statuses: [200] }),
          new ExpirationPlugin({
            maxEntries: 30,
            maxAgeSeconds: 7 * 24 * 60 * 60,
            purgeOnQuotaError: true,
          }),
        ],
      }),
    },
    ...defaultCache,
  ],
  fallbacks: {
    entries: [{ url: "/offline", matcher: ({ request }) => request.destination === "document" }],
  },
});

self.addEventListener("push", (event) => {
  const data = event.data?.json() as { title?: string; body?: string; url?: string } | undefined;
  event.waitUntil(
    self.registration.showNotification(data?.title || "Apnutri", {
      body: data?.body || "Você tem uma novidade no acompanhamento.",
      icon: "/icon/192",
      data: { url: data?.url || "/conta" },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = (event.notification.data as { url?: string })?.url || "/conta";
  event.waitUntil(self.clients.openWindow(url));
});

// Bypass Service Worker interception for audio/video, PDF exports, byte-range requests,
// and sensitive clinical files (/api/files/plans, bia-reports, proofs, meals, chat-*).
// Non-PII catalog food thumbnails & clinic feed covers are allowed through to the
// dedicated CacheFirst runtime cache above.
self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  const isPrivateApiFile =
    url.pathname.startsWith("/api/files/") && !isCacheablePatientVisualAsset(url.pathname);

  if (
    request.headers.has("range") ||
    request.destination === "audio" ||
    request.destination === "video" ||
    url.pathname.startsWith("/uploads/chat-audio/") ||
    url.pathname.startsWith("/api/foods/search") ||
    url.pathname.startsWith("/api/foods/substitutions") ||
    isPrivateApiFile ||
    (url.pathname.startsWith("/api/meal-plans/") && url.pathname.endsWith("/pdf"))
  ) {
    event.stopImmediatePropagation();
  }
});

serwist.addEventListeners();
