"use client";

import { useEffect, useState } from "react";

export function EnablePush() {
  const [state, setState] = useState<"idle" | "ok" | "no">("idle");

  useEffect(() => {
    if (!("Notification" in window) || !("serviceWorker" in navigator)) setState("no");
  }, []);

  async function enable() {
    const perm = await Notification.requestPermission();
    if (perm !== "granted") return;
    const reg = await navigator.serviceWorker.ready;
    const vapid = await fetch("/api/push/vapid").then((r) => r.json());
    if (!vapid.key) return;
    const sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(vapid.key),
    });
    await fetch("/api/push/subscribe", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(sub),
    });
    setState("ok");
  }

  if (state === "no") return null;
  if (state === "ok") return <p className="text-sm text-[var(--muted)]">Notificações ativas neste aparelho.</p>;
  return (
    <button className="btn btn-ghost text-sm" onClick={enable}>
      Ativar lembretes neste aparelho
    </button>
  );
}

function urlBase64ToUint8Array(base64String: string) {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(base64);
  const output = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; ++i) output[i] = raw.charCodeAt(i);
  return output;
}
