"use client";

import { useActionState, useState } from "react";
import { Copy, Check, QrCode } from "lucide-react";
import type { PixSettings } from "@/lib/settings";
import { savePixSettings } from "@/app/admin/actions";
import { ActionFeedback, FormField, SubmitButton, type ActionState } from "@/components/admin/form-controls";
import { EmptyState, SectionCard, StatusBadge } from "@/components/admin/ui";

export function PixFormClient({
  pix,
  qrDataUrl,
  samplePayload,
}: {
  pix: PixSettings;
  qrDataUrl: string | null;
  samplePayload: string;
}) {
  const [state, action] = useActionState<ActionState, FormData>(savePixSettings, null);
  const [merchantName, setMerchantName] = useState(pix.merchantName || "APNUTRI");
  const [merchantCity, setMerchantCity] = useState(pix.merchantCity || "SAO PAULO");
  const [copied, setCopied] = useState(false);

  async function copyPayload() {
    if (!samplePayload) return;
    await navigator.clipboard.writeText(samplePayload);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
      <SectionCard
        title="Dados da Chave Pix"
        description="O sistema gera automaticamente o código EMV e QR Code nas consultas; a confirmação de pagamento é feita na Agenda."
        actions={
          <StatusBadge tone={pix.enabled && pix.key ? "success" : "warning"} dot>
            {pix.enabled && pix.key ? "Ativo" : "Desativado"}
          </StatusBadge>
        }
      >
        <form action={action} className="space-y-4">
          <ActionFeedback state={state} />

          <label className="flex items-center justify-between gap-3 rounded-xl border border-[color-mix(in_oklab,var(--ink)_10%,transparent)] bg-[var(--paper)]/60 p-3.5">
            <div>
              <p className="text-sm font-semibold">Habilitar cobrança via Pix no agendamento</p>
              <p className="text-xs text-[var(--muted)]">
                Quando ativo, o paciente recebe o QR Code e pode anexar o comprovante pelo site ou WhatsApp.
              </p>
            </div>
            <input type="checkbox" name="enabled" defaultChecked={pix.enabled} className="h-4 w-4 accent-[var(--brand)]" />
          </label>

          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Tipo de chave" required>
              <select name="keyType" className="input" defaultValue={pix.keyType || "aleatoria"}>
                <option value="aleatoria">Chave aleatória (EVP)</option>
                <option value="cpf">CPF</option>
                <option value="cnpj">CNPJ</option>
                <option value="email">E-mail</option>
                <option value="telefone">Telefone (+55...)</option>
              </select>
            </FormField>

            <FormField label="Chave Pix" hint="Ex.: email@clinica.com, +5511999999999 ou UUID">
              <input className="input" name="key" defaultValue={pix.key} placeholder="Informe sua chave Pix" />
            </FormField>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <FormField
              label="Nome do recebedor"
              hint={`${merchantName.length}/25 caracteres (sem acentos, padrão Banco Central)`}
            >
              <input
                className="input"
                name="merchantName"
                maxLength={25}
                value={merchantName}
                onChange={(e) => setMerchantName(e.target.value)}
                placeholder="APNUTRI"
              />
            </FormField>

            <FormField
              label="Cidade do recebedor"
              hint={`${merchantCity.length}/15 caracteres (sem acentos)`}
            >
              <input
                className="input"
                name="merchantCity"
                maxLength={15}
                value={merchantCity}
                onChange={(e) => setMerchantCity(e.target.value)}
                placeholder="SAO PAULO"
              />
            </FormField>
          </div>

          <div className="flex justify-end pt-2">
            <SubmitButton pendingLabel="Salvando Pix…">Salvar configurações de Pix</SubmitButton>
          </div>
        </form>
      </SectionCard>

      <SectionCard title="Prévia do QR Code" description="Teste de cobrança simbólica de R$ 1,00.">
        {qrDataUrl ? (
          <div className="flex flex-col items-center space-y-4">
            <div className="rounded-2xl border border-[color-mix(in_oklab,var(--ink)_10%,transparent)] bg-white p-4 shadow-sm">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={qrDataUrl} alt="QR Code Pix de teste" className="h-52 w-52" />
            </div>
            <div className="w-full space-y-2">
              <p className="text-xs font-semibold text-[var(--muted)]">Pix Copia e Cola (teste)</p>
              <div className="rounded-xl bg-[var(--paper)] p-2.5 font-mono text-[11px] break-all text-[var(--ink)]">
                {samplePayload}
              </div>
              <button type="button" onClick={copyPayload} className="btn btn-ghost btn-sm w-full">
                {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? "Código copiado!" : "Copiar código Pix"}
              </button>
            </div>
          </div>
        ) : (
          <EmptyState
            compact
            icon={<QrCode className="h-5 w-5" />}
            title="QR Code indisponível"
            description="Preencha a chave Pix ao lado e salve para visualizar o QR Code de teste em tempo real."
          />
        )}
      </SectionCard>
    </div>
  );
}
