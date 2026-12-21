"use client";

import { useEffect, useRef, useState } from "react";
import {
  Apple,
  Bean,
  Beef,
  Droplet,
  Egg,
  Salad,
  UtensilsCrossed,
  Wheat,
} from "lucide-react";
import {
  buildOptimizedImageUrl,
  buildOptimizedSrcSet,
  type ImageWidthPreset,
} from "@/lib/image-urls";
import { ImageLightbox } from "@/components/optimized-image";
import { vibrateLight } from "@/lib/device";

type VisualStyle = {
  bg: string;
  fg: string;
  Icon: typeof Apple;
};

const GROUP_STYLES: Record<string, VisualStyle> = {
  "cereais-tuberculos": {
    bg: "bg-gradient-to-br from-amber-50 to-orange-100/75",
    fg: "text-amber-700",
    Icon: Wheat,
  },
  leguminosas: {
    bg: "bg-gradient-to-br from-orange-50 to-amber-100/80",
    fg: "text-orange-700",
    Icon: Bean,
  },
  "proteinas-magras": {
    bg: "bg-gradient-to-br from-rose-50 to-red-100/70",
    fg: "text-rose-700",
    Icon: Beef,
  },
  "ovos-laticinios": {
    bg: "bg-gradient-to-br from-yellow-50 to-amber-100/70",
    fg: "text-amber-700",
    Icon: Egg,
  },
  frutas: {
    bg: "bg-gradient-to-br from-emerald-50 to-teal-100/75",
    fg: "text-emerald-700",
    Icon: Apple,
  },
  hortalicas: {
    bg: "bg-gradient-to-br from-green-50 to-emerald-100/80",
    fg: "text-green-700",
    Icon: Salad,
  },
  "gorduras-oleaginosas": {
    bg: "bg-gradient-to-br from-lime-50 to-emerald-100/65",
    fg: "text-lime-700",
    Icon: Droplet,
  },
  outros: {
    bg: "bg-gradient-to-br from-stone-100 to-stone-200/70",
    fg: "text-stone-600",
    Icon: UtensilsCrossed,
  },
};

function inferGroupSlug(category?: string | null, name?: string | null, groupSlug?: string | null): string {
  if (groupSlug && GROUP_STYLES[groupSlug]) return groupSlug;
  const text = `${category || ""} ${name || ""}`
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();

  if (/(leguminosa|feijao|lentilha|grao de bico|ervilha)/.test(text)) return "leguminosas";
  if (/(cereal|arroz|pao|aveia|batata|mandioca|inhame|tapioca|cuscuz|macarrao|tuberculo)/.test(text)) {
    return "cereais-tuberculos";
  }
  if (/(carne|frango|peixe|pescado|fruto do mar|tilapia|salmao|atum|bovino|suino)/.test(text)) {
    return "proteinas-magras";
  }
  if (/(ovo|leite|queijo|iogurte|whey|laticin)/.test(text)) return "ovos-laticinios";
  if (/(fruta|banana|maca|laranja|mamao|morango|abacate|uva|acai)/.test(text)) return "frutas";
  if (/(verdura|hortalica|legume|alface|brocolis|cenoura|tomate|espinafre)/.test(text)) return "hortalicas";
  if (/(gordura|oleo|azeite|castanha|amendoim|noz|semente|chia|linhaca)/.test(text)) return "gorduras-oleaginosas";
  return "outros";
}

export type FoodThumbSize = "xs" | "sm" | "md" | "lg" | "hero";

const SIZE_CLASSES: Record<
  FoodThumbSize,
  { box: string; icon: string; radius: string; targetWidth: ImageWidthPreset }
> = {
  xs: { box: "h-7 w-7", icon: "h-3.5 w-3.5", radius: "rounded-lg", targetWidth: 96 },
  sm: { box: "h-10 w-10", icon: "h-4 w-4", radius: "rounded-xl", targetWidth: 96 },
  md: { box: "h-12 w-12", icon: "h-5 w-5", radius: "rounded-2xl", targetWidth: 200 },
  lg: { box: "h-20 w-20", icon: "h-8 w-8", radius: "rounded-2xl", targetWidth: 400 },
  hero: { box: "aspect-[4/3] w-full", icon: "h-10 w-10", radius: "rounded-2xl", targetWidth: 800 },
};

export interface FoodThumbnailProps {
  src?: string | null;
  alt: string;
  category?: string | null;
  groupSlug?: string | null;
  size?: FoodThumbSize;
  priority?: boolean;
  zoomable?: boolean;
  caption?: string;
  className?: string;
}

export function FoodThumbnail({
  src,
  alt,
  category,
  groupSlug,
  size = "sm",
  priority = false,
  zoomable = false,
  caption,
  className = "",
}: FoodThumbnailProps) {
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [loadedSrc, setLoadedSrc] = useState<string | null>(null);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const [lightboxOpen, setLightboxOpen] = useState(false);

  const slug = inferGroupSlug(category, alt, groupSlug);
  const style = GROUP_STYLES[slug] || GROUP_STYLES.outros;
  const sz = SIZE_CLASSES[size];
  const Icon = style.Icon;

  const optimizedSrc = src ? buildOptimizedImageUrl(src, { width: sz.targetWidth, fit: "cover" }) : null;
  const srcSet = src ? buildOptimizedSrcSet(src, sz.targetWidth, "cover") : undefined;
  const hasValidImg = Boolean(optimizedSrc && optimizedSrc !== failedSrc);
  const isLoaded = Boolean(optimizedSrc && loadedSrc === optimizedSrc);

  useEffect(() => {
    if (!optimizedSrc) return;
    const el = imgRef.current;
    if (el && el.complete && el.naturalWidth > 0) {
      setLoadedSrc(optimizedSrc);
    }
  }, [optimizedSrc]);

  const box = (
    <div
      className={`relative shrink-0 overflow-hidden border border-[color-mix(in_oklab,var(--ink)_9%,transparent)] shadow-2xs ${sz.box} ${sz.radius} ${
        hasValidImg ? "bg-white" : style.bg
      } ${className}`}
    >
      {hasValidImg ? (
        <>
          {!isLoaded && <div className="skeleton-shimmer absolute inset-0" aria-hidden="true" />}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            ref={imgRef}
            src={optimizedSrc!}
            srcSet={srcSet}
            alt={alt}
            loading={priority ? "eager" : "lazy"}
            decoding="async"
            fetchPriority={priority ? "high" : "auto"}
            onLoad={() => setLoadedSrc(optimizedSrc)}
            onError={() => setFailedSrc(optimizedSrc)}
            className={`h-full w-full object-cover transition-opacity duration-300 ${
              isLoaded ? "opacity-100" : "opacity-0"
            }`}
          />
        </>
      ) : (
        <div className={`flex h-full w-full items-center justify-center ${style.fg}`}>
          <Icon className={sz.icon} strokeWidth={1.8} />
        </div>
      )}
    </div>
  );

  if (zoomable && hasValidImg && src) {
    return (
      <>
        <button
          type="button"
          onClick={() => {
            vibrateLight(8);
            setLightboxOpen(true);
          }}
          className="shrink-0 rounded-2xl transition active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--brand)]"
          aria-label={`Ampliar foto de ${alt}`}
        >
          {box}
        </button>
        {lightboxOpen && (
          <ImageLightbox
            src={src}
            alt={alt}
            caption={caption || alt}
            onClose={() => setLightboxOpen(false)}
          />
        )}
      </>
    );
  }

  return box;
}
