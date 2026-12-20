import type { Metadata } from "next";
import Link from "next/link";
import { getSettings } from "@/lib/settings";
import { SiteHeader } from "@/components/site-header";
import { LegalLink } from "@/components/legal-link";
import { DEFAULT_TERMS_PATH } from "@/lib/legal";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const { branding } = await getSettings();
  return {
    title: "Política de Privacidade",
    description: `Política de Privacidade, proteção de dados (LGPD), integrações (Google Calendar, WhatsApp e IA) e instruções de exclusão de dados de ${branding.clinicName}.`,
    robots: { index: true, follow: true },
  };
}

function formatDatePtBr(iso?: string): string | null {
  if (!iso) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso.trim());
  if (!match) return null;
  return `${match[3]}/${match[2]}/${match[1]}`;
}

export default async function PrivacyPage() {
  const { branding, content, lgpd } = await getSettings();
  const updatedLabel = formatDatePtBr(lgpd.policyUpdatedAt);
  const controllerLabel = lgpd.controllerName?.trim() || branding.clinicName;
  const customParagraphs = (lgpd.privacyCustomText || "")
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
          / <span className="text-[var(--ink)]">Política de Privacidade</span>
        </div>

        <h1 className="font-heading text-4xl">Política de Privacidade</h1>
        <p className="mt-3 text-sm text-[var(--muted)]">
          Transparência sobre como <strong>{branding.clinicName}</strong> coleta, utiliza, armazena e protege seus dados
          pessoais e dados sensíveis de saúde, em conformidade com a Lei Geral de Proteção de Dados Pessoais (LGPD —
          Lei nº 13.709/2018), com a Política de Dados do Usuário dos Serviços de API do Google e com as diretrizes da
          Meta/WhatsApp.
        </p>
        {updatedLabel && (
          <p className="mt-2 text-xs text-[var(--muted)]">Última atualização: {updatedLabel}</p>
        )}

        <nav aria-label="Sumário da Política de Privacidade" className="card mt-6 p-5 text-sm">
          <p className="font-medium text-[var(--ink)]">Nesta página</p>
          <ul className="mt-2 grid gap-1.5 text-[var(--muted)] sm:grid-cols-2">
            <li>
              <a href="#controlador" className="hover:text-[var(--ink)] hover:underline">
                1. Controlador e contato
              </a>
            </li>
            <li>
              <a href="#dados-coletados" className="hover:text-[var(--ink)] hover:underline">
                2. Dados coletados
              </a>
            </li>
            <li>
              <a href="#bases-legais" className="hover:text-[var(--ink)] hover:underline">
                3. Finalidades e bases legais
              </a>
            </li>
            <li>
              <a href="#integracoes" className="hover:text-[var(--ink)] hover:underline">
                4. Integrações (Google, WhatsApp, IA e cookies)
              </a>
            </li>
            <li>
              <a href="#seguranca-retencao" className="hover:text-[var(--ink)] hover:underline">
                5. Segurança e retenção
              </a>
            </li>
            <li>
              <a href="#exclusao-de-dados" className="hover:text-[var(--ink)] hover:underline">
                6. Seus direitos e exclusão de dados
              </a>
            </li>
          </ul>
        </nav>

        <section id="controlador" className="mt-10 scroll-mt-8">
          <h2 className="font-heading text-2xl">1. Controlador e canal de contato</h2>
          <p className="mt-3 text-[var(--muted)]">
            O controlador responsável pelo tratamento dos dados pessoais neste sistema é{" "}
            <strong className="text-[var(--ink)]">{controllerLabel}</strong>
            {lgpd.controllerDocument ? ` (${lgpd.controllerDocument})` : ""}.
          </p>
          <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-[var(--muted)]">
            <li>
              <strong className="text-[var(--ink)]">Clínica / Plataforma:</strong> {branding.clinicName}
            </li>
            {(content.address || content.city) && (
              <li>
                <strong className="text-[var(--ink)]">Localização:</strong>{" "}
                {[content.address, content.city].filter(Boolean).join(" · ")}
              </li>
            )}
            {lgpd.contactEmail && (
              <li>
                <strong className="text-[var(--ink)]">E-mail para assuntos de privacidade (Encarregado/LGPD):</strong>{" "}
                <a href={`mailto:${lgpd.contactEmail}`} className="underline text-[var(--ink)]">
                  {lgpd.contactEmail}
                </a>
              </li>
            )}
            {content.whatsappDisplay && (
              <li>
                <strong className="text-[var(--ink)]">WhatsApp de atendimento:</strong> {content.whatsappDisplay}
              </li>
            )}
          </ul>
        </section>

        <section id="dados-coletados" className="mt-10 scroll-mt-8">
          <h2 className="font-heading text-2xl">2. Dados pessoais e dados sensíveis que tratamos</h2>
          <p className="mt-3 text-[var(--muted)]">
            Para prestar o acompanhamento nutricional pelo site/app (PWA) e pelo WhatsApp, podemos tratar as seguintes
            categorias de dados:
          </p>
          <ul className="mt-3 list-disc space-y-2 pl-5 text-sm text-[var(--muted)]">
            <li>
              <strong className="text-[var(--ink)]">Identificação e contato:</strong> nome, e-mail, telefone/WhatsApp,
              data de nascimento e sexo biológico (usado exclusivamente para fórmulas de cálculo energético/nutricional).
            </li>
            <li>
              <strong className="text-[var(--ink)]">Dados sensíveis de saúde e prontuário:</strong> respostas de
              anamnese, objetivos, restrições alimentares, medidas antropométricas, laudos de bioimpedância, planos
              alimentares, diário alimentar (incluindo fotos de refeições enviadas por você), registro de hidratação e
              check-ins de acompanhamento.
            </li>
            <li>
              <strong className="text-[var(--ink)]">Agenda, mensagens e pagamentos:</strong> histórico de consultas,
              lista de espera, mensagens trocadas com a nutricionista pelo chat interno ou WhatsApp e comprovantes de
              pagamento Pix enviados para conferência.
            </li>
            <li>
              <strong className="text-[var(--ink)]">Comunidade (opcional):</strong> apelido escolhido por você,
              publicações e reações — somente quando você ativa expressamente a participação (opt-in) em{" "}
              <em>Meus dados</em>.
            </li>
            <li>
              <strong className="text-[var(--ink)]">Dados técnicos:</strong> cookies essenciais de sessão e
              autenticação, preferências de consentimento de cookies e, caso autorizado por você, inscrição para
              notificações Web Push.
            </li>
          </ul>
        </section>

        <section id="bases-legais" className="mt-10 scroll-mt-8">
          <h2 className="font-heading text-2xl">3. Finalidades e bases legais (LGPD)</h2>
          <p className="mt-3 text-[var(--muted)]">
            Tratamos seus dados somente para finalidades legítimas, específicas e informadas:
          </p>
          <ul className="mt-3 list-disc space-y-2 pl-5 text-sm text-[var(--muted)]">
            <li>
              <strong className="text-[var(--ink)]">Execução de contrato e prestação do serviço (Art. 7º, V):</strong>{" "}
              criar e autenticar sua conta, agendar/remarcar consultas, enviar lembretes, disponibilizar seu plano
              alimentar e viabilizar o acompanhamento contínuo.
            </li>
            <li>
              <strong className="text-[var(--ink)]">Tutela da saúde e consentimento específico (Art. 11º, I e II, f):</strong>{" "}
              tratar dados sensíveis de saúde necessários à avaliação nutricional, prescrição dietética e acompanhamento
              clínico pela profissional responsável.
            </li>
            <li>
              <strong className="text-[var(--ink)]">Consentimento do titular (Art. 7º, I):</strong> participação no
              mural da Comunidade, conexão de balanças inteligentes (Withings), envio de notificações Web Push e uso de
              cookies/tags de medição e anúncios.
            </li>
            <li>
              <strong className="text-[var(--ink)]">Cumprimento de obrigação legal ou regulatória (Art. 7º, II):</strong>{" "}
              guarda de prontuário e registros fiscais/profissionais conforme normas vigentes aplicáveis à nutrição.
            </li>
          </ul>
        </section>

        <section id="integracoes" className="mt-10 scroll-mt-8">
          <h2 className="font-heading text-2xl">4. Integrações de terceiros, APIs e cookies</h2>
          <p className="mt-3 text-[var(--muted)]">
            Não vendemos seus dados pessoais. O compartilhamento ocorre estritamente com operadores e integrações
            técnicas necessárias ao funcionamento do serviço:
          </p>

          <div className="mt-4 space-y-4">
            <div className="card p-5">
              <h3 className="font-heading text-lg">Google Calendar (Google API Services User Data Policy)</h3>
              <p className="mt-2 text-sm text-[var(--muted)]">
                Quando a profissional administradora conecta sua conta Google, o sistema utiliza o escopo{" "}
                <code>https://www.googleapis.com/auth/calendar</code> exclusivamente para: (i) criar, atualizar ou
                cancelar eventos correspondentes às consultas agendadas no {branding.clinicName}; e (ii) ler intervalos
                ocupados na agenda externa para bloquear automaticamente horários indisponíveis.
              </p>
              <p className="mt-2 text-sm text-[var(--muted)]">
                <strong className="text-[var(--ink)]">Uso Limitado (Limited Use):</strong> o uso e a transferência de
                informações recebidas das APIs do Google por este aplicativo obedecem integralmente à{" "}
                <a
                  href="https://developers.google.com/terms/api-services-user-data-policy"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline text-[var(--ink)]"
                >
                  Política de Dados do Usuário dos Serviços de API do Google
                </a>
                , incluindo os requisitos de Uso Limitado. Os dados obtidos do Google Calendar não são vendidos, não são
                utilizados para exibição de anúncios e não são empregados para treinar modelos generalistas de
                inteligência artificial ou aprendizado de máquina. A conexão pode ser revogada a qualquer momento nas{" "}
                <a
                  href="https://myaccount.google.com/permissions"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline text-[var(--ink)]"
                >
                  permissões da Conta Google
                </a>
                .
              </p>
            </div>

            <div className="card p-5">
              <h3 className="font-heading text-lg">WhatsApp Business / Meta Cloud API</h3>
              <p className="mt-2 text-sm text-[var(--muted)]">
                Utilizamos a infraestrutura de mensageria do WhatsApp para envio de códigos de acesso (OTP), lembretes
                de consulta, avisos de lista de espera e atendimento assistido. Ao conversar pelo WhatsApp ou informar
                seu número no cadastro, as mensagens trafegam pela plataforma da Meta sujeitas também aos termos do
                WhatsApp.
              </p>
            </div>

            <div className="card p-5">
              <h3 className="font-heading text-lg">Inteligência Artificial Nutricional (com minimização de dados)</h3>
              <p className="mt-2 text-sm text-[var(--muted)]">
                Recursos de apoio clínico com IA (geração de rascunhos de cardápio, receitas, análise de fotos de
                refeições e leitura de laudos de bioimpedância) aplicam remoção prévia de identificadores pessoais diretos
                (como nome, e-mail e telefone) antes do envio ao provedor de IA, seguindo o princípio de minimização da
                LGPD. Toda prescrição final é revisada pela nutricionista.
              </p>
            </div>

            <div className="card p-5">
              <h3 className="font-heading text-lg">Balanças Smart Withings e Notificações Web Push (opcionais)</h3>
              <p className="mt-2 text-sm text-[var(--muted)]">
                Se você optar por conectar uma conta Withings na área do paciente, importamos apenas medições de peso e
                composição corporal para seu gráfico de evolução. Notificações Web Push só são enviadas mediante
                autorização explícita do seu navegador e podem ser desativadas a qualquer momento.
              </p>
            </div>

            <div className="card p-5">
              <h3 className="font-heading text-lg">Cookies, Analytics e Pixels (Consent Mode v2)</h3>
              <p className="mt-2 text-sm text-[var(--muted)]">
                {lgpd.consentText ||
                  "Utilizamos cookies essenciais para manter sua sessão autenticada com segurança. Tags opcionais de medição e anúncios (como Google Tag Manager, Google Analytics 4, Meta Pixel e Google Ads) só são ativadas quando configuradas pela clínica e conforme a sua escolha no banner de consentimento (Aceitar tudo, Só métricas ou Recusar)."}
              </p>
            </div>
          </div>
        </section>

        <section id="seguranca-retencao" className="mt-10 scroll-mt-8">
          <h2 className="font-heading text-2xl">5. Segurança da informação e prazo de retenção</h2>
          <p className="mt-3 text-[var(--muted)]">
            Adotamos medidas técnicas e administrativas para proteger seus dados contra acessos não autorizados, perda
            ou alteração, incluindo tráfego criptografado via HTTPS, controle de acesso restrito à nutricionista
            responsável, suporte à autenticação em dois fatores (2FA), limitação de taxa em endpoints sensíveis e
            cópias de segurança periódicas.
          </p>
          <p className="mt-3 text-[var(--muted)]">
            Seus dados são mantidos enquanto sua conta estiver ativa para prestação do acompanhamento nutricional ou
            pelo prazo necessário ao cumprimento de obrigações legais, regulatórias e de guarda de prontuário aplicáveis
            à prática profissional.
          </p>
        </section>

        <section id="exclusao-de-dados" className="mt-10 scroll-mt-8">
          <h2 className="font-heading text-2xl">6. Seus direitos (LGPD) e instruções de exclusão de dados</h2>
          <p className="mt-3 text-[var(--muted)]">
            Nos termos do Art. 18 da LGPD, você tem direito a confirmar a existência de tratamento, acessar, corrigir,
            portar/exportar, revogar consentimentos e solicitar a anonimização ou exclusão de seus dados pessoais.
          </p>
          <div className="card mt-4 space-y-3 p-5 text-sm text-[var(--muted)]">
            <p>
              <strong className="text-[var(--ink)]">Exportar seus dados:</strong> acesse sua conta em{" "}
              <Link href="/conta/dados" className="underline text-[var(--ink)]">
                Minha conta → Dados
              </Link>{" "}
              e clique em <strong>Exportar meus dados (JSON)</strong>.
            </p>
            <p>
              <strong className="text-[var(--ink)]">Excluir sua conta e dados diretamente:</strong> acesse{" "}
              <Link href="/conta/dados" className="underline text-[var(--ink)]">
                Minha conta → Dados
              </Link>{" "}
              e clique em <strong>Excluir minha conta (LGPD)</strong>. Sua sessão é encerrada imediatamente e seus
              identificadores pessoais (nome, e-mail e telefone) são anonimizados/removidos.
            </p>
            <p>
              <strong className="text-[var(--ink)]">Solicitação sem acesso à conta (incluindo dados via WhatsApp):</strong>{" "}
              caso não consiga acessar sua conta ou queira solicitar exclusão de conversas/dados recebidos pelo
              WhatsApp, entre em contato{" "}
              {lgpd.contactEmail ? (
                <>
                  pelo e-mail{" "}
                  <a href={`mailto:${lgpd.contactEmail}`} className="underline text-[var(--ink)]">
                    {lgpd.contactEmail}
                  </a>
                </>
              ) : (
                "pelos canais oficiais da clínica"
              )}
              {content.whatsappDisplay ? ` ou pelo WhatsApp ${content.whatsappDisplay}` : ""} informando o e-mail ou
              número cadastrado. Atenderemos sua solicitação dentro do prazo legal.
            </p>
          </div>
        </section>

        {customParagraphs.length > 0 && (
          <section id="disposicoes-adicionais" className="mt-10 scroll-mt-8">
            <h2 className="font-heading text-2xl">7. Disposições adicionais da clínica</h2>
            <div className="mt-3 space-y-3 text-sm text-[var(--muted)]">
              {customParagraphs.map((paragraph, idx) => (
                <p key={idx} className="whitespace-pre-line">
                  {paragraph}
                </p>
              ))}
            </div>
          </section>
        )}

        <footer className="mt-12 flex flex-wrap items-center justify-between gap-4 border-t border-[color-mix(in_oklab,var(--ink)_10%,transparent)] pt-6 text-sm text-[var(--muted)]">
          <span>{branding.clinicName}</span>
          <div className="flex flex-wrap gap-4">
            <LegalLink href={lgpd.termsUrl} fallback={DEFAULT_TERMS_PATH} className="underline hover:text-[var(--ink)]">
              Termos de Uso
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
