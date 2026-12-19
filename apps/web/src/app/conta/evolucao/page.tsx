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
      <h1 className="font-heading text-4xl">Minha Evolução</h1>
      <p className="mt-1 text-sm text-[var(--muted)]">
        Acompanhe sua composição corporal, medidas e constância nos últimos 30 dias.
      </p>

      <div className="mt-6 grid gap-4 sm:grid-cols-3">
        <div className="card p-5">
          <p className="text-xs text-[var(--muted)]">Constância no diário (30d)</p>
          <p className="font-heading mt-1 text-3xl">{uniqueActiveDays} dias</p>
        </div>
        <div className="card p-5">
          <p className="text-xs text-[var(--muted)]">Último IMC</p>
          <p className="font-heading mt-1 text-3xl">{latest?.bmi ?? "—"}</p>
        </div>
        <div className="card p-5">
          <p className="text-xs text-[var(--muted)]">Ângulo de fase / Gordura visceral</p>
          <p className="font-heading mt-1 text-2xl">
            {latest?.phaseAngleDeg ? `${latest.phaseAngleDeg}°` : "—"} · {latest?.visceralFatLevel ?? "—"}
          </p>
        </div>
      </div>

      <div className="mt-6 grid gap-4 md:grid-cols-2">
        <SimpleLineChart title="Peso corporal" unit="kg" points={toPoints((m) => m.weightKg)} />
        <SimpleLineChart title="% Gordura corporal" unit="%" points={toPoints((m) => m.bodyFatPct)} color="var(--accent)" />
        <SimpleLineChart title="Massa Muscular / MLG" unit="kg" points={toPoints((m) => m.skeletalMuscleKg ?? m.leanMassKg)} />
        <SimpleLineChart title="Circunferência da Cintura" unit="cm" points={toPoints((m) => m.waistCm)} color="var(--accent)" />
      </div>

      {goals.length > 0 && (
        <div className="card mt-6 p-6">
          <h2 className="font-heading text-2xl">Metas clínicas</h2>
          <ul className="mt-3 space-y-2 text-sm">
            {goals.map((g) => (
              <li key={g.id} className="flex items-center justify-between border-b pb-2">
                <span>{g.title}</span>
                <span className="text-xs text-[var(--muted)]">{g.target || g.status}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </PatientShell>
  );
}
