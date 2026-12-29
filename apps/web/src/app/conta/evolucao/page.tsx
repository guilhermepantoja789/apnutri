import { Flame, Activity, HeartPulse, Target, Scale, CalendarCheck2 } from "lucide-react";
import { PatientShell } from "@/components/patient-shell";
import { SimpleLineChart } from "@/components/evolution-charts";
import { ProgressRing } from "@/components/visual-rings";
import { BiaCompositionPanel } from "@/components/bia-composition-panel";
import { requirePatient } from "@/lib/session";
import { computeGoalStreak, getLocalDateParts, prisma, shiftYmd } from "@apnutri/db";
import { deriveBiaCompositionSummary, type BiologicalSex } from "@apnutri/nutrition";

export default async function EvolucaoPage() {
  const session = await requirePatient();
  const now = new Date();
  const thirtyDaysAgo = new Date(now.getTime() - 29 * 86400_000);
  thirtyDaysAgo.setHours(0, 0, 0, 0);

  const [measurements, logs30d, goals, patientUser] = await Promise.all([
    prisma.measurement.findMany({
      where: { patientId: session.user.id },
      orderBy: { recordedAt: "asc" },
      take: 30,
    }),
    prisma.foodLogEntry.findMany({
      where: { patientId: session.user.id, loggedAt: { gte: thirtyDaysAgo } },
      select: { loggedAt: true, photoPath: true },
    }),
    prisma.goal.findMany({
      where: { patientId: session.user.id },
      include: {
        checkIns: {
          where: { completed: true },
          select: { date: true },
          orderBy: { date: "desc" },
          take: 180,
        },
      },
      orderBy: { createdAt: "desc" },
    }),
    prisma.user.findUnique({
      where: { id: session.user.id },
      select: { timezone: true, dateOfBirth: true, profile: { select: { biologicalSex: true } } },
    }),
  ]);

  const toPoints = (pick: (m: (typeof measurements)[number]) => number | null | undefined) =>
    measurements
      .filter((m) => pick(m) != null)
      .map((m) => ({
        label: m.recordedAt.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" }),
        value: pick(m)!,
      }));

  // Build 30-day visual consistency heatmap
  const dayCounts = new Map<string, { count: number; hasPhoto: boolean }>();
  for (const log of logs30d) {
    const key = log.loggedAt.toISOString().slice(0, 10);
    const prev = dayCounts.get(key) || { count: 0, hasPhoto: false };
    dayCounts.set(key, {
      count: prev.count + 1,
      hasPhoto: prev.hasPhoto || Boolean(log.photoPath),
    });
  }

  const heatmapDays = Array.from({ length: 30 }, (_, idx) => {
    const dt = new Date(thirtyDaysAgo.getTime() + idx * 86400_000);
    const iso = dt.toISOString().slice(0, 10);
    const info = dayCounts.get(iso);
    return {
      iso,
      label: dt.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" }),
      count: info?.count || 0,
      hasPhoto: Boolean(info?.hasPhoto),
    };
  });

  const uniqueActiveDays = dayCounts.size;
  const consistencyPct = Math.round((uniqueActiveDays / 30) * 100);
  const latest = measurements[measurements.length - 1];
  const ageYears = patientUser?.dateOfBirth
    ? Math.max(18, Math.floor((Date.now() - patientUser.dateOfBirth.getTime()) / (365.25 * 86400_000)))
    : 30;
  const biologicalSex: BiologicalSex = patientUser?.profile?.biologicalSex === "MALE" ? "MALE" : "FEMALE";
  const latestBiaSummary =
    latest?.weightKg && (latest.bodyFatPct != null || latest.resistanceOhm != null)
      ? deriveBiaCompositionSummary({
          weightKg: latest.weightKg,
          heightCm: latest.heightCm,
          ageYears,
          sex: biologicalSex,
          resistanceOhm: latest.resistanceOhm,
          bodyFatPct: latest.bodyFatPct,
          fatMassKg: latest.fatMassKg,
          leanMassKg: latest.leanMassKg,
          skeletalMuscleKg: latest.skeletalMuscleKg,
          totalBodyWaterL: latest.totalBodyWaterL,
          visceralFatLevel: latest.visceralFatLevel,
          boneMassKg: latest.boneMassKg,
          bmrDeviceKcal: latest.bmrDeviceKcal,
        })
      : null;
  const firstWeight = measurements.find((m) => m.weightKg != null)?.weightKg ?? null;
  const weightDelta =
    latest?.weightKg != null && firstWeight != null && measurements.length > 1
      ? Math.round((latest.weightKg - firstWeight) * 10) / 10
      : null;

  const todayYmd = getLocalDateParts(now, patientUser?.timezone).ymd;
  const last14Ymds = Array.from({ length: 14 }, (_, idx) => shiftYmd(todayYmd, -(13 - idx)));
  const goalSummaries = goals.map((g) => {
    const completedSet = new Set(g.checkIns.map((c) => c.date));
    const streak = computeGoalStreak([...completedSet], todayYmd);
    return {
      ...g,
      completedSet,
      streak,
    };
  });

  return (
    <PatientShell>
      <div className="space-y-4">
        <div className="hidden md:block">
          <h1 className="font-heading text-4xl">Minha Evolução</h1>
          <p className="mt-1 text-sm text-[var(--muted)]">
            Acompanhe sua composição corporal, medidas e constância nos últimos 30 dias.
          </p>
        </div>

        {/* Visual Consistency Hero + 30-day Heatmap */}
        <section className="card relative overflow-hidden p-4 sm:p-5 space-y-4">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-12 -top-12 h-32 w-32 rounded-full bg-[var(--brand)]/10 blur-2xl"
          />

          <div className="relative flex items-center justify-between gap-3 sm:gap-4">
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[var(--brand)]">
                <Flame className="h-3.5 w-3.5" />
                <span>Constância nos últimos 30 dias</span>
              </div>
              <p className="font-heading text-3xl text-[var(--ink)] tabular-nums">
                {uniqueActiveDays}{" "}
                <span className="font-body text-sm font-normal text-[var(--muted)]">/ 30 dias ativos</span>
              </p>
              <p className="text-xs text-[var(--muted)]">
                {uniqueActiveDays >= 20
                  ? "Ritmo excelente! Sua constância acelera os resultados."
                  : uniqueActiveDays > 0
                    ? "Cada dia registrado ajuda a nutricionista a ajustar seu plano com precisão."
                    : "Registre suas refeições no Diário para acender seu mapa de constância."}
              </p>
            </div>

            <ProgressRing
              valuePct={consistencyPct}
              size={74}
              strokeWidth={7}
              color="var(--brand)"
              ariaLabel={`Constância de ${consistencyPct}% nos últimos 30 dias`}
            >
              <span className="text-xs font-bold tabular-nums text-[var(--ink)]">{consistencyPct}%</span>
            </ProgressRing>
          </div>

          <div className="space-y-1.5">
            <div className="grid grid-cols-10 gap-1.5 sm:grid-cols-15">
              {heatmapDays.map((day) => {
                const level =
                  day.count === 0
                    ? "bg-[var(--paper)] border-[color-mix(in_oklab,var(--ink)_7%,transparent)]"
                    : day.count >= 3
                      ? "bg-[var(--brand)] border-[var(--brand)]"
                      : "bg-[color-mix(in_oklab,var(--brand)_48%,var(--surface))] border-[color-mix(in_oklab,var(--brand)_55%,transparent)]";
                const todayYmd = getLocalDateParts(now, patientUser?.timezone).ymd;
  const last14Ymds = Array.from({ length: 14 }, (_, idx) => shiftYmd(todayYmd, -(13 - idx)));
  const goalSummaries = goals.map((g) => {
    const completedSet = new Set(g.checkIns.map((c) => c.date));
    const streak = computeGoalStreak([...completedSet], todayYmd);
    return {
      ...g,
      completedSet,
      streak,
    };
  });

  return (
                  <div
                    key={day.iso}
                    title={`${day.label}: ${day.count} registro(s)${day.hasPhoto ? " (com foto)" : ""}`}
                    className={`relative h-5 rounded-md border transition ${level}`}
                  >
                    {day.hasPhoto && (
                      <span
                        aria-hidden="true"
                        className="absolute right-0.5 top-0.5 h-1.5 w-1.5 rounded-full bg-amber-300"
                      />
                    )}
                  </div>
                );
              })}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[10px] text-[var(--muted)]">
              <span className="inline-flex items-center gap-1">
                <CalendarCheck2 className="h-3 w-3" /> 30 dias atrás
              </span>
              <span className="inline-flex items-center gap-2">
                <span className="inline-flex items-center gap-1">
                  <span className="h-2.5 w-2.5 rounded-xs bg-[var(--paper)] border border-[color-mix(in_oklab,var(--ink)_12%,transparent)]" />
                  Sem registro
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2.5 w-2.5 rounded-xs bg-[var(--brand)]" />
                  Ativo
                </span>
              </span>
            </div>
          </div>
        </section>

        {/* Body KPIs */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <div className="card p-4">
            <div className="flex items-center gap-1.5 text-xs font-medium text-[var(--muted)]">
              <Scale className="h-3.5 w-3.5 text-[var(--brand)]" />
              <span>Último peso</span>
            </div>
            <div className="mt-1.5 flex items-baseline gap-2">
              <p className="font-heading text-2xl sm:text-3xl text-[var(--ink)] tabular-nums">
                {latest?.weightKg != null ? `${latest.weightKg}` : "—"}
                {latest?.weightKg != null && (
                  <span className="font-body text-xs font-normal text-[var(--muted)]"> kg</span>
                )}
              </p>
              {weightDelta !== null && (
                <span className="rounded-full bg-[var(--paper)] px-2 py-0.5 text-[10px] font-bold text-[var(--brand)] tabular-nums">
                  {weightDelta > 0 ? "+" : ""}
                  {weightDelta} kg
                </span>
              )}
            </div>
          </div>

          <div className="card p-4">
            <div className="flex items-center gap-1.5 text-xs font-medium text-[var(--muted)]">
              <Activity className="h-3.5 w-3.5 text-[var(--brand)]" />
              <span>Último IMC</span>
            </div>
            <p className="font-heading mt-1.5 text-2xl sm:text-3xl text-[var(--ink)] tabular-nums">
              {latest?.bmi ?? "—"}
            </p>
          </div>

          <div className="card col-span-2 p-4 sm:col-span-1">
            <div className="flex items-center gap-1.5 text-xs font-medium text-[var(--muted)]">
              <HeartPulse className="h-3.5 w-3.5 text-rose-500" />
              <span>Ângulo de fase · Visceral</span>
            </div>
            <p className="font-heading mt-1.5 text-2xl text-[var(--ink)] tabular-nums">
              {latest?.phaseAngleDeg ? `${latest.phaseAngleDeg}°` : "—"} · {latest?.visceralFatLevel ?? "—"}
            </p>
          </div>
        </div>

        {/* Body Composition Breakdown (BIA) */}
        {latestBiaSummary?.indicators && latestBiaSummary.indicators.length > 0 && (
          <BiaCompositionPanel
            composition={latestBiaSummary}
            title="Análise de bioimpedância (última avaliação)"
          />
        )}

        {/* Smooth Evolution Charts */}
        <div className="grid gap-3.5 md:grid-cols-2">
          <SimpleLineChart title="Peso corporal" unit="kg" points={toPoints((m) => m.weightKg)} />
          <SimpleLineChart title="% Gordura corporal" unit="%" points={toPoints((m) => m.bodyFatPct)} color="var(--accent)" />
          <SimpleLineChart
            title="Massa Muscular / MLG"
            unit="kg"
            points={toPoints((m) => m.skeletalMuscleKg ?? m.leanMassKg)}
          />
          <SimpleLineChart title="Circunferência da Cintura" unit="cm" points={toPoints((m) => m.waistCm)} color="var(--accent)" />
        </div>

        {goalSummaries.length > 0 && (
          <div className="card space-y-3 p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Target className="h-4 w-4 text-[var(--brand)]" />
                <h2 className="font-heading text-xl">Metas clínicas & Constância de Hábitos</h2>
              </div>
              <span className="text-xs text-[var(--muted)]">Últimos 14 dias</span>
            </div>
            <ul className="divide-y divide-[color-mix(in_oklab,var(--ink)_6%,transparent)] text-sm">
              {goalSummaries.map((g) => (
                <li key={g.id} className="space-y-2 py-3.5 first:pt-0 last:pb-0">
                  <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
                    <div className="min-w-0 flex-1">
                      <p className="break-words [overflow-wrap:anywhere] font-semibold leading-snug text-[var(--ink)]">
                        {g.icon ? `${g.icon} ` : ""}
                        {g.title}
                      </p>
                      <p className="text-xs text-[var(--muted)]">
                        {g.target ? `Alvo: ${g.target} · ` : ""}
                        Maior sequência: {g.streak.longestStreak} dia(s) · {g.streak.last14DaysRate}% em 14d
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold tabular-nums ${
                          g.streak.currentStreak > 0
                            ? "border border-amber-200 bg-amber-50 text-amber-800"
                            : "bg-[var(--paper)] text-[var(--muted)]"
                        }`}
                      >
                        <Flame className="h-3 w-3" />
                        {g.streak.currentStreak}d
                      </span>
                      <span className="rounded-full bg-[color-mix(in_oklab,var(--brand)_10%,var(--surface))] px-2.5 py-0.5 text-xs font-semibold text-[var(--brand)] tabular-nums">
                        {g.streak.last7DaysCount}/7d
                      </span>
                    </div>
                  </div>
                  <div className="grid grid-cols-14 gap-1" aria-label={`Histórico de 14 dias da meta ${g.title}`}>
                    {last14Ymds.map((ymd) => {
                      const done = g.completedSet.has(ymd);
                      return (
                        <span
                          key={ymd}
                          title={`${ymd}: ${done ? "Concluído" : "Sem check-in"}`}
                          className={`h-2.5 rounded-sm transition ${
                            done
                              ? "bg-[var(--brand)]"
                              : "bg-[var(--paper)] border border-[color-mix(in_oklab,var(--ink)_8%,transparent)]"
                          }`}
                        />
                      );
                    })}
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </PatientShell>
  );
}
