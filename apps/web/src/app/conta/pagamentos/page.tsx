import { PatientShell } from "@/components/patient-shell";
import { requirePatient } from "@/lib/session";
import { prisma, formatBRL, formatWhen } from "@apnutri/db";
import QRCode from "qrcode";
import { uploadProof } from "@/app/conta/pagamentos/actions";

export default async function PagamentosPage({ searchParams }: { searchParams: Promise<{ id?: string }> }) {
  const session = await requirePatient();
  const sp = await searchParams;
  const list = await prisma.appointment.findMany({
    where: { patientId: session.user.id },
    include: { type: true, proofs: true },
    orderBy: { start: "desc" },
    take: 12,
  });
  const current = list.find((a) => a.id === sp.id) || list.find((a) => a.paymentStatus !== "PAID" && a.pixPayload) || list[0];
  const qr = current?.pixPayload ? await QRCode.toDataURL(current.pixPayload, { margin: 1, width: 280 }) : null;

  return (
    <PatientShell>
      <h1 className="font-heading text-4xl">Pix</h1>
      {current?.pixPayload ? (
        <div className="card mt-6 p-6">
          <p className="font-medium">
            {current.type.name} · {formatWhen(current.start)} · {formatBRL(current.type.priceCents)}
          </p>
          <p className="mt-1 text-sm text-[var(--muted)]">Status: {current.paymentStatus}</p>
          {qr && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={qr} alt="QR Pix" className="mx-auto my-4 rounded-xl" />
          )}
          <textarea className="input font-mono text-xs" readOnly value={current.pixPayload} rows={4} />
          <form action={uploadProof} className="mt-4 grid gap-3" encType="multipart/form-data">
            <input type="hidden" name="appointmentId" value={current.id} />
            <input className="input" type="file" name="proof" accept="image/*,application/pdf" required />
            <button className="btn btn-primary">Enviar comprovante</button>
          </form>
        </div>
      ) : (
        <p className="mt-6 text-[var(--muted)]">Nenhum Pix pendente. A chave é configurada pela nutri no painel.</p>
      )}
    </PatientShell>
  );
}
