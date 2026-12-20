"use client";

import { usePathname } from "next/navigation";
import { buildWhatsappUrl } from "@/lib/utils";

/**
 * Floating WhatsApp button shown ONLY on public pages (landing, legal).
 * Hidden inside /conta/*, /admin/*, /entrar and /cadastro so it never overlaps
 * the mobile bottom navigation bar or chat composer.
 */
export function FloatingWhatsapp({
  phone,
  enabled,
  message,
  clinicName,
}: {
  phone: string;
  enabled: boolean;
  message?: string;
  clinicName?: string;
}) {
  const pathname = usePathname() || "/";
  const isAppRoute =
    pathname.startsWith("/conta") ||
    pathname.startsWith("/admin") ||
    pathname.startsWith("/entrar") ||
    pathname.startsWith("/cadastro");

  if (isAppRoute) return null;

  const href = enabled ? buildWhatsappUrl(phone, message, clinicName) : null;
  if (!href) return null;

  return (
    <a
      href={href}
      className="hide-on-keyboard fixed right-4 bottom-[calc(1rem+env(safe-area-inset-bottom,0px))] z-40 flex h-13 w-13 items-center justify-center rounded-full bg-[#25D366] text-white shadow-lg ring-4 ring-white/80 transition active:scale-95 hover:scale-105 sm:right-5 sm:h-14 sm:w-14"
      aria-label="Atendimento pelo WhatsApp"
      title="Falar pelo WhatsApp"
      target="_blank"
      rel="noreferrer"
    >
      <svg viewBox="0 0 24 24" className="h-6 w-6 sm:h-7 sm:w-7" fill="currentColor" aria-hidden="true">
        <path d="M20.5 3.5A11 11 0 0 0 3.2 17.6L2 22l4.5-1.2A11 11 0 1 0 20.5 3.5zm-8.5 17a9 9 0 0 1-4.6-1.3l-.3-.2-2.7.7.7-2.6-.2-.3A9 9 0 1 1 12 20.5zm5-6.7c-.3-.1-1.6-.8-1.9-.9s-.4-.1-.6.1-.7.9-.8 1-.3.2-.6.1a7.4 7.4 0 0 1-2.2-1.4 8.2 8.2 0 0 1-1.5-1.9c-.2-.3 0-.4.1-.6l.4-.5.1-.3a.5.5 0 0 0 0-.5c0-.1-.6-1.4-.8-1.9s-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 2.9 2.9 0 0 0-.9 2.2 5 5 0 0 0 1.1 2.6 11.5 11.5 0 0 0 4.4 3.9 15 15 0 0 0 1.5.5 3.6 3.6 0 0 0 1.6.1 2.7 2.7 0 0 0 1.8-1.3 2.2 2.2 0 0 0 .2-1.3c-.1-.1-.3-.2-.6-.3z" />
      </svg>
    </a>
  );
}
