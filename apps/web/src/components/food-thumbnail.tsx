"use client";

import { useState } from "react";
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

type VisualStyle = {
  bg: string;
  fg: string;
  Icon: typeof Apple;
};

const GROUP_STYLES: Record<string, VisualStyle> = {
  "cereais-tuberculos": { bg: "bg-amber-50", fg: "text-amber-700", Icon: Wheat },
  leguminosas: { bg: "bg-orange-50", fg: "text-orange-700", Icon: Bean },
  "proteinas-magras": { bg: "bg-rose-50", fg: "text-rose-700", Icon: Beef },
  "ovos-laticinios": { bg: "bg-yellow-50", fg: "text-yellow-700", Icon: Egg },
  frutas: { bg: "bg-emerald-50", fg: "text-emerald-700", Icon: Apple },
  hortalicas: { bg: "bg-green-50", fg: "text-green-700", Icon: Salad },
  "gorduras-oleaginosas": { bg: "bg-lime-50", fg: "text-lime-700", Icon: Droplet },
  outros: { bg: "bg-stone-100", fg: "text-stone-600", Icon: UtensilsCrossed },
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

const SIZE_CLASSES: Record<FoodThumbSize, { box: string; icon: string; radius: string }> = {
  xs: { box: "h-7 w-7", icon: "h-3.5 w-3.5", radius: "rounded-lg" },
  sm: { box: "h-9 w-9", icon: "h-4 w-4", radius: "rounded-xl" },
  md: { box: "h-12 w-12", icon: "h-5 w-5", radius: "rounded-xl" },
  lg: { box: "h-20 w-20", icon: "h-8 w-8", radius: "rounded-2xl" },
  hero: { box: "aspect-[4/3] w-full", icon: "h-10 w-10", radius: "rounded-2xl" },
};

export interface FoodThumbnailProps {
  src?: string | null;
  alt: string;
  category?: string | null;
  groupSlug?: string | null;
  size?: FoodThumbSize;
  className?: string;
}

export function FoodThumbnail({
  src,
  alt,
  category,
  groupSlug,
  size = "sm",
  className = "",
}: FoodThumbnailProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const slug = inferGroupSlug(category, alt, groupSlug);
  const style = GROUP_STYLES[slug] || GROUP_STYLES.outros;
  const sz = SIZE_CLASSES[size];
  const Icon = style.Icon;

  const hasValidImg = Boolean(src && src !== failedSrc);

  return (
    <div
      className={`relative shrink-0 overflow-hidden border border-[color-mix(in_oklab,var(--ink)_8%,transparent)] ${sz.box} ${sz.radius} ${
        hasValidImg ? "bg-white" : style.bg
      } ${className}`}
    >
      {hasValidImg ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src!}
          alt={alt}
          loading="lazy"
          onError={() => setFailedSrc(src!)}
          className="h-full w-full object-cover"
        />
      ) : (
        <div className={`flex h-full w-full items-center justify-center ${style.fg}`}>
          <Icon className={sz.icon} strokeWidth={1.75} />
        </div>
      )}
    </div>
  );
}
