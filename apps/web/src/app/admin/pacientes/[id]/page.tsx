import Link from "next/link";
import { notFound } from "next/navigation";
import { AdminShell } from "@/components/admin-shell";
import { BioimpedanceTools } from "@/components/bioimpedance-tools";
import { SimpleLineChart } from "@/components/evolution-charts";
import { prisma, formatWhen } from "@apnutri/db";
import { ACTIVITY_FACTORS, ENERGY_FORMULA_LABELS, SKINFOLD_PROTOCOL_LABELS } from "@apnutri/nutrition";
import { requireStaff } from "@/lib/session";
import {
  createStructuredMealPlan,
  saveEnergyCalculation,
  saveGoal,
  saveMeasurement,
  saveNote,
  savePlanAsTemplate,
  saveProfile,
} from "@/app/admin/actions";

export default async function PacientePage({ params }: { params: Promise<{ id: string }> }) {
  await requireStaff();
  const { id } = await params;
  const [user, templates] = await Promise.all([
    prisma.user.findUnique({
      where: { id },
      include: {
        profile: true,
        appointments: { include: { type: true }, orderBy: { start: "desc" }, take: 12 },
        anamnesis: { orderBy: { submittedAt: "desc" }, take: 3 },
        notes: { orderBy: { createdAt: "desc" }, take: 15 },
        measurements: { orderBy: { recordedAt: "desc" }, take: 20 },
        energyCalculations: { orderBy: { createdAt: "desc" }, take: 8 },
        goals: { orderBy: { createdAt: "desc" } },
        mealPlans: {
          orderBy: { createdAt: "desc" },
          include: { meals: { include: { items: true } } },
          take: 10,
        },
        foodLogs: { include: { food: true }, orderBy: { loggedAt: "desc" }, take: 20 },
        followUps: { orderBy: { dueAt: "desc" }, take: 8 },
      },
    }),
    prisma.mealPlan.findMany({ where: { isTemplate: true }, orderBy: { updatedAt: "desc" }, take: 20 }),
  ]);

  if (!user) notFound();
  const answers = user.anamnesis[0]?.answers as Record<string, string> | undefined;
  const latestMeasure = user.measurements[0];
  const ageYears = user.dateOfBirth
    ? Math.max(18, Math.floor((Date.now() - user.dateOfBirth.getTime()) / (365.25 * 86400_000)))
    : 30;

  const chronoMeasures = [...user.measurements].reverse();
  const weightPts = chronoMeasures
    .filter((m) => m.weightKg != null)
    .map((m) => ({ label: m.recordedAt.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" }), value: m.weightKg! }));
  const fatPts = chronoMeasures
    .filter((m) => m.bodyFatPct != null)
    .map((m) => ({ label: m.recordedAt.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" }), value: m.bodyFatPct! }));
  const musclePts = chronoMeasures
    .filter((m) => (m.skeletalMuscleKg ?? m.leanMassKg) != null)
    .map((m) => ({
      label: m.recordedAt.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" }),
      value: (m.skeletalMuscleKg ?? m.leanMassKg)!,
    }));

  return (
    <AdminShell>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-heading text-4xl">{user.name}</h1>
          <p className="text-[var(--muted)]">
            {user.email} {user.phone ? `· ${user.phone}` : ""} · {ageYears} anos
            {user.profile?.biologicalSex ? ` · ${user.profile.biologicalSex === "MALE" ? "Masculino" : "Feminino"}` : ""}
          </p>
        </div>
        <Link href={`/admin/mensagens?patientId=${user.id}`} className="btn btn-primary text-sm">
          Abrir chat 1:1
        </Link>
      </div>

      {/* 1. Perfil clínico */}
      <form action={saveProfile} className="card mt-6 grid gap-3 p-6 md:grid-cols-2">
        <h2 className="font-heading text-2xl md:col-span-2">Perfil clínico (Adulto)</h2>
        <input type="hidden" name="patientId" value={user.id} />
        <label className="text-xs">
          Sexo biológico (p/ TMB e dobras)
          <select className="input mt-1" name="biologicalSex" defaultValue={user.profile?.biologicalSex || "FEMALE"}>
            <option value="FEMALE">Feminino</option>
            <option value="MALE">Masculino</option>
          </select>
        </label>
        <label className="text-xs">
          Data de nascimento
          <input
            className="input mt-1"
            type="date"
            name="dateOfBirth"
            defaultValue={user.dateOfBirth ? user.dateOfBirth.toISOString().slice(0, 10) : ""}
          />
        </label>
        <label className="text-xs">
          Nível de atividade
          <select className="input mt-1" name="activityLevel" defaultValue={user.profile?.activityLevel || "moderate"}>
            {ACTIVITY_FACTORS.map((a) => (
              <option key={a.key} value={a.key}>
                {a.label} ({a.factor})
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs">
          Ocupação / Rotina
          <input className="input mt-1" name="occupation" defaultValue={user.profile?.occupation || ""} />
        </label>
        <textarea className="input" name="allergies" placeholder="Alergias alimentares" defaultValue={user.profile?.allergies || ""} />
        <textarea className="input" name="restrictions" placeholder="Restrições / preferências" defaultValue={user.profile?.restrictions || ""} />
        <textarea className="input md:col-span-2" name="adminNotes" placeholder="Notas internas" defaultValue={user.profile?.adminNotes || ""} />
        <button className="btn btn-primary md:col-span-2">Salvar perfil</button>
      </form>

      {/* 2. Planos alimentares estruturados */}
      <div className="card mt-6 p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-heading text-2xl">Planos alimentares</h2>
          <form action={createStructuredMealPlan} className="flex flex-wrap gap-2">
            <input type="hidden" name="patientId" value={user.id} />
            <input className="input !w-48 !py-1.5 text-sm" name="title" placeholder="Título do plano" defaultValue="Plano alimentar" />
            {templates.length > 0 && (
              <select className="input !w-44 !py-1.5 text-sm" name="templateId" defaultValue="">
                <option value="">Começar do zero</option>
                {templates.map((t) => (
                  <option key={t.id} value={t.id}>
                    Template: {t.title}
                  </option>
                ))}
              </select>
            )}
            {user.energyCalculations[0] && (
              <input type="hidden" name="calculationId" value={user.energyCalculations[0].id} />
            )}
            <button className="btn btn-primary !py-1.5 text-sm">+ Novo plano no Construtor</button>
          </form>
        </div>

        <div className="space-y-2">
          {user.mealPlans.map((p) => (
            <div key={p.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-white p-4 text-sm">
              <div>
                <p className="font-semibold">{p.title}</p>
                <p className="text-xs text-[var(--muted)]">
                  {p.publishedAt ? "Publicado" : "Rascunho"} · {p.meals.length} refeições ·{" "}
                  {p.targetKcal ? `Meta ${Math.round(p.targetKcal)} kcal` : "Sem meta"}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Link href={`/admin/pacientes/${user.id}/planos/${p.id}`} className="btn btn-primary !px-3 !py-1 text-xs">
                  Abrir Construtor
                </Link>
                <a href={`/api/meal-plans/${p.id}/pdf`} target="_blank" className="btn btn-ghost !px-3 !py-1 text-xs">
                  PDF
                </a>
                <form action={savePlanAsTemplate}>
                  <input type="hidden" name="sourceId" value={p.id} />
                  <input type="hidden" name="title" value={`Template — ${p.title}`} />
                  <button className="btn btn-ghost !px-3 !py-1 text-xs">Salvar como template</button>
                </form>
              </div>
            </div>
          ))}
          {user.mealPlans.length === 0 && (
            <p className="text-sm text-[var(--muted)]">Nenhum plano alimentar ainda. Crie um no Construtor acima.</p>
          )}
        </div>
      </div>

      {/* 3. Cálculo Energético (TMB / GET) */}
      <div className="card mt-6 p-6 space-y-4">
        <h2 className="font-heading text-2xl">Gasto Energético (TMB / GET & Metas)</h2>
        <form action={saveEnergyCalculation} className="grid gap-3 md:grid-cols-4">
          <input type="hidden" name="patientId" value={user.id} />
          <input type="hidden" name="sex" value={user.profile?.biologicalSex || "FEMALE"} />
          <label className="text-xs md:col-span-2">
            Equação
            <select className="input mt-1" name="formula" defaultValue="MIFFLIN_ST_JEOR">
              {Object.entries(ENERGY_FORMULA_LABELS).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs">
            Peso (kg)
            <input className="input mt-1" name="weightKg" required defaultValue={latestMeasure?.weightKg ?? ""} />
          </label>
          <label className="text-xs">
            Altura (cm)
            <input className="input mt-1" name="heightCm" required defaultValue={latestMeasure?.heightCm ?? ""} />
          </label>
          <label className="text-xs">
            Idade (anos)
            <input className="input mt-1" name="ageYears" defaultValue={ageYears} />
          </label>
          <label className="text-xs">
            MLG (kg — Cunningham/Tinsley)
            <input className="input mt-1" name="leanMassKg" defaultValue={latestMeasure?.leanMassKg ?? ""} />
          </label>
          <label className="text-xs">
            Fator atividade (NAF)
            <select className="input mt-1" name="activityFactor" defaultValue="1.55">
              {ACTIVITY_FACTORS.map((a) => (
                <option key={a.key} value={a.factor}>
                  {a.factor} — {a.label}
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs">
            Déficit / Superávit (kcal)
            <input className="input mt-1" name="goalDeltaKcal" defaultValue="-300" />
          </label>
          <label className="text-xs">
            Proteína (g/kg)
            <input className="input mt-1" name="proteinGPerKg" defaultValue="1.8" />
          </label>
          <label className="text-xs">
            Gordura (g/kg)
            <input className="input mt-1" name="fatGPerKg" defaultValue="0.8" />
          </label>
          <label className="text-xs">
            Água (ml/kg)
            <input className="input mt-1" name="waterMlPerKg" defaultValue="35" />
          </label>
          <div className="flex items-end">
            <button className="btn btn-primary w-full text-sm">Calcular e salvar</button>
          </div>
        </form>

        {user.energyCalculations.length > 0 && (
          <div className="space-y-2 pt-2">
            {user.energyCalculations.map((c) => (
              <div key={c.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[var(--paper)] p-3 text-xs">
                <div>
                  <span className="font-semibold">{c.formula}</span> · {c.createdAt.toLocaleDateString("pt-BR")} · TMB{" "}
                  <strong>{Math.round(c.bmrKcal)}</strong> · GET <strong>{Math.round(c.tdeeKcal)}</strong> · Meta{" "}
                  <strong>{Math.round(c.targetKcal)} kcal</strong> (P {Math.round(c.proteinG)}g / C {Math.round(c.carbsG)}g / G{" "}
                  {Math.round(c.fatG)}g · Água {(c.waterMl / 1000).toFixed(1)}L)
                </div>
                <form action={createStructuredMealPlan}>
                  <input type="hidden" name="patientId" value={user.id} />
                  <input type="hidden" name="calculationId" value={c.id} />
                  <input type="hidden" name="title" value={`Plano ${Math.round(c.targetKcal)} kcal`} />
                  <button className="font-semibold text-[var(--brand)] underline">Criar plano com esta meta</button>
                </form>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 4. Antropometria, Dobras Cutâneas & Bioimpedância */}
      <div className="card mt-6 p-6 space-y-5">
        <h2 className="font-heading text-2xl">Antropometria, Dobras & Bioimpedância</h2>
        <BioimpedanceTools patientId={user.id} />

        <div className="grid gap-4 md:grid-cols-3">
          <SimpleLineChart title="Peso" unit="kg" points={weightPts} />
          <SimpleLineChart title="% Gordura" unit="%" points={fatPts} color="var(--accent)" />
          <SimpleLineChart title="Massa Muscular / MLG" unit="kg" points={musclePts} />
        </div>

        <form action={saveMeasurement} className="grid gap-3 md:grid-cols-4">
          <input type="hidden" name="patientId" value={user.id} />
          <input type="hidden" name="source" defaultValue="MANUAL" />
          <input type="hidden" name="deviceModel" defaultValue="" />
          <input type="hidden" name="reportFilePath" defaultValue="" />
          <input type="hidden" name="segmentalData" defaultValue="" />

          <p className="text-xs font-semibold uppercase tracking-wider text-[var(--muted)] md:col-span-4">
            Medidas básicas e circunferências (cm)
          </p>
          <input className="input" name="weightKg" placeholder="Peso (kg)" />
          <input className="input" name="heightCm" placeholder="Altura (cm)" defaultValue={latestMeasure?.heightCm ?? ""} />
          <input className="input" name="waistCm" placeholder="Cintura (cm)" />
          <input className="input" name="hipCm" placeholder="Quadril (cm)" />
          <input className="input" name="neckCm" placeholder="Pescoço (cm)" />
          <input className="input" name="armRelaxedCm" placeholder="Braço relaxado (cm)" />
          <input className="input" name="thighCm" placeholder="Coxa (cm)" />
          <input className="input" name="calfCm" placeholder="Panturrilha (cm)" />

          <p className="mt-2 text-xs font-semibold uppercase tracking-wider text-[var(--muted)] md:col-span-4">
            Dobras cutâneas (mm) — cálculo automático pelo protocolo
          </p>
          <select className="input md:col-span-2" name="protocol" defaultValue="">
            <option value="">Sem protocolo de dobras (usar % gordura manual / BIA)</option>
            {Object.entries(SKINFOLD_PROTOCOL_LABELS).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>
          <input className="input" name="tricepsMm" placeholder="Tríceps (mm)" />
          <input className="input" name="subscapularMm" placeholder="Subescapular (mm)" />
          <input className="input" name="suprailiacMm" placeholder="Suprailíaca (mm)" />
          <input className="input" name="abdominalMm" placeholder="Abdominal (mm)" />
          <input className="input" name="thighMm" placeholder="Coxa (mm)" />
          <input className="input" name="chestMm" placeholder="Peitoral (mm)" />
          <input className="input" name="midaxillaryMm" placeholder="Axilar média (mm)" />
          <input className="input" name="calfMm" placeholder="Panturrilha medial (mm)" />

          <p className="mt-2 text-xs font-semibold uppercase tracking-wider text-[var(--muted)] md:col-span-4">
            Bioimpedância (preenchido manualmente, por CSV ou laudo IA)
          </p>
          <input className="input" name="bodyFatPct" placeholder="% Gordura" />
          <input className="input" name="skeletalMuscleKg" placeholder="Massa muscular esq. (kg)" />
          <input className="input" name="fatMassKg" placeholder="Massa gorda (kg)" />
          <input className="input" name="leanMassKg" placeholder="Massa magra / MLG (kg)" />
          <input className="input" name="totalBodyWaterL" placeholder="Água corporal (L)" />
          <input className="input" name="visceralFatLevel" placeholder="Gordura visceral" />
          <input className="input" name="boneMassKg" placeholder="Massa óssea (kg)" />
          <input className="input" name="phaseAngleDeg" placeholder="Ângulo de fase (°)" />
          <input className="input" name="bmrDeviceKcal" placeholder="TMB aparelho (kcal)" />
          <input className="input md:col-span-3" name="notes" placeholder="Observações clínicas da avaliação" />
          <button className="btn btn-primary md:col-span-4">Registrar avaliação</button>
        </form>

        <div className="space-y-2 text-xs">
          {user.measurements.map((m) => (
            <div key={m.id} className="rounded-xl border bg-white p-3">
              <div className="flex flex-wrap justify-between gap-2 font-medium">
                <span>
                  {m.recordedAt.toLocaleDateString("pt-BR")} · [{m.source}] {m.protocol || m.deviceModel || ""}
                </span>
                <span>
                  {m.weightKg ?? "-"} kg · IMC {m.bmi ?? "-"} · %G {m.bodyFatPct ?? "-"}% · MLG {m.leanMassKg ?? "-"} kg
                  {m.skeletalMuscleKg ? ` · MME ${m.skeletalMuscleKg} kg` : ""}
                  {m.phaseAngleDeg ? ` · AF ${m.phaseAngleDeg}°` : ""}
                </span>
              </div>
              {m.reportFilePath && (
                <a href={m.reportFilePath} target="_blank" className="text-[var(--brand)] underline">
                  Ver laudo anexado
                </a>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* 5. Diário alimentar & Recordatório 24h do paciente */}
      <div className="card mt-6 p-6">
        <h2 className="font-heading text-2xl">Diário Alimentar & Recordatório 24h (últimos registros)</h2>
        <div className="mt-3 space-y-2 text-sm">
          {user.foodLogs.map((l) => (
            <div key={l.id} className="flex flex-wrap items-center justify-between gap-2 border-b pb-2">
              <div>
                <span className="font-medium">{l.food?.name || l.customLabel || "Item"}</span>{" "}
                <span className="text-xs text-[var(--muted)]">
                  · {l.mealName} · {Math.round(l.grams)}g · [{l.source}] · {l.loggedAt.toLocaleDateString("pt-BR")}
                </span>
              </div>
              <span className="text-xs text-[var(--muted)]">
                {Math.round(l.energyKcal)} kcal · P{Math.round(l.proteinG)} C{Math.round(l.carbsG)} G{Math.round(l.fatG)}
              </span>
            </div>
          ))}
          {user.foodLogs.length === 0 && <p className="text-sm text-[var(--muted)]">Paciente ainda não registrou no diário.</p>}
        </div>
      </div>

      {/* 6. Anamnese, Metas, Notas e Consultas */}
      {answers && (
        <div className="card mt-6 p-6">
          <h2 className="font-heading text-2xl">Última anamnese</h2>
          <dl className="mt-3 space-y-2 text-sm">
            {Object.entries(answers).map(([k, v]) => (
              <div key={k}>
                <dt className="text-[var(--muted)]">{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}

      <div className="mt-6 grid gap-6 md:grid-cols-2">
        <form action={saveGoal} className="card grid gap-3 p-6">
          <h2 className="font-heading text-2xl">Metas</h2>
          <input type="hidden" name="patientId" value={user.id} />
          <input className="input" name="title" placeholder="Meta" required />
          <input className="input" name="target" placeholder="Alvo" />
          <button className="btn btn-primary">Adicionar</button>
          <ul className="text-sm space-y-1">
            {user.goals.map((g) => (
              <li key={g.id}>
                {g.title} {g.target ? `(${g.target})` : ""}
              </li>
            ))}
          </ul>
        </form>

        <form action={saveNote} className="card grid gap-3 p-6">
          <h2 className="font-heading text-2xl">Notas privadas</h2>
          <input type="hidden" name="patientId" value={user.id} />
          <textarea className="input min-h-24" name="body" required />
          <button className="btn btn-primary">Registrar nota</button>
          {user.notes.map((n) => (
            <p key={n.id} className="text-xs text-[var(--muted)]">
              {n.createdAt.toLocaleString("pt-BR")}: {n.body}
            </p>
          ))}
        </form>
      </div>

      <div className="card mt-6 p-6">
        <h2 className="font-heading text-2xl">Consultas e follow-up</h2>
        {user.appointments.map((a) => (
          <p key={a.id} className="text-sm">
            {formatWhen(a.start)} · {a.type.name} · {a.status}
          </p>
        ))}
        {user.followUps.map((f) => (
          <p key={f.id} className="mt-2 text-xs text-[var(--muted)]">
            {f.kind} · {f.status}
            {f.answers ? ` · ${JSON.stringify(f.answers)}` : ""}
          </p>
        ))}
      </div>
    </AdminShell>
  );
}
