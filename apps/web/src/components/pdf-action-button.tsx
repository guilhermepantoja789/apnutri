"use client";

import { useEffect, useState, type MouseEvent, type ReactNode } from "react";
import { Download, ExternalLink, FileDown, FileText, Loader2, Share2 } from "lucide-react";
import {
  canShareFiles,
  fetchFileFromUrl,
  isStandalonePwa,
  shareOrDownloadFile,
  triggerBlobDownload,
  vibrateLight,
} from "@/lib/device";
import { ResponsiveDialog } from "@/components/ui/responsive-dialog";

export interface PdfActionStatus {
  type: "shared" | "downloaded" | "error";
  message: string;
}

export interface PdfActionButtonProps {
  href: string;
  filename?: string;
  shareTitle?: string;
  className?: string;
  title?: string;
  label?: string;
  loadingLabel?: string;
  iconVariant?: "pdf" | "external";
  iconClassName?: string;
  onStatus?: (status: PdfActionStatus) => void;
  children?: ReactNode;
}

function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function inferFallbackFilename(href: string, filename?: string, shareTitle?: string): string {
  if (filename?.trim()) return filename.trim();
  const pathPart = href.split("?")[0]?.split("/").pop() || "";
  if (/\.[a-z0-9]{2,5}$/i.test(pathPart)) {
    return pathPart;
  }
  const slug = (shareTitle || "documento")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  return `${slug || "documento"}.pdf`;
}

export function PdfActionButton({
  href,
  filename,
  shareTitle,
  className = "btn btn-outline btn-sm",
  title,
  label = "PDF",
  loadingLabel = "Preparando…",
  iconVariant = "pdf",
  iconClassName = "h-3.5 w-3.5",
  onStatus,
  children,
}: PdfActionButtonProps) {
  const [standalone, setStandalone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [readyFile, setReadyFile] = useState<File | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    const sync = () => setStandalone(isStandalonePwa());
    sync();
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia("(display-mode: standalone)");
    mq.addEventListener?.("change", sync);
    return () => mq.removeEventListener?.("change", sync);
  }, []);

  async function handleClick(e: MouseEvent<HTMLAnchorElement>) {
    // Keep normal new-tab navigation outside PWA standalone mode (e.g., desktop browsers)
    if (!isStandalonePwa()) return;

    e.preventDefault();
    if (busy) return;

    vibrateLight(10);
    setBusy(true);
    setErrorMsg(null);

    try {
      const fallbackName = inferFallbackFilename(href, filename, shareTitle);
      const file = await fetchFileFromUrl(href, fallbackName, {
        defaultMimeType: "application/pdf",
      });

      const result = await shareOrDownloadFile(file, {
        title: shareTitle || label,
      });

      if (result === "shared") {
        onStatus?.({ type: "shared", message: "Arquivo compartilhado!" });
      } else if (result === "downloaded") {
        onStatus?.({ type: "downloaded", message: "Arquivo baixado no dispositivo." });
      } else if (result === "needs_gesture") {
        // iOS Safari may expire transient user activation while the server renders the PDF.
        // Open a lightweight in-app sheet so a single tap shares the already-fetched file synchronously.
        setReadyFile(file);
      }
    } catch (err) {
      const message =
        err instanceof Error && err.message
          ? err.message
          : "Não foi possível preparar o arquivo. Tente novamente.";
      if (onStatus) {
        onStatus({ type: "error", message });
      } else {
        setErrorMsg(message);
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleShareReadyFile() {
    if (!readyFile) return;
    vibrateLight(10);
    try {
      const result = await shareOrDownloadFile(readyFile, {
        title: shareTitle || label,
      });
      if (result === "shared") {
        setReadyFile(null);
        onStatus?.({ type: "shared", message: "Arquivo compartilhado!" });
      } else if (result === "cancelled") {
        setReadyFile(null);
      } else if (result === "downloaded") {
        setReadyFile(null);
        onStatus?.({ type: "downloaded", message: "Arquivo baixado no dispositivo." });
      }
    } catch {
      triggerBlobDownload(readyFile, readyFile.name);
      setReadyFile(null);
      onStatus?.({ type: "downloaded", message: "Arquivo baixado no dispositivo." });
    }
  }

  function handleDownloadReadyFile() {
    if (!readyFile) return;
    vibrateLight(10);
    triggerBlobDownload(readyFile, readyFile.name);
    setReadyFile(null);
    onStatus?.({ type: "downloaded", message: "Arquivo baixado no dispositivo." });
  }

  const resolvedTitle = standalone ? title || `Compartilhar ${label}` : title;
  const icon = busy ? (
    <Loader2 className={`${iconClassName} animate-spin`} aria-hidden="true" />
  ) : standalone ? (
    <Share2 className={iconClassName} aria-hidden="true" />
  ) : iconVariant === "external" ? (
    <ExternalLink className={iconClassName} aria-hidden="true" />
  ) : (
    <FileDown className={iconClassName} aria-hidden="true" />
  );

  const supportsNativeShare = readyFile ? canShareFiles([readyFile]) : false;

  return (
    <>
      <a
        href={href}
        target={standalone ? undefined : "_blank"}
        rel={standalone ? undefined : "noreferrer"}
        onClick={handleClick}
        aria-busy={busy || undefined}
        aria-disabled={busy || undefined}
        title={resolvedTitle}
        className={`${className}${busy ? " pointer-events-none opacity-70" : ""}`}
      >
        {icon}
        {busy ? <span>{loadingLabel}</span> : children ?? <span>{label}</span>}
      </a>

      <ResponsiveDialog
        open={Boolean(readyFile)}
        onClose={() => setReadyFile(null)}
        title="Arquivo pronto"
        description="Envie diretamente para o WhatsApp, Arquivos ou outro aplicativo sem sair do sistema."
        size="sm"
      >
        {readyFile && (
          <div className="space-y-4">
            <div className="flex items-center gap-3 rounded-2xl border border-[color-mix(in_oklab,var(--ink)_10%,transparent)] bg-[var(--paper)]/70 p-3.5">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--brand)]/10 text-[var(--brand)]">
                <FileText className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-[var(--ink)]">{readyFile.name}</p>
                <p className="text-xs text-[var(--muted)]">
                  {readyFile.type === "application/pdf" ? "Documento PDF" : "Arquivo"}
                  {readyFile.size > 0 ? ` · ${formatFileSize(readyFile.size)}` : ""}
                </p>
              </div>
            </div>

            <div className="flex flex-col gap-2">
              {supportsNativeShare && (
                <button type="button" onClick={handleShareReadyFile} className="btn btn-primary w-full">
                  <Share2 className="h-4 w-4" />
                  <span>Compartilhar</span>
                </button>
              )}
              <button
                type="button"
                onClick={handleDownloadReadyFile}
                className={`btn w-full ${supportsNativeShare ? "btn-outline" : "btn-primary"}`}
              >
                <Download className="h-4 w-4" />
                <span>Baixar arquivo</span>
              </button>
            </div>
          </div>
        )}
      </ResponsiveDialog>

      <ResponsiveDialog
        open={Boolean(errorMsg)}
        onClose={() => setErrorMsg(null)}
        title="Não foi possível abrir o arquivo"
        size="sm"
        footer={
          <button type="button" onClick={() => setErrorMsg(null)} className="btn btn-primary btn-sm">
            Entendi
          </button>
        }
      >
        <p className="text-sm leading-relaxed text-[var(--muted)]">{errorMsg}</p>
      </ResponsiveDialog>
    </>
  );
}
