import Link from "next/link";
import { Clock3 } from "lucide-react";
import { PatientShell } from "@/components/patient-shell";
import { StatusBadge } from "@/components/admin/ui";
import { WAITLIST_STATUS_META, getStatusMeta } from "@/lib/admin-labels";
import { requirePatient } from "@/lib/session";
import { prisma, formatWhen } from "@apnutri/db";

export default async function EsperaPage() {
  const session = await requirePatient();
  const list = await prisma.waitlistEntry.findMany({
    where: { patientId: session.user.id },
    include: { type: true },
    orderBy: { createdAt: "desc" },
  });

  return (
    <PatientShell>
      <div className="space-y-4">
        <div className="hidden md:block">
          <h1 className="font-heading text-4xl">Lista de Espera</h1>
          <p className="mt-1 text-sm text-[var(--muted)]">
            Acompanhe solicitações de encaixe e ofertas de horários liberados.
          </p>
        </div>

        {list.length === 0 ? (
          <div className="card flex flex-col items-center justify-center px-6 py-12 text-center">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[color-mix(in_oklab,var(--brand)_12%,transparent)] text-[var(--brand)]">
              <Clock3 className="h-6 w-6" />
            </div>
            <h2 className="font-heading text-2xl">Você não está em nenhuma lista</h2>
            <p className="mt-1.5 max-w-sm text-sm text-[var(--muted)]">
              Quando não houver horário imediato na agenda, você pode entrar na lista de espera para ser avisado primeiro.
            </p>
            <Link href="/conta/agenda" className="btn btn-primary btn-sm mt-5">
              Ver horários disponíveis
            </Link>
          </div>
        ) : (
          <div className="space-y-3">
            {list.map((w) => {
              const meta = getStatusMeta(WAITLIST_STATUS_META, w.status);
              return (
                <div key={w.id} className="card flex flex-wrap items-center justify-between gap-3 p-4">
                  <div className="min-w-0 flex-1">
                    <p className="break-words font-semibold text-sm text-[var(--ink)]">{w.type.name}</p>
                    {w.offerExpiresAt && (
                      <p className="mt-0.5 text-xs text-[var(--muted)]">Oferta válida até {formatWhen(w.offerExpiresAt)}</p>
                    )}
                  </div>
                  <StatusBadge tone={meta.tone} dot>
                    {meta.label}
                  </StatusBadge>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </PatientShell>
  );
}
