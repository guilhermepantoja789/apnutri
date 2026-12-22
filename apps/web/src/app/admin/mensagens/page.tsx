import Link from "next/link";
import { MessageSquare } from "lucide-react";
import { AdminShell } from "@/components/admin-shell";
import { DirectChat } from "@/components/direct-chat";
import { EmptyState, PageHeader, StatusBadge } from "@/components/admin/ui";
import { prisma } from "@apnutri/db";
import { requireStaff } from "@/lib/session";
import { getInitials } from "@/lib/admin-labels";

export const dynamic = "force-dynamic";

export default async function AdminMensagensPage({
  searchParams,
}: {
  searchParams: Promise<{ patientId?: string }>;
}) {
  const session = await requireStaff();
  const isAdmin = session.role === "ADMIN";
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
  const totalUnread = threads.reduce((acc, t) => acc + t.unreadByAdmin, 0);

  return (
    <AdminShell>
      <PageHeader
        title="Mensagens 1:1 com Pacientes"
        description="Converse diretamente com os pacientes, receba fotos de refeições e acompanhe dúvidas entre consultas."
        breadcrumbs={[{ label: "Painel", href: "/admin" }, { label: "Mensagens 1:1" }]}
        badge={totalUnread > 0 ? <StatusBadge tone="warning">{totalUnread} não lida(s)</StatusBadge> : undefined}
      />

      {!activePatientId ? (
        <EmptyState
          icon={<MessageSquare className="h-6 w-6" />}
          title="Nenhuma conversa disponível"
          description="Ainda não há pacientes cadastrados para iniciar conversas diretas. Cadastre um paciente para liberar o inbox 1:1."
          action={isAdmin ? { label: "Cadastrar paciente", href: "/admin/usuarios?new=patient" } : undefined}
        />
      ) : (
        <div className="grid gap-6 lg:grid-cols-[300px_1fr]">
          <div className="card min-w-0 space-y-2 p-4">
            <p className="px-1 text-xs font-bold uppercase tracking-wider text-[var(--muted)]">Conversas</p>
            {threads.map((t) => (
              <Link
                key={t.id}
                href={`/admin/mensagens?patientId=${t.patientId}`}
                className={`flex items-center gap-2.5 rounded-xl p-2.5 text-sm transition ${
                  activePatientId === t.patientId
                    ? "bg-[color-mix(in_oklab,var(--brand)_12%,transparent)] font-semibold"
                    : "hover:bg-[var(--paper)]"
                }`}
              >
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--brand)] text-[11px] font-bold text-white">
                  {getInitials(t.patient.name)}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate">{t.patient.name}</span>
                    {t.unreadByAdmin > 0 && (
                      <span className="rounded-full bg-[var(--accent)] px-1.5 py-0.5 text-[10px] font-bold text-white">
                        {t.unreadByAdmin}
                      </span>
                    )}
                  </div>
                  <p className="truncate text-xs font-normal text-[var(--muted)]">
                    {t.messages[0]?.text || (t.messages[0]?.type ? `[${t.messages[0].type}]` : "Sem mensagens")}
                  </p>
                </div>
              </Link>
            ))}

            {threads.length === 0 && patients.length > 0 && (
              <div className="space-y-1">
                <p className="px-1 text-xs text-[var(--muted)]">Iniciar primeira conversa com:</p>
                {patients.map((p) => (
                  <Link
                    key={p.id}
                    href={`/admin/mensagens?patientId=${p.id}`}
                    className={`block rounded-xl px-3 py-2 text-sm transition ${
                      activePatientId === p.id
                        ? "bg-[color-mix(in_oklab,var(--brand)_12%,transparent)] font-semibold"
                        : "hover:bg-[var(--paper)]"
                    }`}
                  >
                    {p.name}
                  </Link>
                ))}
              </div>
            )}
          </div>

          <div className="min-w-0">
            <DirectChat patientId={activePatientId} viewerRole="ADMIN" />
          </div>
        </div>
      )}
    </AdminShell>
  );
}
