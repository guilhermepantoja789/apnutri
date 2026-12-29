import { PatientShell } from "@/components/patient-shell";
import { requirePatient } from "@/lib/session";
import { prisma } from "@apnutri/db";
import { normalizeComposition } from "@/lib/prescriptions";
import { PatientPrescriptionsPortal } from "./ui";

export const dynamic = "force-dynamic";

export default async function ContaPrescricoesPage() {
  const session = await requirePatient();

  const prescriptions = await prisma.prescription.findMany({
    where: { patientId: session.user.id },
    include: {
      items: {
        orderBy: { sortOrder: "asc" },
      },
    },
    orderBy: [{ isActive: "desc" }, { issuedAt: "desc" }, { createdAt: "desc" }],
    take: 40,
  });

  return (
    <PatientShell>
      <PatientPrescriptionsPortal
        prescriptions={prescriptions.map((rx) => ({
          id: rx.id,
          title: rx.title,
          validityDays: rx.validityDays,
          validUntilLabel: rx.validUntil ? rx.validUntil.toLocaleDateString("pt-BR") : null,
          durationLabel: rx.durationLabel,
          generalNotes: rx.generalNotes,
          professionalName: rx.professionalName,
          professionalCrn: rx.professionalCrn,
          isActive: rx.isActive,
          issuedAtLabel: rx.issuedAt.toLocaleDateString("pt-BR"),
          items: rx.items.map((item) => ({
            id: item.id,
            type: item.type,
            name: item.name,
            composition: normalizeComposition(item.compositionJson),
            dose: item.dose,
            posology: item.posology,
            timingLabel: item.timingLabel,
            route: item.route,
            quantityLabel: item.quantityLabel,
            duration: item.duration,
            suggestedBrand: item.suggestedBrand,
            recommendationItemId: item.recommendationItemId,
            notes: item.notes,
            sortOrder: item.sortOrder,
          })),
        }))}
      />
    </PatientShell>
  );
}
