"use client";

import { useEffect, useState } from "react";
import { Bell, CheckCircle2, X } from "lucide-react";
import { vibrateLight } from "@/lib/device";

export function EnablePush() {
  const [state, setState] = useState<"idle" | "busy" | "ok" | "hidden">("hidden");

  useEffect(() => {
    if (!("Notification" in window) || !("serviceWorker" in navigator)) return;
    if (Notification.permission === "granted" || Notification.permission === "denied") return;
    if (localStorage.getItem("apnutri_push_dismissed")) return;
    setState("idle");
  }, []);

  async function enable() {
    setState("busy");
    vibrateLight(12);
    try {
      const perm = await Notification.requestPermission();
      if (perm !== "granted") {
        setState("hidden");
        return;
      }
      const reg = await navigator.serviceWorker.ready;
      const vapid = await fetch("/api/push/vapid").then((r) => r.json());
      if (!vapid.key) {
        setState("hidden");
        return;
      }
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
    } catch {
      setState("idle");
    }
  }

  function dismiss() {
    localStorage.setItem("apnutri_push_dismissed", "1");
    setState("hidden");
  }

  if (state === "hidden") return null;

  if (state === "ok") {
    return (
      <div className="flex items-center gap-2.5 rounded-2xl border border-emerald-200 bg-emerald-50/80 px-4 py-3 text-xs font-medium text-emerald-900">
        <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
        <span>Lembretes e avisos da nutri ativados neste aparelho.</span>
      </div>
    );
  }

  return (
    <div className="card flex flex-wrap items-center justify-between gap-3 p-4">
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[color-mix(in_oklab,var(--brand)_12%,transparent)] text-[var(--brand)]">
          <Bell className="h-5 w-5" />
        </div>
        <div className="min-w-0">
          <p className="text-sm font-semibold text-[var(--ink)]">Ativar lembretes</p>
          <p className="text-xs leading-snug text-[var(--muted)]">Receba avisos de consultas, mensagens e metas.</p>
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-1.5">
        <button type="button" className="btn btn-primary btn-sm" disabled={state === "busy"} onClick={enable}>
          {state === "busy" ? "Ativando…" : "Ativar"}
        </button>
        <button
          type="button"
          onClick={dismiss}
          className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--muted)] hover:bg-[var(--paper)]"
          aria-label="Dispensar"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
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
