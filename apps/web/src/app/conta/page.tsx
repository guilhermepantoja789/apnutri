import Link from "next/link";
import { PatientShell } from "@/components/patient-shell";
import { EnablePush } from "@/components/enable-push";
import { requirePatient } from "@/lib/session";
import { prisma, formatWhen } from "@apnutri/db";

export default async function ContaHome() {
  const session = await requirePatient();
  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);

  const [next, plan, todayLogs, todayWater, latestPost, thread] = await Promise.all([
    prisma.appointment.findFirst({
      where: {
        patientId: session.user.id,
        start: { gte: new Date() },
        status: { in: ["SCHEDULED", "CONFIRMED"] },
      },
      include: { type: true },
      orderBy: { start: "asc" },
    }),
    prisma.mealPlan.findFirst({
      where: { patientId: session.user.id, publishedAt: { not: null } },
      include: { meals: true },
      orderBy: { publishedAt: "desc" },
    }),
    prisma.foodLogEntry.findMany({
      where: { patientId: session.user.id, loggedAt: { gte: startOfDay } },
    }),
    prisma.hydrationLog.aggregate({
      where: { patientId: session.user.id, loggedAt: { gte: startOfDay } },
      _sum: { amountMl: true },
    }),
    prisma.feedPost.findFirst({ where: { published: true }, orderBy: [{ pinned: "desc" }, { createdAt: "desc" }] }),
    prisma.directThread.findUnique({ where: { patientId: session.user.id } }),
  ]);

  const kcalToday = Math.round(todayLogs.reduce((a, b) => a + b.energyKcal, 0));
  const waterToday = todayWater._sum.amountMl || 0;
  const waterGoal = plan?.waterMl || 2000;

  return (
    <PatientShell>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="font-heading text-4xl">Sua jornada</h1>
        {thread && thread.unreadByPatient > 0 && (
          <Link href="/conta/chat" className="rounded-full bg-[var(--accent)] px-3 py-1 text-xs font-semibold text-white">
            {thread.unreadByPatient} nova(s) mensagem(ns) da nutri
          </Link>
        )}
      </div>

      <div className="mt-6 grid gap-4 md:grid-cols-2">
        <div className="card p-6">
          <p className="text-sm text-[var(--muted)]">Hoje no Diário</p>
          <p className="font-heading mt-2 text-2xl">
            {kcalToday} {plan?.targetKcal ? `/ ${Math.round(plan.targetKcal)}` : ""} kcal
          </p>
          <p className="mt-1 text-sm text-[var(--muted)]">
            Água: {(waterToday / 1000).toFixed(2)} L / {(waterGoal / 1000).toFixed(1)} L
          </p>
          <div className="mt-4 flex gap-2">
            <Link href="/conta/diario" className="btn btn-primary text-sm">
              Registrar refeição / água
            </Link>
          </div>
        </div>

        <div className="card p-6">
          <p className="text-sm text-[var(--muted)]">Plano alimentar ativo</p>
          <p className="font-heading mt-2 text-2xl">{plan?.title || "Ainda não publicado"}</p>
          <p className="mt-1 text-sm text-[var(--muted)]">
            {plan ? `${plan.meals.length} refeições · substituições e lista de compras offline` : "Disponível após a consulta."}
          </p>
          <Link href="/conta/plano" className="btn btn-ghost mt-4 text-sm">
            Abrir meu plano
          </Link>
        </div>

        <div className="card p-6">
          <p className="text-sm text-[var(--muted)]">Próxima consulta</p>
          {next ? (
            <>
              <p className="font-heading mt-2 text-2xl">{formatWhen(next.start)}</p>
              <p className="text-[var(--muted)]">{next.type.name}</p>
            </>
          ) : (
            <p className="mt-2">Nenhuma consulta marcada.</p>
          )}
          <Link href="/conta/agenda" className="btn btn-ghost mt-4 text-sm">
            Agendar / Remarcar
          </Link>
        </div>

        <div className="card p-6">
          <p className="text-sm text-[var(--muted)]">Novidade no Feed da Clínica</p>
          {latestPost ? (
            <>
              <p className="font-heading mt-2 text-xl">{latestPost.title}</p>
              <p className="mt-1 line-clamp-2 text-sm text-[var(--muted)]">{latestPost.bodyMd}</p>
            </>
          ) : (
            <p className="mt-2 text-sm text-[var(--muted)]">Dicas e receitas aparecem aqui.</p>
          )}
          <div className="mt-4 flex gap-2">
            <Link href="/conta/feed" className="btn btn-ghost text-sm">
              Ver Feed
            </Link>
            <Link href="/conta/comunidade" className="btn btn-ghost text-sm">
              Comunidade
            </Link>
          </div>
        </div>
      </div>

      <div className="mt-6">
        <EnablePush />
      </div>
    </PatientShell>
  );
}
