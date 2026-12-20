"use client";

import { useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, ShieldCheck } from "lucide-react";
import { PATIENT_REGION_OPTIONS } from "@apnutri/nutrition";
import { savePatientPreferences, type PatientActionState } from "@/app/conta/actions";
import { ActionFeedback, SubmitButton } from "@/components/admin/form-controls";

export function PreferencesForm({
  initialBiologicalSex,
  initialDateOfBirth,
  initialRegion,
  initialCommunityAlias,
  initialCommunityOptIn,
}: {
  initialBiologicalSex: string;
  initialDateOfBirth: string;
  initialRegion: string;
  initialCommunityAlias: string;
  initialCommunityOptIn: boolean;
}) {
  const router = useRouter();
  const [state, action] = useActionState<PatientActionState, FormData>(savePatientPreferences, null);

  const [biologicalSex, setBiologicalSex] = useState(initialBiologicalSex || "FEMALE");
  const [dateOfBirth, setDateOfBirth] = useState(initialDateOfBirth || "");
  const [region, setRegion] = useState(initialRegion || "");
  const [communityAlias, setCommunityAlias] = useState(initialCommunityAlias || "");
  const [communityOptIn, setCommunityOptIn] = useState(initialCommunityOptIn);

  useEffect(() => {
    if (!state?.ok) return;
    if (typeof state.communityOptIn === "boolean") {
      setCommunityOptIn(state.communityOptIn);
    }
    if (state.communityAlias !== undefined) {
      setCommunityAlias(state.communityAlias || "");
    }
    router.refresh();
  }, [state, router]);

  return (
    <form action={action} className="card space-y-4 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-heading text-2xl">Preferências clínicas & Comunidade</h2>
        <span
          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold ${
            communityOptIn
              ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
              : "bg-[var(--paper)] text-[var(--muted)]"
          }`}
        >
          {communityOptIn ? (
            <>
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
              Comunidade ativa
            </>
          ) : (
            <>
              <ShieldCheck className="h-3.5 w-3.5" />
              Comunidade inativa
            </>
          )}
        </span>
      </div>

      <div className="grid gap-3.5 md:grid-cols-2">
        <label className="block space-y-1.5 text-xs font-semibold text-[var(--ink)]">
          <span>Sexo biológico (para cálculos nutricionais)</span>
          <select
            className="input"
            name="biologicalSex"
            value={biologicalSex}
            onChange={(e) => setBiologicalSex(e.target.value)}
          >
            <option value="FEMALE">Feminino</option>
            <option value="MALE">Masculino</option>
          </select>
        </label>
        <label className="block space-y-1.5 text-xs font-semibold text-[var(--ink)]">
          <span>Data de nascimento</span>
          <input
            className="input"
            type="date"
            name="dateOfBirth"
            value={dateOfBirth}
            onChange={(e) => setDateOfBirth(e.target.value)}
          />
        </label>
        <label className="block space-y-1.5 text-xs font-semibold text-[var(--ink)] md:col-span-2">
          <span>Região do Brasil (opcional — ajuda a sugerir alimentos comuns na sua rotina)</span>
          <select
            className="input"
            name="region"
            value={region}
            onChange={(e) => setRegion(e.target.value)}
          >
            <option value="">Não informada (padrão automático)</option>
            {PATIENT_REGION_OPTIONS.map((r) => (
              <option key={r.value} value={r.value}>
                {r.label}
              </option>
            ))}
          </select>
        </label>
        <label className="block space-y-1.5 text-xs font-semibold text-[var(--ink)] md:col-span-2">
          <span>Apelido na Comunidade (protege seu nome real)</span>
          <input
            className="input"
            name="communityAlias"
            maxLength={32}
            placeholder="Ex.: Ana S. ou Apelido"
            value={communityAlias}
            onChange={(e) => setCommunityAlias(e.target.value)}
          />
        </label>
      </div>

      <label className="flex min-h-[44px] cursor-pointer items-center gap-3 rounded-2xl bg-[var(--paper)]/70 px-3.5 py-2.5 text-sm text-[var(--ink)]">
        <input
          type="checkbox"
          name="communityOptIn"
          checked={communityOptIn}
          onChange={(e) => setCommunityOptIn(e.target.checked)}
          className="h-4 w-4 shrink-0 accent-[var(--brand)]"
        />
        <span>Quero participar do mural da Comunidade (LGPD opt-in)</span>
      </label>

      <ActionFeedback state={state} />

      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton pendingLabel="Salvando preferências…" className="w-full sm:w-auto">
          Salvar preferências
        </SubmitButton>
      </div>
    </form>
  );
}
