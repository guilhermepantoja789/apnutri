import type { Metadata } from "next";
import Link from "next/link";
import { getSettings } from "@/lib/settings";
import { SiteHeader } from "@/components/site-header";
import { LegalLink } from "@/components/legal-link";
import { DEFAULT_PRIVACY_PATH } from "@/lib/legal";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const { branding } = await getSettings();
  return {
    title: "Termos de Uso",
    description: `Termos de Uso da plataforma de agendamento e acompanhamento nutricional ${branding.clinicName}.`,
    robots: { index: true, follow: true },
  };
}

function formatDatePtBr(iso?: string): string | null {
  if (!iso) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso.trim());
  if (!match) return null;
  return `${match[3]}/${match[2]}/${match[1]}`;
}

export default async function TermsPage() {
  const { branding, content, lgpd } = await getSettings();
  const updatedLabel = formatDatePtBr(lgpd.policyUpdatedAt);
  const controllerLabel = lgpd.controllerName?.trim() || branding.clinicName;
  const customParagraphs = (lgpd.termsCustomText || "")
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

  return (
    <div>
      <SiteHeader />
      <article className="mx-auto max-w-3xl px-4 py-8 pb-[calc(2.5rem+env(safe-area-inset-bottom,0px))] leading-relaxed sm:px-5 sm:py-10">
        <div className="mb-4 text-xs text-[var(--muted)]">
          <Link href="/" className="hover:underline">
            Início
          </Link>{" "}
          / <span className="text-[var(--ink)]">Termos de Uso</span>
        </div>

        <h1 className="font-heading text-4xl">Termos de Uso</h1>
        <p className="mt-3 text-sm text-[var(--muted)]">
          Estes Termos de Uso regulam o acesso e a utilização da plataforma web, aplicativo instalável (PWA) e canais
          integrados de atendimento de <strong>{branding.clinicName}</strong>, operados por{" "}
          <strong>{controllerLabel}</strong>
          {lgpd.controllerDocument ? ` (${lgpd.controllerDocument})` : ""}.
        </p>
        {updatedLabel && (
          <p className="mt-2 text-xs text-[var(--muted)]">Última atualização: {updatedLabel}</p>
        )}

        <section className="mt-8">
          <h2 className="font-heading text-2xl">1. Aceitação e objeto</h2>
          <p className="mt-3 text-sm text-[var(--muted)]">
            Ao criar uma conta, agendar uma consulta ou utilizar os recursos da plataforma (no site ou via WhatsApp),
            você declara ter lido e concordado com estes Termos de Uso e com a nossa{" "}
            <LegalLink href={lgpd.privacyUrl} fallback={DEFAULT_PRIVACY_PATH} className="underline text-[var(--ink)]">
              Política de Privacidade
            </LegalLink>
            . A plataforma tem como objetivo apoiar o agendamento, o acompanhamento nutricional, o acesso ao plano
            alimentar e a comunicação com a profissional responsável.
          </p>
        </section>

        <section className="mt-8">
          <h2 className="font-heading text-2xl">2. Natureza do acompanhamento nutricional</h2>
          <p className="mt-3 text-sm text-[var(--muted)]">
            As orientações, planos alimentares, receitas e mensagens disponibilizadas na plataforma destinam-se ao
            acompanhamento nutricional individualizado e <strong>não substituem atendimento médico de urgência ou
            emergência</strong>. O plano alimentar é de uso pessoal e intransferível, elaborado com base nas
            informações fornecidas por você na anamnese e nas consultas.
          </p>
        </section>

        <section className="mt-8">
          <h2 className="font-heading text-2xl">3. Cadastro e segurança da conta</h2>
          <p className="mt-3 text-sm text-[var(--muted)]">
            Para agendar e acompanhar consultas é necessário manter um cadastro com informações verdadeiras e
            atualizadas. Você é responsável pela confidencialidade da sua senha e dos códigos de verificação enviados ao
            seu WhatsApp ou aplicativo autenticador. Caso suspeite de uso indevido da sua conta, avise a clínica
            imediatamente.
          </p>
        </section>

        <section className="mt-8">
          <h2 className="font-heading text-2xl">4. Agendamentos, remarcações e pagamentos Pix</h2>
          <p className="mt-3 text-sm text-[var(--muted)]">
            Os horários disponíveis refletem a agenda configurada pela clínica. Remarcações, cancelamentos e entrada em
            lista de espera podem ser realizados na área do paciente ou pelo assistente no WhatsApp, respeitando as
            regras e prazos informados no atendimento. Quando o pagamento via Pix estiver ativo, a confirmação é
            realizada mediante conferência do comprovante pela clínica.
          </p>
        </section>

        <section className="mt-8">
          <h2 className="font-heading text-2xl">5. Assistente automatizado, WhatsApp e recursos de apoio</h2>
          <p className="mt-3 text-sm text-[var(--muted)]">
            A plataforma pode utilizar automações para lembretes, agendamentos e organização do atendimento no site e no
            WhatsApp, bem como ferramentas de apoio nutricional baseadas em IA sob supervisão da nutricionista. As
            mensagens automáticas têm caráter informativo e organizacional.
          </p>
        </section>

        <section className="mt-8">
          <h2 className="font-heading text-2xl">6. Comunidade e boa convivência</h2>
          <p className="mt-3 text-sm text-[var(--muted)]">
            A participação na Comunidade é opcional (opt-in) e protegida por apelido configurável. Não é permitido
            publicar conteúdo ofensivo, discriminatório, ilegal, spam, publicidade não autorizada ou informações de
            terceiros sem consentimento. A clínica reserva-se o direito de moderar ou remover conteúdos que violem
            estas regras.
          </p>
        </section>

        <section className="mt-8">
          <h2 className="font-heading text-2xl">7. Privacidade e proteção de dados</h2>
          <p className="mt-3 text-sm text-[var(--muted)]">
            O tratamento dos seus dados pessoais e de saúde, incluindo direitos previstos na LGPD, integrações externas
            (como Google Calendar, WhatsApp e Withings) e instruções de exportação ou exclusão de conta, está detalhado
            na nossa{" "}
            <LegalLink href={lgpd.privacyUrl} fallback={DEFAULT_PRIVACY_PATH} className="underline text-[var(--ink)]">
              Política de Privacidade
            </LegalLink>
            .
          </p>
        </section>

        <section className="mt-8">
          <h2 className="font-heading text-2xl">8. Propriedade intelectual e disponibilidade</h2>
          <p className="mt-3 text-sm text-[var(--muted)]">
            Os conteúdos, materiais educativos, identidade visual e estrutura da plataforma pertencem a{" "}
            {branding.clinicName} ou são utilizados sob licença. Empregamos esforços razoáveis para manter o sistema
            disponível, podendo haver interrupções temporárias para manutenção, atualizações ou falhas de serviços de
            terceiros.
          </p>
        </section>

        {customParagraphs.length > 0 && (
          <section className="mt-8">
            <h2 className="font-heading text-2xl">9. Condições adicionais da clínica</h2>
            <div className="mt-3 space-y-3 text-sm text-[var(--muted)]">
              {customParagraphs.map((paragraph, idx) => (
                <p key={idx} className="whitespace-pre-line">
                  {paragraph}
                </p>
              ))}
            </div>
          </section>
        )}

        <section className="mt-8">
          <h2 className="font-heading text-2xl">Contato</h2>
          <p className="mt-3 text-sm text-[var(--muted)]">
            Em caso de dúvidas sobre estes Termos de Uso, fale com {branding.clinicName}
            {lgpd.contactEmail ? (
              <>
                {" "}
                pelo e-mail{" "}
                <a href={`mailto:${lgpd.contactEmail}`} className="underline text-[var(--ink)]">
                  {lgpd.contactEmail}
                </a>
              </>
            ) : (
              ""
            )}
            {content.whatsappDisplay ? ` ou pelo WhatsApp ${content.whatsappDisplay}` : ""}.
          </p>
        </section>

        <footer className="mt-12 flex flex-wrap items-center justify-between gap-4 border-t border-[color-mix(in_oklab,var(--ink)_10%,transparent)] pt-6 text-sm text-[var(--muted)]">
          <span>{branding.clinicName}</span>
          <div className="flex flex-wrap gap-4">
            <LegalLink href={lgpd.privacyUrl} fallback={DEFAULT_PRIVACY_PATH} className="underline hover:text-[var(--ink)]">
              Política de Privacidade
            </LegalLink>
            <Link href="/" className="underline hover:text-[var(--ink)]">
              Voltar ao início
            </Link>
          </div>
        </footer>
      </article>
    </div>
  );
}
