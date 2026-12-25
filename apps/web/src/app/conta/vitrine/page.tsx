import { PatientShell } from "@/components/patient-shell";
import { requirePatient } from "@/lib/session";
import { prisma } from "@apnutri/db";
import {
  RECOMMENDATION_CATEGORY_MAP,
  type RecommendationCategoryKey,
} from "@/lib/vitrine";
import { PatientVitrineHub, type SerializedVitrineItem } from "./ui";

export const dynamic = "force-dynamic";

export default async function VitrinePage({
  searchParams,
}: {
  searchParams?: Promise<{ categoria?: string; item?: string }>;
}) {
  const session = await requirePatient();
  const params = searchParams ? await searchParams : {};

  const rawItems = await prisma.recommendationItem.findMany({
    where: { published: true, archived: false },
    select: {
      id: true,
      title: true,
      brand: true,
      category: true,
      subtitle: true,
      description: true,
      dosageNote: true,
      timingLabel: true,
      cautionNote: true,
      coverPath: true,
      externalUrl: true,
      externalLabel: true,
      couponCode: true,
      priceHint: true,
      tags: true,
      featured: true,
      sortOrder: true,
      createdAt: true,
      author: { select: { name: true } },
      bookmarks: {
        where: { userId: session.user.id },
        select: { id: true },
      },
    },
    orderBy: [{ featured: "desc" }, { sortOrder: "asc" }, { createdAt: "desc" }],
    take: 120,
  });

  const serialized: SerializedVitrineItem[] = rawItems.map((item) => ({
    id: item.id,
    title: item.title,
    brand: item.brand ?? null,
    category: item.category as RecommendationCategoryKey,
    subtitle: item.subtitle ?? null,
    description: item.description,
    dosageNote: item.dosageNote ?? null,
    timingLabel: item.timingLabel ?? null,
    cautionNote: item.cautionNote ?? null,
    coverPath: item.coverPath ?? null,
    externalUrl: item.externalUrl ?? null,
    externalLabel: item.externalLabel ?? null,
    couponCode: item.couponCode ?? null,
    priceHint: item.priceHint ?? null,
    tags: item.tags ?? [],
    featured: item.featured,
    sortOrder: item.sortOrder,
    createdAt: item.createdAt.toISOString(),
    createdAtLabel: item.createdAt.toLocaleDateString("pt-BR"),
    authorName: item.author?.name ?? null,
    saved: item.bookmarks.length > 0,
  }));

  const initialCategory =
    params.categoria && params.categoria in RECOMMENDATION_CATEGORY_MAP
      ? (params.categoria as RecommendationCategoryKey)
      : params.categoria === "SAVED"
        ? "SAVED"
        : "ALL";
  const initialItemId = params.item || undefined;

  return (
    <PatientShell>
      <div className="space-y-5">
        <div className="hidden md:block">
          <h1 className="font-heading text-4xl text-[var(--ink)]">Vitrine & Indicações</h1>
          <p className="mt-1 text-sm text-[var(--muted)]">
            Seleção visual de suplementos, medicamentos, fitoterápicos e produtos recomendados pela sua nutricionista.
          </p>
        </div>

        <PatientVitrineHub
          initialItems={serialized}
          initialCategory={initialCategory}
          initialItemId={initialItemId}
        />
      </div>
    </PatientShell>
  );
}
