"use client";

import { useEffect, useRef, useState } from "react";
import { X, ZoomIn } from "lucide-react";
import {
  buildOptimizedImageUrl,
  buildOptimizedSrcSet,
  type ImageFitMode,
  type ImageWidthPreset,
} from "@/lib/image-urls";
import { vibrateLight } from "@/lib/device";

export interface OptimizedImageProps {
  src?: string | null;
  alt: string;
  width?: ImageWidthPreset;
  fit?: ImageFitMode;
  priority?: boolean;
  className?: string;
  imgClassName?: string;
  fallback?: React.ReactNode;
  zoomable?: boolean;
  caption?: string;
}

export function OptimizedImage({
  src,
  alt,
  width = 800,
  fit = "cover",
  priority = false,
  className = "",
  imgClassName = "h-full w-full object-cover",
  fallback = null,
  zoomable = false,
  caption,
}: OptimizedImageProps) {
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [loadedSrc, setLoadedSrc] = useState<string | null>(null);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const [lightboxOpen, setLightboxOpen] = useState(false);

  const resolvedSrc = src ? buildOptimizedImageUrl(src, { width, fit }) : null;
  const resolvedSrcSet = src ? buildOptimizedSrcSet(src, width, fit) : undefined;
  const hasValidSrc = Boolean(resolvedSrc && resolvedSrc !== failedSrc);
  const isLoaded = Boolean(resolvedSrc && loadedSrc === resolvedSrc);

  useEffect(() => {
    if (!resolvedSrc) return;
    const el = imgRef.current;
    if (el && el.complete && el.naturalWidth > 0) {
      setLoadedSrc(resolvedSrc);
    }
  }, [resolvedSrc]);

  if (!hasValidSrc) {
    return <>{fallback}</>;
  }

  const content = (
    <div className={`relative overflow-hidden ${className}`}>
      {!isLoaded && <div className="skeleton-shimmer absolute inset-0" aria-hidden="true" />}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        ref={imgRef}
        src={resolvedSrc!}
        srcSet={resolvedSrcSet}
        alt={alt}
        loading={priority ? "eager" : "lazy"}
        decoding="async"
        fetchPriority={priority ? "high" : "auto"}
        onLoad={() => setLoadedSrc(resolvedSrc)}
        onError={() => setFailedSrc(resolvedSrc)}
        className={`${imgClassName} transition-opacity duration-300 ${isLoaded ? "opacity-100" : "opacity-0"}`}
      />
      {zoomable && isLoaded && (
        <span
          aria-hidden="true"
          className="glass-badge pointer-events-none absolute bottom-2.5 right-2.5 inline-flex h-7 w-7 items-center justify-center rounded-full opacity-85 transition group-hover:opacity-100"
        >
          <ZoomIn className="h-3.5 w-3.5" />
        </span>
      )}
    </div>
  );

  if (!zoomable) {
    return content;
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          vibrateLight(8);
          setLightboxOpen(true);
        }}
        className="group block w-full text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--brand)]"
        aria-label={`Ampliar imagem: ${alt}`}
      >
        {content}
      </button>
      {lightboxOpen && src && (
        <ImageLightbox
          src={src}
          alt={alt}
          caption={caption}
          onClose={() => setLightboxOpen(false)}
        />
      )}
    </>
  );
}

export function ImageLightbox({
  src,
  alt,
  caption,
  onClose,
}: {
  src: string;
  alt: string;
  caption?: string;
  onClose: () => void;
}) {
  const highResSrc = buildOptimizedImageUrl(src, { width: 1200, fit: "inside" });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-label={alt}
      onClick={onClose}
    >
      <button
        type="button"
        onClick={onClose}
        className="btn-icon fixed right-4 top-4 z-10 bg-white/15 text-white hover:bg-white/25"
        aria-label="Fechar visualização"
      >
        <X className="h-5 w-5" />
      </button>

      <div
        className="relative flex max-h-[88dvh] max-w-3xl flex-col items-center gap-3"
        onClick={(e) => e.stopPropagation()}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={highResSrc}
          alt={alt}
          decoding="async"
          className="max-h-[80dvh] w-auto max-w-full rounded-2xl object-contain shadow-2xl"
        />
        {(caption || alt) && (
          <p className="glass-badge max-w-full rounded-2xl px-4 py-2 text-center text-xs font-medium leading-snug break-words [overflow-wrap:anywhere]">
            {caption || alt}
          </p>
        )}
      </div>
    </div>
  );
}
