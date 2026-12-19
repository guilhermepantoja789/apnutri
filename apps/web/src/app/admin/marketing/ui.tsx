"use client";

import { useActionState } from "react";
import type { LgpdSettings, MarketingSettings } from "@/lib/settings";
import { saveMarketingAndLgpdSettings } from "@/app/admin/actions";
import { ActionFeedback, FormField, SubmitButton, type ActionState } from "@/components/admin/form-controls";
import { InlineNotice, SectionCard, StatusBadge } from "@/components/admin/ui";

export function MarketingFormClient({
  marketing,
  lgpd,
}: {
  marketing: MarketingSettings;
  lgpd: LgpdSettings;
}) {
  const [state, action] = useActionState<ActionState, FormData>(saveMarketingAndLgpdSettings, null);

  return (
    <form action={action} className="space-y-6">
      <ActionFeedback state={state} />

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
        title="LGPD & Banner de Consentimento"
        description="Texto apresentado no aviso de cookies e link para a política de privacidade."
      >
        <div className="space-y-4">
          <FormField label="URL da Política de Privacidade">
            <input className="input" name="privacyUrl" defaultValue={lgpd.privacyUrl || "/privacidade"} />
          </FormField>
          <FormField label="Texto do banner de consentimento">
            <textarea
              className="input min-h-24"
              name="consentText"
              defaultValue={lgpd.consentText}
              placeholder="Usamos cookies e tags de medição para melhorar o atendimento…"
            />
          </FormField>
        </div>
      </SectionCard>

      <div className="flex justify-end">
        <SubmitButton pendingLabel="Salvando configurações…">Salvar marketing e LGPD</SubmitButton>
      </div>
    </form>
  );
}
