"use client";

import { useEffect, useState } from "react";
import { WifiOff } from "lucide-react";

/**
 * Global native-like PWA runtime controller for iOS & Android:
 * - Tracks `display-mode: standalone` on <html data-standalone="true">
 * - Tracks focused text inputs on touch devices (<html data-keyboard-open="true">)
 *   so fixed floating overlays (install prompt, WhatsApp FAB, consent bar) hide
 *   while typing without shrinking the layout viewport or shifting in-flow bars
 * - Resets stray iOS visualViewport scroll offset cleanly after dismissing keyboard
 * - Shows a compact native connectivity pill when the device goes offline
 */
export function PwaRuntime() {
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    const root = document.documentElement;

    // 1. Standalone detection (iOS + Android)
    const mq = window.matchMedia("(display-mode: standalone)");
    const updateStandalone = () => {
      const isStandalone =
        mq.matches || (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
      if (isStandalone) {
        root.dataset.standalone = "true";
      } else {
        delete root.dataset.standalone;
      }
    };
    updateStandalone();
    mq.addEventListener?.("change", updateStandalone);

    // 2. Track text input focus on coarse-pointer (mobile) devices.
    // IMPORTANT: Never dynamically shrink --app-height to visualViewport.height or
    // hide in-flow layout elements (like bottom tab bars) on iOS. WebKit pans
    // visualViewport.offsetTop when focusing an input; shrinking the frame at the
    // same time pushes the app above the viewport (all-white screen) and desyncs
    // native caret/text-selection coordinates.
    const isTextEntryElement = (el: Element | null): boolean => {
      if (!el) return false;
      const tag = el.tagName;
      if (tag === "TEXTAREA") return true;
      if (tag === "INPUT") {
        const type = ((el as HTMLInputElement).type || "text").toLowerCase();
        return !["checkbox", "radio", "button", "submit", "reset", "file", "range", "color"].includes(type);
      }
      return (el as HTMLElement).isContentEditable === true;
    };

    let blurResetTimer: number | null = null;

    const handleFocusIn = (event: FocusEvent) => {
      if (blurResetTimer !== null) {
        window.clearTimeout(blurResetTimer);
        blurResetTimer = null;
      }
      const isCoarsePointer = window.matchMedia("(pointer: coarse)").matches;
      if (isCoarsePointer && isTextEntryElement(event.target as Element | null)) {
        root.dataset.keyboardOpen = "true";
      }
    };

    const handleFocusOut = () => {
      if (blurResetTimer !== null) {
        window.clearTimeout(blurResetTimer);
      }
      blurResetTimer = window.setTimeout(() => {
        blurResetTimer = null;
        if (!isTextEntryElement(document.activeElement)) {
          delete root.dataset.keyboardOpen;
          // In full-viewport PWA shells, clear any residual iOS visual-viewport scroll
          // once the keyboard finishes dismissing.
          if (document.querySelector(".pwa-frame") && window.scrollY > 0) {
            window.scrollTo({ top: 0, left: 0 });
          }
        }
      }, 150);
    };

    document.addEventListener("focusin", handleFocusIn);
    document.addEventListener("focusout", handleFocusOut);

    // 3. Connectivity indicator
    const syncOnline = () => setOffline(!navigator.onLine);
    syncOnline();
    window.addEventListener("online", syncOnline);
    window.addEventListener("offline", syncOnline);

    return () => {
      if (blurResetTimer !== null) window.clearTimeout(blurResetTimer);
      mq.removeEventListener?.("change", updateStandalone);
      document.removeEventListener("focusin", handleFocusIn);
      document.removeEventListener("focusout", handleFocusOut);
      window.removeEventListener("online", syncOnline);
      window.removeEventListener("offline", syncOnline);
    };
  }, []);

  if (!offline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-x-0 top-0 z-[70] flex justify-center px-4 pt-[calc(env(safe-area-inset-top,0px)+0.5rem)] pointer-events-none"
    >
      <div className="inline-flex items-center gap-2 rounded-full bg-stone-900/95 px-3.5 py-1.5 text-xs font-medium text-white shadow-lg">
        <WifiOff className="h-3.5 w-3.5 text-amber-300" />
        <span>Sem conexão · modo offline ativo</span>
      </div>
    </div>
  );
}
