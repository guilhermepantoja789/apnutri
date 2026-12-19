import { PatientShell } from "@/components/patient-shell";
import { requirePatient } from "@/lib/session";
import { prisma } from "@apnutri/db";
import { LogoutButton } from "@/components/logout-button";
import { deleteMyAccount, updatePatientPreferences } from "@/app/conta/actions";
import { ExportDataButton } from "./export-button";

export default async function DadosPage() {
  const session = await requirePatient();
  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    include: { profile: true },
  });
  const withingsAvailable = Boolean(process.env.WITHINGS_CLIENT_ID && process.env.WITHINGS_CLIENT_SECRET);

  return (
    <PatientShell>
      <h1 className="font-heading text-4xl">Seus dados & Privacidade (LGPD)</h1>

      <div className="card mt-6 p-6 text-sm space-y-1">
        <p>
          <strong>Nome:</strong> {user?.name}
        </p>
        <p>
          <strong>E-mail:</strong> {user?.email}
        </p>
        <p>
          <strong>WhatsApp:</strong> {user?.phone || "não informado"}
        </p>
      </div>

      <form action={updatePatientPreferences} className="card mt-6 grid gap-3 p-6 md:grid-cols-2">
        <h2 className="font-heading text-2xl md:col-span-2">Preferências clínicas & Comunidade</h2>
        <label className="text-xs">
          Sexo biológico (p/ cálculos nutricionais)
          <select className="input mt-1" name="biologicalSex" defaultValue={user?.profile?.biologicalSex || "FEMALE"}>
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
            defaultValue={user?.dateOfBirth ? user.dateOfBirth.toISOString().slice(0, 10) : ""}
          />
        </label>
        <label className="text-xs md:col-span-2">
          Apelido na Comunidade (protege seu nome real)
          <input
            className="input mt-1"
            name="communityAlias"
            placeholder="Ex.: Ana S. ou Apelido"
            defaultValue={user?.profile?.communityAlias || ""}
          />
        </label>
        <label className="flex items-center gap-2 text-sm md:col-span-2">
          <input type="checkbox" name="communityOptIn" defaultChecked={Boolean(user?.profile?.communityOptIn)} />
          Quero participar do mural da Comunidade (LGPD opt-in)
        </label>
        <button className="btn btn-primary md:col-span-2">Salvar preferências</button>
      </form>

      {withingsAvailable && (
        <div className="card mt-6 p-6 space-y-2">
          <h2 className="font-heading text-xl">Balança Smart Withings</h2>
          <p className="text-xs text-[var(--muted)]">
            {user?.profile?.withingsUserId
              ? "Balança Withings conectada! Suas pesagens sincronizam automaticamente."
              : "Conecte sua conta Withings para importar peso e composição corporal automaticamente."}
          </p>
          <a href="/api/integrations/withings" className="btn btn-ghost text-xs">
            {user?.profile?.withingsUserId ? "Reconectar Withings" : "Conectar Withings"}
          </a>
        </div>
      )}

      <div className="mt-6 flex flex-wrap items-center gap-3">
        <ExportDataButton />
        <LogoutButton />
        <form action={deleteMyAccount}>
          <button className="btn bg-red-100 text-red-800 text-sm">Excluir minha conta (LGPD)</button>
        </form>
      </div>
    </PatientShell>
  );
}
