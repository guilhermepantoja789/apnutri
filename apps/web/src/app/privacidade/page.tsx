import { getSettings } from "@/lib/settings";
import { SiteHeader } from "@/components/site-header";

export default async function PrivacyPage() {
  const { branding, lgpd } = await getSettings();
  return (
    <div>
      <SiteHeader />
      <article className="mx-auto max-w-2xl px-5 py-12 leading-relaxed">
        <h1 className="font-heading text-4xl">Privacidade e LGPD</h1>
        <p className="mt-6 text-[var(--muted)]">{lgpd.consentText}</p>
        <h2 className="font-heading mt-8 text-2xl">Dados que tratamos</h2>
        <p className="mt-3">
          {branding.clinicName} trata nome, contato, anamnese, medidas, plano alimentar, agenda e mensagens do
          atendimento (site e WhatsApp) para prestar o serviço de nutrição. Base legal: execução de contrato e
          consentimento.
        </p>
        <h2 className="font-heading mt-8 text-2xl">Seus direitos</h2>
        <p className="mt-3">
          Na área logada você pode exportar ou solicitar exclusão dos dados. Mensagens e prontuário ficam restritos à
          nutricionista responsável.
        </p>
      </article>
    </div>
  );
}
