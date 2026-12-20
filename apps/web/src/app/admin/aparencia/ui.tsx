"use client";

import { useActionState, useRef, useState } from "react";
import {
  Palette,
  FileText,
  Briefcase,
  HelpCircle,
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  RotateCcw,
  Upload,
  Loader2,
} from "lucide-react";
import type { Branding, SiteContent } from "@/lib/settings";
import { saveBrandingSettings, saveContentSettings } from "@/app/admin/actions";
import { ActionFeedback, FormField, SubmitButton, type ActionState } from "@/components/admin/form-controls";
import { EmptyState, SectionCard } from "@/components/admin/ui";

const DEFAULT_COLORS = {
  primaryColor: "#3F6B4B",
  accentColor: "#C4785A",
  bgColor: "#F6F1E7",
  surfaceColor: "#FFFCF7",
  textColor: "#1C2B24",
  mutedColor: "#5C6B63",
};

type TabKey = "branding" | "content" | "services" | "faq";

export function AparenciaFormClient({ branding, content }: { branding: Branding; content: SiteContent }) {
  const [tab, setTab] = useState<TabKey>("branding");
  const [brandingState, brandingAction] = useActionState<ActionState, FormData>(saveBrandingSettings, null);
  const [contentState, contentAction] = useActionState<ActionState, FormData>(saveContentSettings, null);

  const [colors, setColors] = useState({
    primaryColor: branding.primaryColor || DEFAULT_COLORS.primaryColor,
    accentColor: branding.accentColor || DEFAULT_COLORS.accentColor,
    bgColor: branding.bgColor || DEFAULT_COLORS.bgColor,
    surfaceColor: branding.surfaceColor || DEFAULT_COLORS.surfaceColor,
    textColor: branding.textColor || DEFAULT_COLORS.textColor,
    mutedColor: branding.mutedColor || DEFAULT_COLORS.mutedColor,
  });
  const [clinicName, setClinicName] = useState(branding.clinicName || "Apnutri");
  const [tagline, setTagline] = useState(branding.tagline || "");
  const [logoUrl, setLogoUrl] = useState(branding.logoUrl || "");
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [logoUploadError, setLogoUploadError] = useState<string | null>(null);
  const logoInputRef = useRef<HTMLInputElement | null>(null);

  async function handleLogoFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setLogoUploadError(null);
    setUploadingLogo(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/admin/branding/upload", { method: "POST", body: fd });
      const data = (await res.json()) as { url?: string; error?: string };
      if (!res.ok || !data.url) {
        setLogoUploadError(data.error || "Não foi possível enviar a logo.");
      } else {
        setLogoUrl(data.url);
      }
    } catch {
      setLogoUploadError("Falha de conexão ao enviar a logo.");
    } finally {
      setUploadingLogo(false);
      if (logoInputRef.current) logoInputRef.current.value = "";
    }
  }

  const [services, setServices] = useState<Array<{ title: string; description: string }>>(
    Array.isArray(content.services) ? content.services : [],
  );
  const [faq, setFaq] = useState<Array<{ q: string; a: string }>>(Array.isArray(content.faq) ? content.faq : []);

  function moveItem<T>(list: T[], idx: number, dir: -1 | 1): T[] {
    const next = idx + dir;
    if (next < 0 || next >= list.length) return list;
    const copy = [...list];
    [copy[idx], copy[next]] = [copy[next], copy[idx]];
    return copy;
  }

  return (
    <div className="space-y-6">
      {/* Tabs */}
      <div className="flex flex-wrap gap-2">
        {[
          { key: "branding", label: "Identidade & Cores", icon: Palette },
          { key: "content", label: "Textos & Contato", icon: FileText },
          { key: "services", label: `Serviços (${services.length})`, icon: Briefcase },
          { key: "faq", label: `FAQ (${faq.length})`, icon: HelpCircle },
        ].map((item) => {
          const Icon = item.icon;
          const active = tab === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => setTab(item.key as TabKey)}
              className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-semibold transition ${
                active
                  ? "bg-[var(--brand)] text-white shadow-sm"
                  : "border border-[color-mix(in_oklab,var(--ink)_10%,transparent)] bg-[var(--surface)] text-[var(--ink)] hover:bg-white"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {item.label}
            </button>
          );
        })}
      </div>

      {/* Tab 1: Branding & Colors */}
      {tab === "branding" && (
        <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
          <SectionCard
            title="Marca & Paleta de Cores"
            description="Alterações entram no ar imediatamente sem redeploy; o PWA herda nome e cor primária."
            actions={
              <button
                type="button"
                onClick={() => setColors(DEFAULT_COLORS)}
                className="btn btn-ghost btn-sm"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Restaurar cores padrão
              </button>
            }
          >
            <form action={brandingAction} className="space-y-5">
              <ActionFeedback state={brandingState} />

              <div className="grid gap-4 sm:grid-cols-2">
                <FormField label="Nome da clínica" required>
                  <input
                    className="input"
                    name="clinicName"
                    value={clinicName}
                    onChange={(e) => setClinicName(e.target.value)}
                    required
                  />
                </FormField>
                <FormField label="Slogan / Tagline">
                  <input
                    className="input"
                    name="tagline"
                    value={tagline}
                    onChange={(e) => setTagline(e.target.value)}
                    placeholder="Nutrição com acompanhamento de verdade"
                  />
                </FormField>
              </div>

              <div className="rounded-2xl border border-[color-mix(in_oklab,var(--ink)_10%,transparent)] bg-[var(--paper)]/45 p-4 space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold text-[var(--ink)]">Logo do App & Ícone do PWA</p>
                    <p className="text-[11px] text-[var(--muted)]">
                      Usada no cabeçalho, painel admin, área do paciente, favicon, Apple Touch Icon e ícone de instalação do PWA.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      ref={logoInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={handleLogoFileChange}
                      className="hidden"
                    />
                    <button
                      type="button"
                      disabled={uploadingLogo}
                      onClick={() => logoInputRef.current?.click()}
                      className="btn btn-outline btn-sm"
                    >
                      {uploadingLogo ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
                      {uploadingLogo ? "Enviando…" : "Enviar imagem"}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setLogoUploadError(null);
                        setLogoUrl("/brand/icon.png");
                      }}
                      className="btn btn-ghost btn-sm"
                    >
                      Ícone padrão
                    </button>
                    {logoUrl && (
                      <button
                        type="button"
                        onClick={() => {
                          setLogoUploadError(null);
                          setLogoUrl("");
                        }}
                        className="btn btn-outline btn-sm text-rose-700 hover:bg-rose-50"
                      >
                        Remover
                      </button>
                    )}
                  </div>
                </div>

                {logoUploadError && (
                  <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
                    {logoUploadError}
                  </p>
                )}

                <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
                  <div className="flex items-center gap-3 shrink-0">
                    <div className="flex flex-col items-center gap-1">
                      {logoUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={logoUrl}
                          alt="Prévia do ícone do app"
                          className="h-14 w-14 rounded-2xl border border-[color-mix(in_oklab,var(--ink)_10%,transparent)] bg-black object-cover shadow-sm"
                        />
                      ) : (
                        <div
                          className="flex h-14 w-14 items-center justify-center rounded-2xl text-lg font-bold text-white shadow-sm"
                          style={{ backgroundColor: colors.primaryColor }}
                        >
                          {(clinicName || "A").slice(0, 1).toUpperCase()}
                        </div>
                      )}
                      <span className="text-[10px] text-[var(--muted)]">App / iOS</span>
                    </div>
                    <div className="flex flex-col items-center gap-1">
                      {logoUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={logoUrl}
                          alt="Prévia circular PWA"
                          className="h-14 w-14 rounded-full border border-[color-mix(in_oklab,var(--ink)_10%,transparent)] bg-black object-cover shadow-sm"
                        />
                      ) : (
                        <div
                          className="flex h-14 w-14 items-center justify-center rounded-full text-lg font-bold text-white shadow-sm"
                          style={{ backgroundColor: colors.primaryColor }}
                        >
                          {(clinicName || "A").slice(0, 1).toUpperCase()}
                        </div>
                      )}
                      <span className="text-[10px] text-[var(--muted)]">Android</span>
                    </div>
                  </div>

                  <div className="min-w-0 flex-1 space-y-2">
                    <FormField
                      label="Caminho ou URL da Logo"
                      hint="Use o botão Enviar imagem acima ou informe um caminho (/brand/icon.png) ou link HTTPS."
                    >
                      <input
                        className="input text-sm"
                        name="logoUrl"
                        value={logoUrl}
                        onChange={(e) => setLogoUrl(e.target.value)}
                        placeholder="/brand/icon.png ou https://…"
                      />
                    </FormField>
                  </div>
                </div>
              </div>

              <FormField label="URL da imagem de capa (opcional)" hint="Imagem decorativa opcional para o topo do site.">
                <input
                  className="input"
                  name="heroImageUrl"
                  defaultValue={branding.heroImageUrl || ""}
                  placeholder="https://…"
                />
              </FormField>

              <div className="space-y-2">
                <p className="text-xs font-semibold text-[var(--ink)]">Cores do tema</p>
                <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3">
                  {(
                    [
                      ["primaryColor", "Cor primária"],
                      ["accentColor", "Cor de destaque"],
                      ["bgColor", "Fundo da página"],
                      ["surfaceColor", "Fundo dos cards"],
                      ["textColor", "Texto principal"],
                      ["mutedColor", "Texto secundário"],
                    ] as const
                  ).map(([field, label]) => (
                    <div
                      key={field}
                      className="rounded-xl border border-[color-mix(in_oklab,var(--ink)_10%,transparent)] bg-white p-2.5"
                    >
                      <p className="mb-1.5 text-[11px] font-medium text-[var(--muted)]">{label}</p>
                      <div className="flex items-center gap-2">
                        <input
                          type="color"
                          value={colors[field]}
                          onChange={(e) => setColors((prev) => ({ ...prev, [field]: e.target.value }))}
                          className="h-8 w-9 cursor-pointer rounded-lg border-0 bg-transparent p-0"
                        />
                        <input
                          className="input !py-1.5 font-mono text-xs"
                          name={field}
                          value={colors[field]}
                          onChange={(e) => setColors((prev) => ({ ...prev, [field]: e.target.value }))}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex justify-end pt-2">
                <SubmitButton pendingLabel="Salvando marca…">Salvar identidade visual</SubmitButton>
              </div>
            </form>
          </SectionCard>

          {/* Live visual preview */}
          <SectionCard title="Prévia ao vivo" description="Como a paleta aparece no site e no app.">
            <div
              className="rounded-2xl border p-5 transition-colors"
              style={{ backgroundColor: colors.bgColor, color: colors.textColor }}
            >
              <div
                className="rounded-xl border p-4 shadow-sm"
                style={{ backgroundColor: colors.surfaceColor }}
              >
                <div className="flex items-center gap-2.5">
                  {logoUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={logoUrl} alt="" className="h-10 w-10 shrink-0 rounded-xl object-cover shadow-sm" />
                  ) : (
                    <span
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-sm font-bold text-white shadow-sm"
                      style={{ backgroundColor: colors.primaryColor }}
                    >
                      {(clinicName || "A").slice(0, 1).toUpperCase()}
                    </span>
                  )}
                  <div className="min-w-0">
                    <span
                      className="inline-block rounded-full px-2 py-0.5 text-[10px] font-semibold text-white"
                      style={{ backgroundColor: colors.accentColor }}
                    >
                      Destaque
                    </span>
                    <h3 className="font-heading mt-0.5 truncate text-xl">{clinicName || "Apnutri"}</h3>
                  </div>
                </div>
                <p className="mt-2 text-xs" style={{ color: colors.mutedColor }}>
                  {tagline || "Nutrição com acompanhamento de verdade"}
                </p>
                <div className="mt-4 flex gap-2">
                  <span
                    className="rounded-full px-3.5 py-1.5 text-xs font-semibold text-white"
                    style={{ backgroundColor: colors.primaryColor }}
                  >
                    Agendar consulta
                  </span>
                </div>
              </div>
            </div>
          </SectionCard>
        </div>
      )}

      {/* Tab 2: Content & Contact */}
      {tab === "content" && (
        <SectionCard
          title="Textos da Página Inicial & Contato"
          description="Personalize a apresentação da clínica, endereço e canais exibidos aos visitantes."
        >
          <form action={contentAction} className="space-y-4">
            <input type="hidden" name="floatingWhatsappPresent" value="1" />
            <ActionFeedback state={contentState} />

            <FormField label="Título principal (Hero)">
              <input className="input" name="heroTitle" defaultValue={content.heroTitle} />
            </FormField>

            <FormField label="Subtítulo do Hero">
              <textarea className="input min-h-20" name="heroSubtitle" defaultValue={content.heroSubtitle} />
            </FormField>

            <FormField label="Sobre a nutricionista / clínica">
              <textarea className="input min-h-28" name="about" defaultValue={content.about} />
            </FormField>

            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label="Endereço">
                <input className="input" name="address" defaultValue={content.address} placeholder="Rua Exemplo, 123" />
              </FormField>
              <FormField label="Cidade / Estado">
                <input className="input" name="city" defaultValue={content.city} placeholder="São Paulo - SP" />
              </FormField>
              <FormField label="Instagram" hint="Sem @ ou URL completa">
                <input className="input" name="instagram" defaultValue={content.instagram} placeholder="@clinica" />
              </FormField>
              <FormField label="WhatsApp de exibição" hint="Apenas números com DDI (ex.: 5511999999999)">
                <input
                  className="input"
                  name="whatsappDisplay"
                  defaultValue={content.whatsappDisplay}
                  placeholder="5511999999999"
                />
              </FormField>
            </div>

            <FormField
              label="Mensagem padrão ao clicar no botão do WhatsApp"
              hint="Deixe em branco para usar a mensagem padrão automática com o nome da clínica."
            >
              <input
                className="input"
                name="whatsappMessage"
                defaultValue={content.whatsappMessage || ""}
                placeholder={`Olá! Vim pelo site da ${clinicName || "Apnutri"} e gostaria de atendimento.`}
              />
            </FormField>

            <label className="flex items-center gap-2.5 rounded-xl border border-[color-mix(in_oklab,var(--ink)_10%,transparent)] bg-[var(--paper)]/60 p-3.5 text-sm">
              <input
                type="checkbox"
                name="floatingWhatsapp"
                defaultChecked={content.floatingWhatsapp}
                className="h-4 w-4 accent-[var(--brand)]"
              />
              Exibir botão flutuante do WhatsApp no canto da tela
            </label>

            <div className="flex justify-end pt-2">
              <SubmitButton pendingLabel="Salvando conteúdo…">Salvar textos e contato</SubmitButton>
            </div>
          </form>
        </SectionCard>
      )}

      {/* Tab 3: Services */}
      {tab === "services" && (
        <SectionCard
          title="Serviços Destacados no Site"
          description="Blocos informativos exibidos na página inicial para apresentar sua metodologia."
          actions={
            <button
              type="button"
              onClick={() => setServices((prev) => [...prev, { title: "", description: "" }])}
              className="btn btn-ghost btn-sm"
            >
              <Plus className="h-4 w-4" />
              Adicionar serviço
            </button>
          }
        >
          <form action={contentAction} className="space-y-4">
            <input type="hidden" name="servicesJson" value={JSON.stringify(services)} />
            <ActionFeedback state={contentState} />

            {services.length === 0 ? (
              <EmptyState
                compact
                icon={<Briefcase className="h-5 w-5" />}
                title="Nenhum serviço destacado cadastrado"
                description="Adicione serviços para destacar seus diferenciais na página pública da clínica."
                action={
                  <button
                    type="button"
                    onClick={() => setServices([{ title: "Acompanhamento Individual", description: "" }])}
                    className="btn btn-primary btn-sm"
                  >
                    <Plus className="h-4 w-4" />
                    Criar primeiro serviço
                  </button>
                }
              />
            ) : (
              <div className="space-y-3">
                {services.map((srv, idx) => (
                  <div
                    key={idx}
                    className="rounded-2xl border border-[color-mix(in_oklab,var(--ink)_10%,transparent)] bg-[var(--paper)]/45 p-4 space-y-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[var(--muted)]">Serviço #{idx + 1}</span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setServices((prev) => moveItem(prev, idx, -1))}
                          disabled={idx === 0}
                          className="rounded-lg p-1.5 text-[var(--muted)] hover:bg-white disabled:opacity-30"
                          title="Subir"
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setServices((prev) => moveItem(prev, idx, 1))}
                          disabled={idx === services.length - 1}
                          className="rounded-lg p-1.5 text-[var(--muted)] hover:bg-white disabled:opacity-30"
                          title="Descer"
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setServices((prev) => prev.filter((_, i) => i !== idx))}
                          className="rounded-lg p-1.5 text-rose-600 hover:bg-rose-50"
                          title="Remover"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                    <input
                      className="input"
                      placeholder="Título do serviço"
                      value={srv.title}
                      onChange={(e) =>
                        setServices((prev) => prev.map((s, i) => (i === idx ? { ...s, title: e.target.value } : s)))
                      }
                    />
                    <textarea
                      className="input min-h-20"
                      placeholder="Descrição breve…"
                      value={srv.description}
                      onChange={(e) =>
                        setServices((prev) =>
                          prev.map((s, i) => (i === idx ? { ...s, description: e.target.value } : s)),
                        )
                      }
                    />
                  </div>
                ))}
              </div>
            )}

            <div className="flex justify-end pt-2">
              <SubmitButton pendingLabel="Salvando serviços…">Salvar serviços</SubmitButton>
            </div>
          </form>
        </SectionCard>
      )}

      {/* Tab 4: FAQ */}
      {tab === "faq" && (
        <SectionCard
          title="Perguntas Frequentes (FAQ)"
          description="Responda dúvidas comuns dos pacientes diretamente na página inicial."
          actions={
            <button
              type="button"
              onClick={() => setFaq((prev) => [...prev, { q: "", a: "" }])}
              className="btn btn-ghost btn-sm"
            >
              <Plus className="h-4 w-4" />
              Adicionar pergunta
            </button>
          }
        >
          <form action={contentAction} className="space-y-4">
            <input type="hidden" name="faqJson" value={JSON.stringify(faq)} />
            <ActionFeedback state={contentState} />

            {faq.length === 0 ? (
              <EmptyState
                compact
                icon={<HelpCircle className="h-5 w-5" />}
                title="Nenhuma pergunta cadastrada no FAQ"
                description="Adicione perguntas frequentes sobre consulta, pagamento, remarcação ou acompanhamento."
                action={
                  <button
                    type="button"
                    onClick={() => setFaq([{ q: "Como funciona a primeira consulta?", a: "" }])}
                    className="btn btn-primary btn-sm"
                  >
                    <Plus className="h-4 w-4" />
                    Criar primeira pergunta
                  </button>
                }
              />
            ) : (
              <div className="space-y-3">
                {faq.map((item, idx) => (
                  <div
                    key={idx}
                    className="rounded-2xl border border-[color-mix(in_oklab,var(--ink)_10%,transparent)] bg-[var(--paper)]/45 p-4 space-y-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[var(--muted)]">Pergunta #{idx + 1}</span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setFaq((prev) => moveItem(prev, idx, -1))}
                          disabled={idx === 0}
                          className="rounded-lg p-1.5 text-[var(--muted)] hover:bg-white disabled:opacity-30"
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setFaq((prev) => moveItem(prev, idx, 1))}
                          disabled={idx === faq.length - 1}
                          className="rounded-lg p-1.5 text-[var(--muted)] hover:bg-white disabled:opacity-30"
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setFaq((prev) => prev.filter((_, i) => i !== idx))}
                          className="rounded-lg p-1.5 text-rose-600 hover:bg-rose-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                    <input
                      className="input"
                      placeholder="Pergunta"
                      value={item.q}
                      onChange={(e) =>
                        setFaq((prev) => prev.map((f, i) => (i === idx ? { ...f, q: e.target.value } : f)))
                      }
                    />
                    <textarea
                      className="input min-h-20"
                      placeholder="Resposta…"
                      value={item.a}
                      onChange={(e) =>
                        setFaq((prev) => prev.map((f, i) => (i === idx ? { ...f, a: e.target.value } : f)))
                      }
                    />
                  </div>
                ))}
              </div>
            )}

            <div className="flex justify-end pt-2">
              <SubmitButton pendingLabel="Salvando FAQ…">Salvar FAQ</SubmitButton>
            </div>
          </form>
        </SectionCard>
      )}
    </div>
  );
}
