/// <reference lib="webworker" />
import { defaultCache } from "@serwist/next/worker";
import type { PrecacheEntry, SerwistGlobalConfig } from "serwist";
import { NetworkFirst, Serwist } from "serwist";

declare global {
  interface WorkerGlobalScope extends SerwistGlobalConfig {
    __SW_MANIFEST: (PrecacheEntry | string)[] | undefined;
  }
}

declare const self: ServiceWorkerGlobalScope;

const serwist = new Serwist({
  precacheEntries: self.__SW_MANIFEST,
  skipWaiting: true,
  clientsClaim: true,
  navigationPreload: true,
  runtimeCaching: [
    {
      matcher: ({ url }) =>
        url.pathname === "/api/patient/plan-snapshot" ||
        url.pathname === "/conta" ||
        url.pathname === "/conta/plano" ||
        url.pathname === "/conta/diario" ||
        url.pathname === "/conta/evolucao",
      handler: new NetworkFirst({
        cacheName: "apnutri-patient-offline",
        networkTimeoutSeconds: 4,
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

serwist.addEventListeners();
