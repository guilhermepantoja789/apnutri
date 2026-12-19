import { PatientShell } from "@/components/patient-shell";
import { requirePatient } from "@/lib/session";
import { PatientChatTabs } from "./ui";

export default async function ChatPage() {
  await requirePatient();
  return (
    <PatientShell>
      <h1 className="font-heading text-4xl">Mensagens & Assistente</h1>
      <p className="mt-1 text-sm text-[var(--muted)]">
        Converse diretamente com a nutricionista (texto, foto do prato e áudio) ou use o assistente automático.
      </p>
      <div className="mt-6">
        <PatientChatTabs />
      </div>
    </PatientShell>
  );
}
