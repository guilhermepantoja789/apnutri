import { PatientShell } from "@/components/patient-shell";
import { requirePatient } from "@/lib/session";
import { PatientChatTabs } from "./ui";

export default async function ChatPage() {
  await requirePatient();
  return (
    <PatientShell fullHeight>
      <div className="flex min-h-0 flex-1 flex-col gap-3">
        <div className="hidden md:block shrink-0">
          <h1 className="font-heading text-3xl">Mensagens & Assistente</h1>
          <p className="mt-0.5 text-sm text-[var(--muted)]">
            Converse diretamente com a nutricionista ou use o assistente automático.
          </p>
        </div>
        <PatientChatTabs />
      </div>
    </PatientShell>
  );
}
