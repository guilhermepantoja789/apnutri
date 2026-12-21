import Link from "next/link";
import {
  Flame,
  UtensilsCrossed,
  CalendarDays,
  CalendarPlus,
  TrendingUp,
  Newspaper,
  QrCode,
  MessageCircle,
  ArrowRight,
  ChevronRight,
  Sparkles,
  ShieldCheck,
} from "lucide-react";
import { PatientShell } from "@/components/patient-shell";
import { EnablePush } from "@/components/enable-push";
import { QuickHydrationCard } from "@/components/quick-hydration-card";
import { requirePatient } from "@/lib/session";
import { activeMealPlanWhere } from "@/lib/meal-plans";
import { prisma, formatWhen } from "@apnutri/db";

export default async function ContaHome() {
  const session = await requirePatient();
  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);

  const [currentUser, nextConfirmed, nextRequested, plan, todayLogs, todayWater, latestPost, thread, pendingPixCount] = await Promise.all([
    prisma.user.findUnique({
      where: { id: session.user.id },
      select: { lgpdConsentAt: true },
    }),
    prisma.appointment.findFirst({
      where: {
        patientId: session.user.id,
        start: { gte: new Date() },
        status: { in: ["SCHEDULED", "CONFIRMED"] },
      },
      include: { type: true },
      orderBy: { start: "asc" },
    }),
    prisma.appointment.findFirst({
      where: {
        patientId: session.user.id,
        start: { gte: new Date() },
        status: "REQUESTED",
      },
      include: { type: true },
      orderBy: { start: "asc" },
    }),
    prisma.mealPlan.findFirst({
      where: activeMealPlanWhere(session.user.id),
      include: { meals: true },
      orderBy: [{ publishedAt: "desc" }, { updatedAt: "desc" }],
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
    prisma.appointment.count({
      where: {
        patientId: session.user.id,
        paymentStatus: { in: ["PENDING", "REJECTED"] },
        pixPayload: { not: null },
        status: { not: "CANCELLED" },
      },
    }),
  ]);
  const next = nextConfirmed || nextRequested;

  const kcalToday = Math.round(todayLogs.reduce((a, b) => a + b.energyKcal, 0));
  const proteinToday = Math.round(todayLogs.reduce((a, b) => a + b.proteinG, 0));
  const carbsToday = Math.round(todayLogs.reduce((a, b) => a + b.carbsG, 0));
  const fatToday = Math.round(todayLogs.reduce((a, b) => a + b.fatG, 0));
  const kcalGoal = Math.round(plan?.targetKcal || 1900);
  const kcalPct = Math.min(100, Math.round((kcalToday / Math.max(1, kcalGoal)) * 100));

  const waterToday = todayWater._sum.amountMl || 0;
  const waterGoal = plan?.waterMl || 2000;
  const firstName = session.user.name?.split(" ")[0] || "você";

  const todayLabel = new Date().toLocaleDateString("pt-BR", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });

  return (
    <PatientShell>
      <div className="space-y-4 sm:space-y-5">
        {/* Desktop heading (mobile uses top app bar) */}
        <div className="hidden md:flex md:items-end md:justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[var(--muted)] capitalize">{todayLabel}</p>
            <h1 className="font-heading text-4xl text-[var(--ink)]">Olá, {firstName}</h1>
          </div>
          <Link href="/conta/diario" className="btn btn-primary btn-sm">
            Registrar refeição
          </Link>
        </div>

        {/* Mobile subtle date subtitle */}
        <p className="text-xs font-semibold uppercase tracking-wider text-[var(--muted)] capitalize md:hidden">
          {todayLabel}
        </p>

        {/* Actionable alert pills */}
        {((!currentUser?.lgpdConsentAt) || (thread && thread.unreadByPatient > 0) || pendingPixCount > 0) && (
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
            {!currentUser?.lgpdConsentAt && (
              <Link
                href="/conta/dados"
                className="card-interactive flex flex-1 items-center justify-between gap-3 rounded-2xl border border-[color-mix(in_oklab,var(--brand)_28%,transparent)] bg-[color-mix(in_oklab,var(--brand)_8%,var(--surface))] px-4 py-3 text-sm"
              >
                <span className="flex items-center gap-2.5 font-semibold text-[var(--ink)]">
                  <ShieldCheck className="h-4 w-4 text-[var(--brand)]" />
                  Confirme seu consentimento LGPD
                </span>
                <ChevronRight className="h-4 w-4 text-[var(--muted)]" />
              </Link>
            )}
            {thread && thread.unreadByPatient > 0 && (
              <Link
                href="/conta/chat"
                className="card-interactive flex flex-1 items-center justify-between gap-3 rounded-2xl border border-[color-mix(in_oklab,var(--accent)_30%,transparent)] bg-[color-mix(in_oklab,var(--accent)_10%,var(--surface))] px-4 py-3 text-sm"
              >
                <span className="flex items-center gap-2.5 font-semibold text-[var(--ink)]">
                  <MessageCircle className="h-4 w-4 text-[var(--accent)]" />
                  {thread.unreadByPatient} nova(s) mensagem(ns) da nutri
                </span>
                <ChevronRight className="h-4 w-4 text-[var(--muted)]" />
              </Link>
            )}
            {pendingPixCount > 0 && (
              <Link
                href="/conta/pagamentos"
                className="card-interactive flex flex-1 items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50/90 px-4 py-3 text-sm"
              >
                <span className="flex items-center gap-2.5 font-semibold text-amber-950">
                  <QrCode className="h-4 w-4 text-amber-700" />
                  Pix pendente de envio ({pendingPixCount})
                </span>
                <ChevronRight className="h-4 w-4 text-amber-700" />
              </Link>
            )}
          </div>
        )}

        {/* Daily Energy + Hydration Bento */}
        <div className="grid gap-3.5 md:grid-cols-2">
          <div className="card p-4 sm:p-5 flex flex-col justify-between gap-3">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[color-mix(in_oklab,var(--brand)_12%,transparent)] text-[var(--brand)]">
                  <Flame className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-xs font-medium text-[var(--muted)]">Energia hoje</p>
                  <p className="font-heading text-xl leading-tight text-[var(--ink)]">
                    {kcalToday}{" "}
                    <span className="font-body text-xs font-normal text-[var(--muted)]">/ {kcalGoal} kcal</span>
                  </p>
                </div>
              </div>
              <span className="rounded-full bg-[color-mix(in_oklab,var(--brand)_12%,transparent)] px-2.5 py-0.5 text-xs font-bold text-[var(--brand)]">
                {kcalPct}%
              </span>
            </div>

            <div className="space-y-2">
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-[var(--paper)]">
                <div
                  className="h-full rounded-full bg-[var(--brand)] transition-all duration-300"
                  style={{ width: `${kcalPct}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-[11px] text-[var(--muted)]">
                <span>Prot {proteinToday}g</span>
                <span>Carb {carbsToday}g</span>
                <span>Gord {fatToday}g</span>
              </div>
            </div>

            <Link href="/conta/diario" className="btn btn-primary btn-sm w-full">
              Registrar refeição
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <QuickHydrationCard initialWaterMl={waterToday} goalMl={waterGoal} />
        </div>

        {/* Fast 4-tile Shortcuts */}
        <div className="grid grid-cols-4 gap-2 sm:gap-3">
          {[
            { href: "/conta/evolucao", label: "Evolução", icon: TrendingUp },
            { href: "/conta/agenda", label: "Agendar", icon: CalendarPlus },
            { href: "/conta/feed", label: "Feed", icon: Newspaper },
            { href: "/conta/pagamentos", label: "Pix", icon: QrCode },
          ].map((tile) => {
            const Icon = tile.icon;
            return (
              <Link
                key={tile.href}
                href={tile.href}
                className="card card-interactive flex flex-col items-center justify-center gap-1.5 px-2 py-3.5 text-center"
              >
                <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[color-mix(in_oklab,var(--brand)_10%,transparent)] text-[var(--brand)]">
                  <Icon className="h-5 w-5" />
                </div>
                <span className="text-xs font-semibold text-[var(--ink)]">{tile.label}</span>
              </Link>
            );
          })}
        </div>

        {/* Meal Plan + Next Appointment */}
        <div className="grid gap-3.5 md:grid-cols-2">
          <Link href="/conta/plano" className="card card-interactive group flex flex-col justify-between gap-3 p-4 sm:p-5">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[color-mix(in_oklab,var(--brand)_12%,transparent)] text-[var(--brand)]">
                  <UtensilsCrossed className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-medium text-[var(--muted)]">Plano alimentar ativo</p>
                  <p className="font-heading truncate text-lg leading-snug text-[var(--ink)]">
                    {plan?.title || "Ainda não publicado"}
                  </p>
                </div>
              </div>
              <ChevronRight className="h-5 w-5 shrink-0 text-[var(--muted)] transition group-hover:translate-x-0.5" />
            </div>
            <p className="text-xs leading-relaxed text-[var(--muted)]">
              {plan
                ? `${plan.meals.length} refeições · trocas inteligentes, receitas e lista de compras offline`
                : "Seu plano aparecerá aqui assim que a nutricionista publicar após a consulta."}
            </p>
          </Link>

          <div className="card flex flex-col justify-between gap-3 p-4 sm:p-5">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[color-mix(in_oklab,var(--accent)_14%,transparent)] text-[var(--accent)]">
                  <CalendarDays className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-medium text-[var(--muted)]">
                    {next?.status === "REQUESTED" ? "Solicitação aguardando confirmação" : "Próxima consulta"}
                  </p>
                  {next ? (
                    <>
                      <p className="font-heading text-lg leading-snug text-[var(--ink)]">{formatWhen(next.start)}</p>
                      <p className="truncate text-xs text-[var(--muted)]">{next.type.name}</p>
                    </>
                  ) : (
                    <p className="text-sm font-semibold text-[var(--ink)]">Nenhuma consulta marcada</p>
                  )}
                </div>
              </div>
            </div>
            <div className="flex gap-2">
              <Link href="/conta/agenda" className="btn btn-ghost btn-sm flex-1">
                {next ? "Remarcar / Nova" : "Agendar agora"}
              </Link>
              <Link href="/conta/consultas" className="btn btn-outline btn-sm">
                Histórico
              </Link>
            </div>
          </div>
        </div>

        {/* Clinic Feed Highlight */}
        {latestPost && (
          <div className="card p-4 sm:p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--accent)]">
                <Sparkles className="h-3.5 w-3.5" />
                <span>Novidade da Clínica</span>
              </div>
              <Link href="/conta/feed" className="text-xs font-semibold text-[var(--brand)] hover:underline">
                Ver tudo
              </Link>
            </div>
            <div>
              <h2 className="font-heading text-xl text-[var(--ink)]">{latestPost.title}</h2>
              <p className="mt-1 line-clamp-2 text-sm text-[var(--muted)]">{latestPost.bodyMd}</p>
            </div>
            <div className="flex gap-2">
              <Link href="/conta/feed" className="btn btn-ghost btn-sm">
                Ler no Feed
              </Link>
              <Link href="/conta/comunidade" className="btn btn-outline btn-sm">
                Comunidade
              </Link>
            </div>
          </div>
        )}

        <EnablePush />
      </div>
    </PatientShell>
  );
}
