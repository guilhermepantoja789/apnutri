import { ShieldCheck, Scale, FileText, ChevronRight } from "lucide-react";
import { PatientShell } from "@/components/patient-shell";
import { requirePatient } from "@/lib/session";
import { prisma } from "@apnutri/db";
import { LogoutButton } from "@/components/logout-button";
import { updatePatientPreferences } from "@/app/conta/actions";
import { ExportDataButton } from "./export-button";
import { DeleteAccountButton } from "./delete-account-button";
import { getSettings } from "@/lib/settings";
import { LegalLink } from "@/components/legal-link";
import { DEFAULT_PRIVACY_PATH, DEFAULT_TERMS_PATH } from "@/lib/legal";
import { getInitials } from "@/lib/admin-labels";

export default async function DadosPage() {
  const session = await requirePatient();
  const [user, { lgpd }] = await Promise.all([
    prisma.user.findUnique({
      where: { id: session.user.id },
      include: { profile: true },
    }),
    getSettings(),
  ]);
  const withingsAvailable = Boolean(process.env.WITHINGS_CLIENT_ID && process.env.WITHINGS_CLIENT_SECRET);

  return (
    <PatientShell>
      <div className="space-y-4">
        <div className="hidden md:block">
          <h1 className="font-heading text-4xl">Meus Dados & Privacidade</h1>
          <p className="mt-1 text-sm text-[var(--muted)]">
            Gerencie suas informações cadastrais, preferências clínicas e direitos LGPD.
          </p>
        </div>

        {/* Profile summary card */}
        <div className="card p-4 sm:p-5 flex items-center gap-3.5">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[var(--brand)] text-base font-bold text-white shadow-sm">
            {getInitials(user?.name || "P")}
          </div>
          <div className="min-w-0 flex-1 space-y-0.5 text-sm">
            <p className="truncate font-semibold text-[var(--ink)]">{user?.name}</p>
            <p className="truncate text-xs text-[var(--muted)]">{user?.email}</p>
            <p className="truncate text-xs text-[var(--muted)]">WhatsApp: {user?.phone || "não informado"}</p>
            {user?.lgpdConsentAt && (
              <p className="pt-0.5 text-[11px] text-emerald-800">
                Consentimento LGPD em {user.lgpdConsentAt.toLocaleDateString("pt-BR")}
              </p>
            )}
          </div>
        </div>

        {/* Clinical & Community Preferences */}
        <form action={updatePatientPreferences} className="card p-4 sm:p-6 space-y-4">
          <h2 className="font-heading text-2xl">Preferências clínicas & Comunidade</h2>
          <div className="grid gap-3.5 md:grid-cols-2">
            <label className="block space-y-1.5 text-xs font-semibold text-[var(--ink)]">
              <span>Sexo biológico (para cálculos nutricionais)</span>
              <select className="input" name="biologicalSex" defaultValue={user?.profile?.biologicalSex || "FEMALE"}>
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
                defaultValue={user?.dateOfBirth ? user.dateOfBirth.toISOString().slice(0, 10) : ""}
              />
            </label>
            <label className="block space-y-1.5 text-xs font-semibold text-[var(--ink)] md:col-span-2">
              <span>Apelido na Comunidade (protege seu nome real)</span>
              <input
                className="input"
                name="communityAlias"
                placeholder="Ex.: Ana S. ou Apelido"
                defaultValue={user?.profile?.communityAlias || ""}
              />
            </label>
          </div>
          <label className="flex min-h-[44px] cursor-pointer items-center gap-3 rounded-2xl bg-[var(--paper)]/70 px-3.5 py-2.5 text-sm text-[var(--ink)]">
            <input
              type="checkbox"
              name="communityOptIn"
              defaultChecked={Boolean(user?.profile?.communityOptIn)}
              className="h-4 w-4 accent-[var(--brand)]"
            />
            <span>Quero participar do mural da Comunidade (LGPD opt-in)</span>
          </label>
          <button type="submit" className="btn btn-primary w-full sm:w-auto">
            Salvar preferências
          </button>
        </form>

        {/* Withings Smart Scale */}
        {withingsAvailable && (
          <div className="card p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[color-mix(in_oklab,var(--brand)_12%,transparent)] text-[var(--brand)]">
                <Scale className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <h2 className="font-heading text-lg">Balança Smart Withings</h2>
                <p className="text-xs text-[var(--muted)]">
                  {user?.profile?.withingsUserId
                    ? "Conectada! Suas pesagens sincronizam automaticamente."
                    : "Importe peso e composição corporal automaticamente."}
                </p>
              </div>
            </div>
            <a href="/api/integrations/withings" className="btn btn-ghost btn-sm">
              {user?.profile?.withingsUserId ? "Reconectar" : "Conectar"}
            </a>
          </div>
        )}

        {/* Legal Docs */}
        <div className="card overflow-hidden">
          <div className="border-b border-[color-mix(in_oklab,var(--ink)_7%,transparent)] px-4 py-3 sm:px-5">
            <div className="flex items-center gap-2">
              <FileText className="h-4 w-4 text-[var(--brand)]" />
              <h2 className="font-heading text-lg">Documentos legais & Transparência</h2>
            </div>
          </div>
          <div className="divide-y divide-[color-mix(in_oklab,var(--ink)_6%,transparent)]">
            <LegalLink
              href={lgpd.privacyUrl}
              fallback={DEFAULT_PRIVACY_PATH}
              className="flex min-h-[48px] items-center justify-between px-4 py-3 text-sm font-medium text-[var(--ink)] hover:bg-[var(--paper)]/50 sm:px-5"
            >
              <span>Política de Privacidade (LGPD)</span>
              <ChevronRight className="h-4 w-4 text-[var(--muted)]" />
            </LegalLink>
            <LegalLink
              href={lgpd.termsUrl}
              fallback={DEFAULT_TERMS_PATH}
              className="flex min-h-[48px] items-center justify-between px-4 py-3 text-sm font-medium text-[var(--ink)] hover:bg-[var(--paper)]/50 sm:px-5"
            >
              <span>Termos de Uso</span>
              <ChevronRight className="h-4 w-4 text-[var(--muted)]" />
            </LegalLink>
          </div>
        </div>

        {/* Account & LGPD Actions */}
        <div className="card p-4 sm:p-5 space-y-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-[var(--brand)]" />
            <h2 className="font-heading text-lg">Portabilidade & Conta</h2>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <ExportDataButton />
            <LogoutButton />
            <DeleteAccountButton />
          </div>
        </div>
      </div>
    </PatientShell>
  );
}
