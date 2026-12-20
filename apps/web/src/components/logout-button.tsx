"use client";

import { LogOut } from "lucide-react";
import { authClient } from "@/lib/auth-client";

async function clearOfflineClinicalCaches() {
  if (typeof window === "undefined") return;
  try {
    if ("caches" in window) {
      const names = await caches.keys();
      await Promise.all(names.map((name) => caches.delete(name)));
    }
  } catch {
    /* ignore cache API errors */
  }
}

export function LogoutButton({ className = "" }: { className?: string }) {
  return (
    <button
      type="button"
      className={`btn btn-outline btn-sm ${className}`}
      onClick={() => {
        void authClient.signOut({
          fetchOptions: {
            onSuccess: () => {
              void clearOfflineClinicalCaches().finally(() => {
                window.location.href = "/";
              });
            },
          },
        });
      }}
    >
      <LogOut className="h-4 w-4" />
      Sair da conta
    </button>
  );
}
