"use client";

import { useActionState, useState } from "react";
import { Check, Copy, ExternalLink } from "lucide-react";
import type { LgpdSettings, MarketingSettings } from "@/lib/settings";
import { saveMarketingAndLgpdSettings } from "@/app/admin/actions";
import { ActionFeedback, FormField, SubmitButton, type ActionState } from "@/components/admin/form-controls";
import { InlineNotice, SectionCard, StatusBadge } from "@/components/admin/ui";

type PublicLinksInfo = {
  privacyUrl: string;
  termsUrl: string;
  deletionUrl: string | null;
  privacyHref: string;
  termsHref: string;
  isHttpsPublic: boolean;
};

function CopyUrlRow({ label, url, openHref }: { label: string; url: string; openHref: string }) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard API unavailable
    }
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[color-mix(in_oklab,var(--ink)_10%,transparent)] bg-white px-3.5 py-2.5 text-xs">
      <div className="min-w-0">
        <p className="font-semibold text-[var(--ink)]">{label}</p>
        <p className="truncate font-mono text-[var(--muted)]">{url}</p>
      </div>
      <div className="flex items-center gap-1.5 shrink-0">
        <button type="button" className="btn btn-ghost btn-sm" onClick={handleCopy}>
          {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
          {copied ? "Copiado" : "Copiar"}
        </button>
        <a href={openHref} target="_blank" rel="noopener noreferrer" className="btn btn-ghost btn-sm">
          <ExternalLink className="h-3.5 w-3.5" />
          Abrir
        </a>
      </div>
    </div>
  );
}

export function MarketingFormClient({
  marketing,
  lgpd,
  publicLinks,
}: {
  marketing: MarketingSettings;
  lgpd: LgpdSettings;
  publicLinks: PublicLinksInfo;
}) {
  const [state, action] = useActionState<ActionState, FormData>(saveMarketingAndLgpdSettings, null);

  return (
    <form action={action} className="space-y-6">
      <ActionFeedback state={state} />

      <SectionCard
        title="Links públicos (Google OAuth, Meta / WhatsApp e LGPD)"
        description="Use estes endereços públicos na Tela de permissão OAuth (Google Auth Platform) e no painel Meta for Developers."
        actions={
          <StatusBadge tone={publicLinks.isHttpsPublic ? "success" : "warning"} dot>
            {publicLinks.isHttpsPublic ? "HTTPS público" : "Defina APP_URL HTTPS"}
          </StatusBadge>
        }
      >
        <div className="space-y-3">
          <CopyUrlRow
            label="Política de Privacidade pública"
            url={publicLinks.privacyUrl}
            openHref={publicLinks.privacyHref}
          />
          <CopyUrlRow label="Termos de Uso públicos" url={publicLinks.termsUrl} openHref={publicLinks.termsHref} />
          {publicLinks.deletionUrl && (
            <CopyUrlRow
              label="Instruções de exclusão de dados (Meta / LGPD)"
              url={publicLinks.deletionUrl}
              openHref="/privacidade#exclusao-de-dados"
            />
          )}
          {!publicLinks.isHttpsPublic && (
            <InlineNotice tone="warning" title="Domínio HTTPS público pendente">
              Configure <code>APP_URL</code> com um domínio público <code>https://</code> no arquivo <code>.env</code>{" "}
              (ou informe uma URL externa <code>https://</code> abaixo) para atender à validação do Google OAuth e da
              Meta.
            </InlineNotice>
          )}
        </div>
      </SectionCard>

      <InlineNotice tone="info" title="Disparo sob demanda + Consent Mode v2">
        Tags sem ID preenchido não são carregadas. Quando preenchidas, o banner de consentimento controla analytics e
        anúncios automaticamente para os eventos <code>page_view</code>, <code>sign_up</code>, <code>schedule</code>,{" "}
        <code>purchase</code> e <code>generate_lead</code>.
      </InlineNotice>

      <div className="grid gap-6 lg:grid-cols-2">
        <SectionCard
          title="Google Tag Manager & Analytics 4"
          description="Rastreamento de tráfego, funil de agendamento e conversões."
          actions={
            <StatusBadge tone={marketing.gtmId || marketing.ga4Id ? "success" : "neutral"} dot>
              {marketing.gtmId || marketing.ga4Id ? "Ativo" : "Inativo"}
            </StatusBadge>
          }
        >
          <div className="space-y-4">
            <FormField label="Google Tag Manager (GTM ID)" hint="Formato esperado: GTM-XXXXXXX">
              <input className="input font-mono text-sm" name="gtmId" defaultValue={marketing.gtmId} placeholder="GTM-XXXXXXX" />
            </FormField>
            <FormField label="Google Analytics 4 (Measurement ID)" hint="Formato esperado: G-XXXXXXXXXX">
              <input className="input font-mono text-sm" name="ga4Id" defaultValue={marketing.ga4Id} placeholder="G-XXXXXXXXXX" />
            </FormField>
          </div>
        </SectionCard>

        <SectionCard
          title="Meta Pixel (Facebook / Instagram Ads)"
          description="Eventos de cadastro, agendamento e lead para campanhas Meta."
          actions={
            <StatusBadge tone={marketing.metaPixelId ? "success" : "neutral"} dot>
              {marketing.metaPixelId ? "Ativo" : "Inativo"}
            </StatusBadge>
          }
        >
          <FormField label="Meta Pixel ID" hint="Apenas números (ex.: 123456789012345)">
            <input
              className="input font-mono text-sm"
              name="metaPixelId"
              defaultValue={marketing.metaPixelId}
              placeholder="123456789012345"
            />
          </FormField>
        </SectionCard>
      </div>

      <SectionCard
        title="Google Ads & Conversões"
        description="Opcional — configure apenas quando estiver rodando campanhas no Google Ads."
        actions={
          <StatusBadge tone={marketing.googleAdsId ? "success" : "neutral"} dot>
            {marketing.googleAdsId ? "Ativo" : "Inativo"}
          </StatusBadge>
        }
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label="Google Ads Conversion ID" hint="Formato: AW-XXXXXXXXX">
            <input
              className="input font-mono text-sm"
              name="googleAdsId"
              defaultValue={marketing.googleAdsId}
              placeholder="AW-123456789"
            />
          </FormField>
          <FormField label="Label de Agendamento (schedule)">
            <input
              className="input font-mono text-sm"
              name="googleAdsScheduleLabel"
              defaultValue={marketing.googleAdsScheduleLabel}
              placeholder="AbCdEfGhIjKlMn"
            />
          </FormField>
          <FormField label="Label de Cadastro (sign_up)">
            <input
              className="input font-mono text-sm"
              name="googleAdsSignupLabel"
              defaultValue={marketing.googleAdsSignupLabel}
              placeholder="OpQrStUvWxYz"
            />
          </FormField>
          <FormField label="Label de Pagamento (purchase)">
            <input
              className="input font-mono text-sm"
              name="googleAdsPurchaseLabel"
              defaultValue={marketing.googleAdsPurchaseLabel}
              placeholder="123456AbCdEf"
            />
          </FormField>
        </div>
      </SectionCard>

      <SectionCard
        title="LGPD, Política de Privacidade & Termos de Uso"
        description="Configure as URLs públicas exibidas aos usuários, os dados do controlador/encarregado e cláusulas adicionais."
      >
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField
              label="URL da Política de Privacidade"
              hint="Mantenha /privacidade para usar a página nativa ou informe uma URL pública https://..."
            >
              <input
                className="input font-mono text-sm"
                name="privacyUrl"
                defaultValue={lgpd.privacyUrl || "/privacidade"}
                placeholder="/privacidade"
              />
            </FormField>
            <FormField
              label="URL dos Termos de Uso"
              hint="Mantenha /termos para usar a página nativa ou informe uma URL pública https://..."
            >
              <input
                className="input font-mono text-sm"
                name="termsUrl"
                defaultValue={lgpd.termsUrl || "/termos"}
                placeholder="/termos"
              />
            </FormField>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <FormField
              label="Responsável / Razão Social"
              hint="Exibido como controlador de dados em /privacidade e /termos."
            >
              <input
                className="input"
                name="controllerName"
                defaultValue={lgpd.controllerName || ""}
                placeholder="Ex.: Dra. Ana Paula Silva"
              />
            </FormField>
            <FormField label="CRN / CNPJ (opcional)" hint="Identificação profissional ou empresarial.">
              <input
                className="input"
                name="controllerDocument"
                defaultValue={lgpd.controllerDocument || ""}
                placeholder="Ex.: CRN-3 12345 / CNPJ 00.000.000/0001-00"
              />
            </FormField>
            <FormField
              label="E-mail de contato LGPD / Encarregado"
              hint="Canal exibido para solicitações de privacidade e exclusão."
            >
              <input
                className="input"
                type="email"
                name="contactEmail"
                defaultValue={lgpd.contactEmail || ""}
                placeholder="privacidade@seudominio.com"
              />
            </FormField>
          </div>

          <FormField label="Texto do banner de consentimento de cookies">
            <textarea
              className="input min-h-24"
              name="consentText"
              defaultValue={lgpd.consentText}
              placeholder="Usamos cookies e tags de medição para melhorar o atendimento…"
            />
          </FormField>

          <div className="grid gap-4 sm:grid-cols-2">
            <FormField
              label="Cláusulas adicionais — Política de Privacidade (opcional)"
              hint="Parágrafos extras exibidos ao final de /privacidade (separe parágrafos com linha em branco)."
            >
              <textarea
                className="input min-h-28"
                name="privacyCustomText"
                defaultValue={lgpd.privacyCustomText || ""}
                placeholder="Informações específicas da sua clínica, prazos adicionais, convênios…"
              />
            </FormField>
            <FormField
              label="Cláusulas adicionais — Termos de Uso (opcional)"
              hint="Parágrafos extras exibidos em /termos (ex.: política de remarcação e faltas)."
            >
              <textarea
                className="input min-h-28"
                name="termsCustomText"
                defaultValue={lgpd.termsCustomText || ""}
                placeholder="Ex.: Remarcações devem ser solicitadas com pelo menos 24h de antecedência…"
              />
            </FormField>
          </div>
        </div>
      </SectionCard>

      <div className="flex justify-end">
        <SubmitButton pendingLabel="Salvando configurações…">Salvar marketing e LGPD</SubmitButton>
      </div>
    </form>
  );
}
