import Link from "next/link";
import { CalendarDays, Clock, CheckCircle2 } from "lucide-react";
import { PatientShell } from "@/components/patient-shell";
import { prisma, getAvailableSlots, formatBRL } from "@apnutri/db";
import { requirePatient } from "@/lib/session";
import { getSettings } from "@/lib/settings";
import { bookAppointment, joinWaitlist } from "@/app/conta/actions";

function parseDayPill(isoDate: string) {
  const [y, m, d] = isoDate.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  return {
    weekday: dt.toLocaleDateString("pt-BR", { weekday: "short" }).replace(".", ""),
    dayNum: String(d).padStart(2, "0"),
    month: dt.toLocaleDateString("pt-BR", { month: "short" }).replace(".", ""),
  };
}

function formatTimeOnly(date: Date) {
  return date.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
}

export default async function AgendaPage({
  searchParams,
}: {
  searchParams: Promise<{ tipo?: string; dia?: string }>;
}) {
  await requirePatient();
  const sp = await searchParams;
  const [types, settings] = await Promise.all([
    prisma.appointmentType.findMany({ where: { active: true }, orderBy: { sortOrder: "asc" } }),
    getSettings(),
  ]);
  const pixEnabled = Boolean(settings.pix.enabled && settings.pix.key);
  const type = types.find((t) => t.id === sp.tipo) || types[0];
  const slots = type ? await getAvailableSlots({ typeId: type.id, from: new Date(), days: 14 }) : [];
  const days = [...new Set(slots.map((s) => s.label.slice(0, 10)))];
  const day = sp.dia && days.includes(sp.dia) ? sp.dia : days[0];
  const daySlots = slots.filter((s) => s.label.startsWith(day || ""));

  return (
    <PatientShell>
      <div className="space-y-5">
        <div className="hidden md:block">
          <h1 className="font-heading text-4xl">Agendar Consulta</h1>
          <p className="mt-1 text-sm text-[var(--muted)]">
            Solicite gratuitamente o horário desejado. Ao concluir, você poderá confirmar e já reservar a vaga com pagamento antecipado via Pix.
          </p>
        </div>

        {/* Step 1: Consultation Type */}
        <section className="space-y-2.5">
          <p className="text-xs font-bold uppercase tracking-wider text-[var(--muted)]">1. Tipo de atendimento</p>
          <div className="grid gap-2.5 sm:grid-cols-2">
            {types.map((t) => {
              const selected = t.id === type?.id;
              return (
                <Link
                  key={t.id}
                  href={`/conta/agenda?tipo=${t.id}`}
                  className={`card card-interactive flex items-center justify-between gap-3 p-4 ${
                    selected
                      ? "!border-[var(--brand)] !bg-[color-mix(in_oklab,var(--brand)_8%,var(--surface))] ring-1 ring-[var(--brand)]"
                      : ""
                  }`}
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-sm text-[var(--ink)]">{t.name}</p>
                    <p className="mt-0.5 text-xs text-[var(--muted)]">
                      {t.durationMin} min · <strong className="text-[var(--ink)]">{formatBRL(t.priceCents)}</strong>
                    </p>
                  </div>
                  {selected && <CheckCircle2 className="h-5 w-5 shrink-0 text-[var(--brand)]" />}
                </Link>
              );
            })}
          </div>
        </section>

        {days.length === 0 ? (
          <form action={joinWaitlist} className="card p-6 text-center space-y-3">
            <input type="hidden" name="typeId" value={type?.id || ""} />
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[color-mix(in_oklab,var(--accent)_14%,transparent)] text-[var(--accent)]">
              <CalendarDays className="h-6 w-6" />
            </div>
            <h2 className="font-heading text-2xl">Sem vagas nos próximos 14 dias</h2>
            <p className="mx-auto max-w-sm text-sm text-[var(--muted)]">
              Entre na lista de espera e avisaremos automaticamente assim que surgir um horário disponível.
            </p>
            <button className="btn btn-primary">Entrar na lista de espera</button>
          </form>
        ) : (
          <>
            {/* Step 2: Day Selector */}
            <section className="space-y-2.5">
              <p className="text-xs font-bold uppercase tracking-wider text-[var(--muted)]">2. Escolha o dia</p>
              <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1 snap-x snap-mandatory">
                {days.map((d) => {
                  const pill = parseDayPill(d);
                  const selected = d === day;
                  return (
                    <Link
                      key={d}
                      href={`/conta/agenda?tipo=${type.id}&dia=${d}`}
                      className={`snap-start flex min-w-[68px] shrink-0 flex-col items-center justify-center rounded-2xl border px-3 py-2.5 text-center transition active:scale-95 ${
                        selected
                          ? "border-[var(--brand)] bg-[var(--brand)] text-white shadow-sm"
                          : "border-[color-mix(in_oklab,var(--ink)_10%,transparent)] bg-[var(--surface)] text-[var(--ink)]"
                      }`}
                    >
                      <span className={`text-[10px] font-semibold uppercase ${selected ? "text-white/80" : "text-[var(--muted)]"}`}>
                        {pill.weekday}
                      </span>
                      <span className="font-heading text-xl leading-tight">{pill.dayNum}</span>
                      <span className={`text-[10px] uppercase ${selected ? "text-white/85" : "text-[var(--muted)]"}`}>
                        {pill.month}
                      </span>
                    </Link>
                  );
                })}
              </div>
            </section>

            {/* Step 3: Time Slots */}
            <section className="space-y-2.5">
              <p className="text-xs font-bold uppercase tracking-wider text-[var(--muted)]">
                3. Horários disponíveis ({daySlots.length})
              </p>
              {pixEnabled && type && type.priceCents > 0 && (
                <p className="rounded-2xl border border-[color-mix(in_oklab,var(--brand)_22%,transparent)] bg-[color-mix(in_oklab,var(--brand)_7%,var(--surface))] px-4 py-2.5 text-xs text-[var(--ink)]">
                  A solicitação é <strong>gratuita</strong> e não bloqueia o horário. Ao concluir, você poderá confirmar e já reservar a vaga enviando o comprovante Pix.
                </p>
              )}
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4">
                {daySlots.map((s) => (
                  <form key={s.start.toISOString()} action={bookAppointment}>
                    <input type="hidden" name="typeId" value={type.id} />
                    <input type="hidden" name="start" value={s.start.toISOString()} />
                    <button
                      type="submit"
                      className="card card-interactive flex w-full flex-col items-center justify-center gap-1 p-3.5 text-center hover:border-[var(--brand)]"
                    >
                      <span className="inline-flex items-center gap-1.5 font-heading text-xl text-[var(--ink)]">
                        <Clock className="h-4 w-4 text-[var(--brand)]" />
                        {formatTimeOnly(s.start)}
                      </span>
                      <span className="text-[11px] font-semibold text-[var(--brand)]">
                        {type.priceCents > 0 ? "Solicitar" : "Agendar"}
                      </span>
                    </button>
                  </form>
                ))}
              </div>
            </section>
          </>
        )}
      </div>
    </PatientShell>
  );
}
