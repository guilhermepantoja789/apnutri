import Link from "next/link";
import { prisma } from "@apnutri/db";
import { formatBRL } from "@apnutri/db";
import { getSettings } from "@/lib/settings";
import { SiteHeader } from "@/components/site-header";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const { branding, content } = await getSettings();
  let types: { id: string; name: string; description: string | null; durationMin: number; priceCents: number }[] = [];
  try {
    types = await prisma.appointmentType.findMany({ where: { active: true }, orderBy: { sortOrder: "asc" } });
  } catch {
    types = [];
  }
  const services = content.services.length
    ? content.services
    : types.map((t) => ({ title: t.name, description: t.description || `${t.durationMin} min · ${formatBRL(t.priceCents)}` }));

  return (
    <div>
      <SiteHeader />
      <section className="mx-auto grid max-w-6xl gap-10 px-5 py-10 md:grid-cols-2 md:items-center md:py-20">
        <div>
          <p className="mb-3 text-sm uppercase tracking-[0.2em] text-[var(--accent)]">{branding.tagline}</p>
          <h1 className="font-heading text-4xl leading-tight md:text-6xl">{content.heroTitle}</h1>
          <p className="mt-5 max-w-xl text-lg text-[var(--muted)]">{content.heroSubtitle}</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/cadastro" className="btn btn-primary">
              Agendar consulta
            </Link>
            <Link href="/entrar" className="btn btn-ghost">
              Já tenho conta
            </Link>
          </div>
        </div>
        <div className="card p-8">
          <p className="font-heading text-2xl">No site e no WhatsApp</p>
          <ul className="mt-4 space-y-3 text-[var(--muted)]">
            <li>Agendar, remarcar e lista de espera</li>
            <li>Anamnese e plano alimentar na palma da mão</li>
            <li>Lembretes e follow-up automático</li>
            <li>Pix com QR e conferência do comprovante</li>
          </ul>
        </div>
      </section>

      <section id="como-funciona" className="mx-auto max-w-6xl px-5 py-12">
        <h2 className="font-heading text-3xl">Como funciona</h2>
        <div className="mt-6 grid gap-4 md:grid-cols-3">
          {[
            { t: "1. Crie sua conta", d: "E-mail ou código no WhatsApp. Sem conta, não dá para agendar." },
            { t: "2. Escolha o horário", d: "A agenda respeita bloqueios e o Google Calendar da nutri." },
            { t: "3. Acompanhe", d: "Plano, anamnese, Pix e chat no app instalável (PWA)." },
          ].map((s) => (
            <div key={s.t} className="card p-6">
              <h3 className="font-heading text-xl">{s.t}</h3>
              <p className="mt-2 text-[var(--muted)]">{s.d}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-5 py-12">
        <h2 className="font-heading text-3xl">Atendimento</h2>
        <p className="mt-3 max-w-2xl text-[var(--muted)]">{content.about}</p>
        <div className="mt-6 grid gap-4 md:grid-cols-3">
          {services.map((s) => (
            <div key={s.title} className="card p-6">
              <h3 className="font-heading text-xl">{s.title}</h3>
              <p className="mt-2 text-[var(--muted)]">{s.description}</p>
            </div>
          ))}
        </div>
      </section>

      {content.faq.length > 0 && (
        <section className="mx-auto max-w-3xl px-5 py-12">
          <h2 className="font-heading text-3xl">Perguntas frequentes</h2>
          <div className="mt-6 space-y-4">
            {content.faq.map((f) => (
              <details key={f.q} className="card p-5">
                <summary className="cursor-pointer font-medium">{f.q}</summary>
                <p className="mt-2 text-[var(--muted)]">{f.a}</p>
              </details>
            ))}
          </div>
        </section>
      )}

      <footer className="mx-auto max-w-6xl px-5 py-10 text-sm text-[var(--muted)]">
        <p>
          {branding.clinicName}
          {content.city ? ` · ${content.city}` : ""}
        </p>
        <Link href="/privacidade" className="underline">
          Privacidade e LGPD
        </Link>
      </footer>
    </div>
  );
}
