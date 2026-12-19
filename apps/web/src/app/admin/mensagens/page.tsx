import Link from "next/link";
import { AdminShell } from "@/components/admin-shell";
import { DirectChat } from "@/components/direct-chat";
import { prisma } from "@apnutri/db";
import { requireAdmin } from "@/lib/session";

export default async function AdminMensagensPage({
  searchParams,
}: {
  searchParams: Promise<{ patientId?: string }>;
}) {
  await requireAdmin();
  const { patientId } = await searchParams;

  const [threads, patients] = await Promise.all([
    prisma.directThread.findMany({
      include: {
        patient: { select: { id: true, name: true, email: true } },
        messages: { orderBy: { createdAt: "desc" }, take: 1 },
      },
      orderBy: { lastMessageAt: "desc" },
    }),
    prisma.user.findMany({
      where: { role: "PATIENT", deletedAt: null },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
      take: 40,
    }),
  ]);

  const activePatientId = patientId || threads[0]?.patientId || patients[0]?.id;

  return (
    <AdminShell>
      <h1 className="font-heading text-4xl">Inbox 1:1 com Pacientes</h1>
      <p className="mt-1 text-sm text-[var(--muted)]">
        Acompanhe mensagens diretas, fotos de refeições e áudios dos pacientes em um só lugar.
      </p>

      <div className="mt-6 grid gap-6 lg:grid-cols-[280px_1fr]">
        <div className="card p-4 space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">Conversas</p>
          {threads.map((t) => (
            <Link
              key={t.id}
              href={`/admin/mensagens?patientId=${t.patientId}`}
              className={`block rounded-xl p-3 text-sm transition ${
                activePatientId === t.patientId ? "bg-[var(--paper)] font-semibold" : "hover:bg-[var(--paper)]"
              }`}
            >
              <div className="flex items-center justify-between">
                <span>{t.patient.name}</span>
                {t.unreadByAdmin > 0 && (
                  <span className="rounded-full bg-[var(--accent)] px-2 py-0.5 text-[10px] text-white">{t.unreadByAdmin}</span>
                )}
              </div>
              <p className="truncate text-xs text-[var(--muted)]">
                {t.messages[0]?.text || (t.messages[0]?.type ? `[${t.messages[0].type}]` : "Sem mensagens")}
              </p>
            </Link>
          ))}
          {threads.length === 0 && patients.length > 0 && (
            <div className="space-y-1">
              <p className="text-xs text-[var(--muted)]">Iniciar conversa com:</p>
              {patients.map((p) => (
                <Link
                  key={p.id}
                  href={`/admin/mensagens?patientId=${p.id}`}
                  className="block rounded-lg px-2 py-1.5 text-sm hover:bg-[var(--paper)]"
                >
                  {p.name}
                </Link>
              ))}
            </div>
          )}
        </div>

        <div>
          {activePatientId ? (
            <DirectChat patientId={activePatientId} viewerRole="ADMIN" />
          ) : (
            <div className="card p-8 text-sm text-[var(--muted)]">Nenhum paciente cadastrado ainda.</div>
          )}
        </div>
      </div>
    </AdminShell>
  );
}
