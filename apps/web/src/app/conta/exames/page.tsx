import { PatientShell } from "@/components/patient-shell";
import { requirePatient } from "@/lib/session";
import { prisma } from "@apnutri/db";
import { normalizeOrderItems } from "@/lib/lab-exams";
import { PatientLabExamsPortal } from "./ui";

export default async function ContaExamesPage() {
  const session = await requirePatient();

  const [user, records, orders] = await Promise.all([
    prisma.user.findUnique({
      where: { id: session.user.id },
      select: {
        id: true,
        profile: { select: { biologicalSex: true } },
      },
    }),
    prisma.labExamRecord.findMany({
      where: {
        patientId: session.user.id,
        OR: [{ releasedToPatient: true }, { uploadedByPatient: true }],
      },
      include: {
        results: {
          include: { biomarker: true },
          orderBy: { biomarker: { sortOrder: "asc" } },
        },
      },
      orderBy: [{ collectedAt: "desc" }, { createdAt: "desc" }],
      take: 60,
    }),
    prisma.labExamOrder.findMany({
      where: { patientId: session.user.id },
      orderBy: [{ issuedAt: "desc" }, { createdAt: "desc" }],
      take: 40,
    }),
  ]);

  return (
    <PatientShell>
      <PatientLabExamsPortal
        patientSex={user?.profile?.biologicalSex || null}
        initialRecords={records.map((rec) => ({
          id: rec.id,
          collectedAt: rec.collectedAt.toISOString(),
          collectedAtLabel: rec.collectedAt.toLocaleDateString("pt-BR"),
          labName: rec.labName,
          attachmentPath: rec.attachmentPath,
          notes: rec.releasedToPatient || rec.uploadedByPatient ? rec.notes : null,
          releasedToPatient: rec.releasedToPatient,
          uploadedByPatient: rec.uploadedByPatient,
          reviewedAt: rec.reviewedAt ? rec.reviewedAt.toISOString() : null,
          results: rec.releasedToPatient
            ? rec.results.map((r) => ({
                id: r.id,
                biomarkerId: r.biomarkerId,
                value: r.value,
                unit: r.unit,
                status: r.status,
                note: r.note,
                biomarker: {
                  id: r.biomarker.id,
                  slug: r.biomarker.slug,
                  name: r.biomarker.name,
                  acronym: r.biomarker.acronym,
                  unit: r.biomarker.unit,
                  category: r.biomarker.category,
                  refMinMale: r.biomarker.refMinMale,
                  refMaxMale: r.biomarker.refMaxMale,
                  refMinFemale: r.biomarker.refMinFemale,
                  refMaxFemale: r.biomarker.refMaxFemale,
                  optMinMale: r.biomarker.optMinMale,
                  optMaxMale: r.biomarker.optMaxMale,
                  optMinFemale: r.biomarker.optMinFemale,
                  optMaxFemale: r.biomarker.optMaxFemale,
                  sortOrder: r.biomarker.sortOrder,
                },
              }))
            : [],
        }))}
        initialOrders={orders.map((o) => ({
          id: o.id,
          title: o.title,
          presetKey: o.presetKey,
          clinicalIndication: o.clinicalIndication,
          items: normalizeOrderItems(o.itemsJson),
          professionalName: o.professionalName,
          professionalCrn: o.professionalCrn,
          issuedAt: o.issuedAt.toISOString(),
          issuedAtLabel: o.issuedAt.toLocaleDateString("pt-BR"),
          sentWhatsappAtLabel: o.sentWhatsappAt ? o.sentWhatsappAt.toLocaleDateString("pt-BR") : null,
        }))}
      />
    </PatientShell>
  );
}
