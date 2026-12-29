import { ShieldCheck, Scale, FileText, ChevronRight } from "lucide-react";
import { PatientShell } from "@/components/patient-shell";
import { requirePatient } from "@/lib/session";
import { prisma } from "@apnutri/db";
import { LogoutButton } from "@/components/logout-button";
import { RemindersManager, type PatientReminderDto } from "@/components/patient/reminders-manager";
import { PreferencesForm } from "./preferences-form";
import { GoogleAccountCard } from "./google-account-card";
import { CompleteConsentCard } from "./complete-consent-card";
import { ExportDataButton } from "./export-button";
import { DeleteAccountButton } from "./delete-account-button";
import { getSettings } from "@/lib/settings";
import { LegalLink } from "@/components/legal-link";
import { DEFAULT_PRIVACY_PATH, DEFAULT_TERMS_PATH } from "@/lib/legal";
import { getInitials } from "@/lib/admin-labels";
import { isGoogleAvatarUrl, isGoogleLoginEnabled } from "@/lib/google-auth";

export default async function DadosPage({
  searchParams,
}: {
  searchParams: Promise<{ boasVindas?: string }>;
}) {
  const session = await requirePatient();
  const [user, { lgpd }, accounts, reminders, params] = await Promise.all([
    prisma.user.findUnique({
      where: { id: session.user.id },
      include: { profile: true },
    }),
    getSettings(),
    prisma.account.findMany({
      where: { userId: session.user.id },
      select: { id: true, providerId: true },
    }),
    prisma.patientReminder.findMany({
      where: { patientId: session.user.id },
      orderBy: [{ active: "desc" }, { createdAt: "desc" }],
    }),
    searchParams,
  ]);
  const reminderDtos: PatientReminderDto[] = reminders.map((r) => ({
    id: r.id,
    patientId: r.patientId,
    kind: r.kind,
    label: r.label,
    times: r.times,
    intervalMin: r.intervalMin,
    windowStart: r.windowStart,
    windowEnd: r.windowEnd,
    quietStart: r.quietStart,
    quietEnd: r.quietEnd,
    active: r.active,
    lastSentAt: r.lastSentAt ? r.lastSentAt.toISOString() : null,
  }));
  const withingsAvailable = Boolean(process.env.WITHINGS_CLIENT_ID && process.env.WITHINGS_CLIENT_SECRET);
  const googleAccount = accounts.find((a) => a.providerId === "google");
  const googleLinked = Boolean(googleAccount);
  const hasPassword = accounts.some((a) => a.providerId === "credential");
  const googleEnabled = isGoogleLoginEnabled();
  const avatarUrl = isGoogleAvatarUrl(user?.image) ? user.image : null;

  return (
    <PatientShell>
      <div className="space-y-4">
        <div className="hidden md:block">
          <h1 className="font-heading text-4xl">Meus Dados & Privacidade</h1>
          <p className="mt-1 text-sm text-[var(--muted)]">
            Gerencie suas informações cadastrais, preferências clínicas e direitos LGPD.
          </p>
        </div>

        {/* Pending LGPD consent (e.g. new Google or WhatsApp signup) */}
        {!user?.lgpdConsentAt && (
          <CompleteConsentCard
            initialPhone={user?.phone}
            privacyUrl={lgpd.privacyUrl}
            termsUrl={lgpd.termsUrl}
            isWelcome={params.boasVindas === "1"}
          />
        )}

        {/* Profile summary card */}
        <div className="card p-4 sm:p-5 flex items-center gap-3.5">
          {avatarUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={avatarUrl}
              alt=""
              referrerPolicy="no-referrer"
              className="h-12 w-12 shrink-0 rounded-2xl object-cover shadow-sm"
            />
          ) : (
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[var(--brand)] text-base font-bold text-white shadow-sm">
              {getInitials(user?.name || "P")}
            </div>
          )}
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

        {/* Google Login Linking */}
        {(googleEnabled || googleLinked) && (
          <GoogleAccountCard
            linked={googleLinked}
            googleAccountId={googleAccount?.id || null}
            hasPassword={hasPassword}
            canLink={googleEnabled}
          />
        )}

        {/* Clinical & Community Preferences */}
        <PreferencesForm
          initialBiologicalSex={user?.profile?.biologicalSex || "FEMALE"}
          initialDateOfBirth={user?.dateOfBirth ? user.dateOfBirth.toISOString().slice(0, 10) : ""}
          initialRegion={user?.profile?.region || ""}
          initialCommunityAlias={user?.profile?.communityAlias || ""}
          initialCommunityOptIn={Boolean(user?.profile?.communityOptIn)}
        />

        {/* Recurring Push Reminders (Water, Supplements, Meals & Habits) */}
        <RemindersManager
          initialReminders={reminderDtos}
          timezone={user?.timezone || "America/Sao_Paulo"}
        />

        {/* Withings Smart Scale */}
        {withingsAvailable && (
          <div className="card p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 flex-1 items-center gap-3">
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
