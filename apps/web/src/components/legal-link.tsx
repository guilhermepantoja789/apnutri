import Link from "next/link";
import type { ReactNode } from "react";
import { DEFAULT_PRIVACY_PATH, normalizePublicLegalUrl } from "@/lib/legal";

export function LegalLink({
  href,
  fallback = DEFAULT_PRIVACY_PATH,
  openInNewTab = false,
  className = "underline",
  children,
}: {
  href?: string | null;
  fallback?: string;
  openInNewTab?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const normalized = normalizePublicLegalUrl(href, fallback);
  if (normalized.isExternal || openInNewTab) {
    return (
      <a href={normalized.href} target="_blank" rel="noopener noreferrer" className={className}>
        {children}
      </a>
    );
  }
  return (
    <Link href={normalized.href} className={className}>
      {children}
    </Link>
  );
}
