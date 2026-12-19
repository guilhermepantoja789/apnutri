import { PatientShell } from "@/components/patient-shell";
import { prisma, getAvailableSlots, formatBRL, formatWhen } from "@apnutri/db";
import { requirePatient } from "@/lib/session";
import { bookAppointment, joinWaitlist } from "@/app/conta/actions";

export default async function AgendaPage({
  searchParams,
}: {
  searchParams: Promise<{ tipo?: string; dia?: string }>;
}) {
  await requirePatient();
  const sp = await searchParams;
  const types = await prisma.appointmentType.findMany({ where: { active: true }, orderBy: { sortOrder: "asc" } });
  const type = types.find((t) => t.id === sp.tipo) || types[0];
  const slots = type ? await getAvailableSlots({ typeId: type.id, from: new Date(), days: 14 }) : [];
  const days = [...new Set(slots.map((s) => s.label.slice(0, 10)))];
  const day = sp.dia && days.includes(sp.dia) ? sp.dia : days[0];
  const daySlots = slots.filter((s) => s.label.startsWith(day || ""));

  return (
    <PatientShell>
      <h1 className="font-heading text-4xl">Agendar</h1>
      <div className="mt-6 flex flex-wrap gap-2">
        {types.map((t) => (
          <a key={t.id} href={`/conta/agenda?tipo=${t.id}`} className={`btn ${t.id === type?.id ? "btn-primary" : "btn-ghost"}`}>
            {t.name} · {formatBRL(t.priceCents)}
          </a>
        ))}
      </div>
      {days.length === 0 ? (
        <form action={joinWaitlist} className="card mt-6 p-6">
          <input type="hidden" name="typeId" value={type?.id || ""} />
          <p>Não há vagas nos próximos 14 dias.</p>
          <button className="btn btn-primary mt-4">Entrar na lista de espera</button>
        </form>
      ) : (
        <>
          <div className="mt-6 flex flex-wrap gap-2">
            {days.map((d) => (
              <a key={d} href={`/conta/agenda?tipo=${type.id}&dia=${d}`} className={`btn ${d === day ? "btn-primary" : "btn-ghost"} text-sm`}>
                {d}
              </a>
            ))}
          </div>
          <div className="mt-6 grid gap-3 sm:grid-cols-2">
            {daySlots.map((s) => (
              <form key={s.start.toISOString()} action={bookAppointment} className="card p-4">
                <input type="hidden" name="typeId" value={type.id} />
                <input type="hidden" name="start" value={s.start.toISOString()} />
                <p className="font-medium">{formatWhen(s.start)}</p>
                <button className="btn btn-primary mt-3 w-full">Reservar</button>
              </form>
            ))}
          </div>
        </>
      )}
    </PatientShell>
  );
}
