"use client";

import { LogOut } from "lucide-react";
import { authClient } from "@/lib/auth-client";

export function LogoutButton({ className = "" }: { className?: string }) {
  return (
    <button
      type="button"
      className={`btn btn-outline btn-sm ${className}`}
      onClick={() => {
        void authClient.signOut({
          fetchOptions: {
            onSuccess: () => {
              window.location.href = "/";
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
