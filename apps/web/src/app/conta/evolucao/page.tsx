import { Flame, Activity, HeartPulse, Target } from "lucide-react";
import { PatientShell } from "@/components/patient-shell";
import { SimpleLineChart } from "@/components/evolution-charts";
import { requirePatient } from "@/lib/session";
import { prisma } from "@apnutri/db";

export default async function EvolucaoPage() {
  const session = await requirePatient();
  const thirtyDaysAgo = new Date(Date.now() - 30 * 86400_000);

  const [measurements, logs30d, goals] = await Promise.all([
    prisma.measurement.findMany({
      where: { patientId: session.user.id },
      orderBy: { recordedAt: "asc" },
      take: 30,
    }),
    prisma.foodLogEntry.findMany({
      where: { patientId: session.user.id, loggedAt: { gte: thirtyDaysAgo } },
      select: { loggedAt: true, source: true },
    }),
    prisma.goal.findMany({
      where: { patientId: session.user.id },
      orderBy: { createdAt: "desc" },
    }),
  ]);

  const toPoints = (pick: (m: (typeof measurements)[number]) => number | null | undefined) =>
    measurements
      .filter((m) => pick(m) != null)
      .map((m) => ({
        label: m.recordedAt.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" }),
        value: pick(m)!,
      }));

  const uniqueActiveDays = new Set(logs30d.map((l) => l.loggedAt.toISOString().slice(0, 10))).size;
  const latest = measurements[measurements.length - 1];

  return (
    <PatientShell>
      <div className="space-y-4">
        <div className="hidden md:block">
          <h1 className="font-heading text-4xl">Minha Evolução</h1>
          <p className="mt-1 text-sm text-[var(--muted)]">
            Acompanhe sua composição corporal, medidas e constância nos últimos 30 dias.
          </p>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <div className="card p-4">
            <div className="flex items-center gap-1.5 text-xs font-medium text-[var(--muted)]">
              <Flame className="h-3.5 w-3.5 text-[var(--accent)]" />
              <span>Constância (30d)</span>
            </div>
            <p className="font-heading mt-1.5 text-3xl text-[var(--ink)]">
              {uniqueActiveDays} <span className="font-body text-xs font-normal text-[var(--muted)]">dias</span>
            </p>
          </div>
          <div className="card p-4">
            <div className="flex items-center gap-1.5 text-xs font-medium text-[var(--muted)]">
              <Activity className="h-3.5 w-3.5 text-[var(--brand)]" />
              <span>Último IMC</span>
            </div>
            <p className="font-heading mt-1.5 text-3xl text-[var(--ink)]">{latest?.bmi ?? "—"}</p>
          </div>
          <div className="card col-span-2 p-4 sm:col-span-1">
            <div className="flex items-center gap-1.5 text-xs font-medium text-[var(--muted)]">
              <HeartPulse className="h-3.5 w-3.5 text-rose-500" />
              <span>Ângulo de fase · Visceral</span>
            </div>
            <p className="font-heading mt-1.5 text-2xl text-[var(--ink)]">
              {latest?.phaseAngleDeg ? `${latest.phaseAngleDeg}°` : "—"} · {latest?.visceralFatLevel ?? "—"}
            </p>
          </div>
        </div>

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

        {goals.length > 0 && (
          <div className="card p-4 sm:p-5">
            <div className="mb-3 flex items-center gap-2">
              <Target className="h-4 w-4 text-[var(--brand)]" />
              <h2 className="font-heading text-xl">Metas clínicas</h2>
            </div>
            <ul className="divide-y divide-[color-mix(in_oklab,var(--ink)_6%,transparent)] text-sm">
              {goals.map((g) => (
                <li key={g.id} className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                  <span className="font-medium text-[var(--ink)]">{g.title}</span>
                  <span className="shrink-0 rounded-full bg-[var(--paper)] px-2.5 py-0.5 text-xs font-semibold text-[var(--brand)]">
                    {g.target || g.status}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </PatientShell>
  );
}
