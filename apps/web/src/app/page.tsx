import Link from "next/link";
import {
  CalendarCheck,
  UtensilsCrossed,
  BellRing,
  QrCode,
  ArrowRight,
  ChevronDown,
  MessageCircle,
  Smartphone,
} from "lucide-react";
import { prisma, formatBRL } from "@apnutri/db";
import { getSettings } from "@/lib/settings";
import { SiteHeader } from "@/components/site-header";
import { LegalLink } from "@/components/legal-link";
import { DEFAULT_PRIVACY_PATH, DEFAULT_TERMS_PATH, normalizePublicLegalUrl } from "@/lib/legal";
import { buildWhatsappUrl } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const { branding, content, lgpd } = await getSettings();
  const privacyLink = normalizePublicLegalUrl(lgpd.privacyUrl, DEFAULT_PRIVACY_PATH);
  const whatsappUrl = buildWhatsappUrl(content.whatsappDisplay, content.whatsappMessage, branding.clinicName);

  let types: { id: string; name: string; description: string | null; durationMin: number; priceCents: number }[] = [];
  try {
    types = await prisma.appointmentType.findMany({ where: { active: true }, orderBy: { sortOrder: "asc" } });
  } catch {
    types = [];
  }

  const services = content.services.length
    ? content.services
    : types.map((t) => ({
        title: t.name,
        description: t.description || `${t.durationMin} min · ${formatBRL(t.priceCents)}`,
      }));

  return (
    <div className="min-h-dvh flex flex-col">
      <SiteHeader />

      <main className="flex-1">
        {/* Hero */}
        <section className="mx-auto grid max-w-6xl gap-8 px-4 pt-8 pb-10 sm:px-6 md:grid-cols-2 md:items-center md:py-20">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[color-mix(in_oklab,var(--accent)_14%,transparent)] px-3 py-1 text-xs font-semibold uppercase tracking-wider text-[var(--accent)]">
              <Smartphone className="h-3.5 w-3.5" />
              {branding.tagline}
            </span>
            <h1 className="font-heading mt-4 text-4xl leading-[1.12] tracking-tight text-[var(--ink)] sm:text-5xl md:text-6xl">
              {content.heroTitle}
            </h1>
            <p className="mt-4 max-w-xl text-base leading-relaxed text-[var(--muted)] sm:text-lg">
              {content.heroSubtitle}
            </p>
            <div className="mt-7 flex flex-col gap-2.5 sm:flex-row sm:flex-wrap">
              <Link href="/cadastro" className="btn btn-primary w-full sm:w-auto">
                Agendar consulta
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link href="/entrar" className="btn btn-outline w-full sm:w-auto">
                Já tenho conta
              </Link>
              {whatsappUrl && (
                <a href={whatsappUrl} target="_blank" rel="noreferrer" className="btn btn-ghost w-full sm:w-auto">
                  <MessageCircle className="h-4 w-4" />
                  WhatsApp
                </a>
              )}
            </div>
          </div>

          <div className="card p-5 sm:p-7 space-y-4">
            <p className="font-heading text-2xl text-[var(--ink)]">Tudo no app e no WhatsApp</p>
            <ul className="space-y-3">
              {[
                {
                  icon: CalendarCheck,
                  title: "Agenda inteligente",
                  desc: "Agende, remarque ou entre na lista de espera em segundos.",
                },
                {
                  icon: UtensilsCrossed,
                  title: "Plano & diário no bolso",
                  desc: "Trocas de alimentos, receitas e lista de compras que funciona offline.",
                },
                {
                  icon: BellRing,
                  title: "Lembretes e acompanhamento",
                  desc: "Check-ins automáticos, evolução corporal e chat direto com a nutri.",
                },
                {
                  icon: QrCode,
                  title: "Pix sem fricção",
                  desc: "Copia e cola em um toque com envio de comprovante pelo app.",
                },
              ].map((feat) => {
                const Icon = feat.icon;
                return (
                  <li key={feat.title} className="flex items-start gap-3">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[color-mix(in_oklab,var(--brand)_12%,transparent)] text-[var(--brand)]">
                      <Icon className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[var(--ink)]">{feat.title}</p>
                      <p className="text-xs leading-relaxed text-[var(--muted)]">{feat.desc}</p>
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        </section>

        {/* Como funciona */}
        <section id="como-funciona" className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
          <h2 className="font-heading text-3xl text-[var(--ink)]">Como funciona</h2>
          <div className="mt-5 grid gap-3.5 md:grid-cols-3">
            {[
              { n: "1", t: "Crie sua conta", d: "Acesso rápido por e-mail ou código no WhatsApp." },
              { n: "2", t: "Escolha o horário", d: "Agenda sincronizada em tempo real com disponibilidade da nutri." },
              { n: "3", t: "Acompanhe no app", d: "Plano, diário, evolução, Pix e chat direto no seu celular." },
            ].map((s) => (
              <div key={s.n} className="card p-5 space-y-2.5">
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[var(--brand)] text-xs font-bold text-white">
                  {s.n}
                </span>
                <h3 className="font-heading text-xl text-[var(--ink)]">{s.t}</h3>
                <p className="text-sm leading-relaxed text-[var(--muted)]">{s.d}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Atendimento */}
        <section className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
          <h2 className="font-heading text-3xl text-[var(--ink)]">Atendimento</h2>
          <p className="mt-2.5 max-w-2xl text-sm leading-relaxed text-[var(--muted)] sm:text-base">{content.about}</p>
          <div className="mt-5 grid gap-3.5 md:grid-cols-3">
            {services.map((s) => (
              <div key={s.title} className="card p-5 space-y-1.5">
                <h3 className="font-heading text-xl text-[var(--ink)]">{s.title}</h3>
                <p className="text-sm leading-relaxed text-[var(--muted)]">{s.description}</p>
              </div>
            ))}
          </div>
        </section>

        {/* FAQ */}
        {content.faq.length > 0 && (
          <section className="mx-auto max-w-3xl px-4 py-10 sm:px-6 sm:py-14">
            <h2 className="font-heading text-3xl text-[var(--ink)]">Perguntas frequentes</h2>
            <div className="mt-5 space-y-3">
              {content.faq.map((f) => (
                <details key={f.q} className="card group p-4 sm:p-5">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-3 font-semibold text-sm text-[var(--ink)] sm:text-base">
                    <span>{f.q}</span>
                    <ChevronDown className="h-4 w-4 shrink-0 text-[var(--muted)] transition-transform group-open:rotate-180" />
                  </summary>
                  <p className="mt-3 text-sm leading-relaxed text-[var(--muted)]">{f.a}</p>
                </details>
              ))}
            </div>
          </section>
        )}
      </main>

      <footer className="border-t border-[color-mix(in_oklab,var(--ink)_8%,transparent)] bg-[var(--surface)]/50">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-8 pb-[calc(2rem+env(safe-area-inset-bottom,0px))] text-sm text-[var(--muted)] sm:px-6">
          <div className="flex items-center gap-2.5">
            {branding.logoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={branding.logoUrl} alt="" className="h-7 w-7 shrink-0 rounded-lg object-cover shadow-xs" />
            ) : null}
            <p className="font-medium text-[var(--ink)]">
              {branding.clinicName}
              {content.city ? <span className="font-normal text-[var(--muted)]"> · {content.city}</span> : ""}
            </p>
          </div>
          <nav aria-label="Links legais" className="flex flex-wrap items-center gap-4 text-xs sm:text-sm">
            <LegalLink href={lgpd.privacyUrl} fallback={DEFAULT_PRIVACY_PATH} className="underline hover:text-[var(--ink)]">
              Política de Privacidade
            </LegalLink>
            <LegalLink href={lgpd.termsUrl} fallback={DEFAULT_TERMS_PATH} className="underline hover:text-[var(--ink)]">
              Termos de Uso
            </LegalLink>
            {!privacyLink.isExternal && privacyLink.href === DEFAULT_PRIVACY_PATH && (
              <Link href="/privacidade#exclusao-de-dados" className="underline hover:text-[var(--ink)]">
                Exclusão de dados
              </Link>
            )}
          </nav>
        </div>
      </footer>
    </div>
  );
}
