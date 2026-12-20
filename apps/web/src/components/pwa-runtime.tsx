"use client";

import { useEffect, useState } from "react";
import { WifiOff } from "lucide-react";

/**
 * Global native-like PWA runtime controller for iOS & Android:
 * - Blocks accidental pinch-zoom & Safari gesture events in touch viewports
 * - Tracks `display-mode: standalone` on <html data-standalone="true">
 * - Tracks `visualViewport` height (--app-height) and software keyboard state
 *   (<html data-keyboard-open="true">) so fixed bottom bars hide while typing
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

    // 2. Block iOS Safari pinch/gesture zoom & accidental multi-touch zoom
    const preventGesture = (e: Event) => {
      e.preventDefault();
    };
    const preventMultiTouchZoom = (e: TouchEvent) => {
      if (e.touches.length > 1) {
        e.preventDefault();
      }
    };
    document.addEventListener("gesturestart", preventGesture, { passive: false });
    document.addEventListener("gesturechange", preventGesture, { passive: false });
    document.addEventListener("gestureend", preventGesture, { passive: false });
    document.addEventListener("touchmove", preventMultiTouchZoom, { passive: false });

    // 3. Track visualViewport height & software keyboard open state
    let baseHeight = window.innerHeight;
    const updateViewport = () => {
      const vv = window.visualViewport;
      const currentHeight = vv ? vv.height : window.innerHeight;
      if (!vv || currentHeight > baseHeight) {
        baseHeight = Math.max(baseHeight, window.innerHeight);
      }
      root.style.setProperty("--app-height", `${Math.round(currentHeight)}px`);

      const activeTag = document.activeElement?.tagName;
      const isInputFocused =
        activeTag === "INPUT" ||
        activeTag === "TEXTAREA" ||
        activeTag === "SELECT" ||
        (document.activeElement as HTMLElement | null)?.isContentEditable === true;

      const isCoarsePointer = window.matchMedia("(pointer: coarse)").matches;
      const heightDiff = window.innerHeight - currentHeight;
      const keyboardLikelyOpen =
        isCoarsePointer && isInputFocused && (heightDiff > 120 || (vv != null && vv.height < baseHeight * 0.78));

      if (keyboardLikelyOpen) {
        root.dataset.keyboardOpen = "true";
      } else {
        delete root.dataset.keyboardOpen;
      }
    };

    const handleOrientation = () => {
      baseHeight = window.innerHeight;
      setTimeout(updateViewport, 120);
    };

    const handleFocusChange = () => {
      setTimeout(updateViewport, 60);
    };

    updateViewport();
    window.visualViewport?.addEventListener("resize", updateViewport);
    window.visualViewport?.addEventListener("scroll", updateViewport);
    window.addEventListener("resize", updateViewport);
    window.addEventListener("orientationchange", handleOrientation);
    document.addEventListener("focusin", handleFocusChange);
    document.addEventListener("focusout", handleFocusChange);

    // 4. Connectivity indicator
    const syncOnline = () => setOffline(!navigator.onLine);
    syncOnline();
    window.addEventListener("online", syncOnline);
    window.addEventListener("offline", syncOnline);

    return () => {
      mq.removeEventListener?.("change", updateStandalone);
      document.removeEventListener("gesturestart", preventGesture);
      document.removeEventListener("gesturechange", preventGesture);
      document.removeEventListener("gestureend", preventGesture);
      document.removeEventListener("touchmove", preventMultiTouchZoom);
      window.visualViewport?.removeEventListener("resize", updateViewport);
      window.visualViewport?.removeEventListener("scroll", updateViewport);
      window.removeEventListener("resize", updateViewport);
      window.removeEventListener("orientationchange", handleOrientation);
      document.removeEventListener("focusin", handleFocusChange);
      document.removeEventListener("focusout", handleFocusChange);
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
      <div className="inline-flex items-center gap-2 rounded-full bg-stone-900/95 px-3.5 py-1.5 text-xs font-medium text-white shadow-lg backdrop-blur-md">
        <WifiOff className="h-3.5 w-3.5 text-amber-300" />
        <span>Sem conexão · modo offline ativo</span>
      </div>
    </div>
  );
}
