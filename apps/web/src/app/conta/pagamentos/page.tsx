import Link from "next/link";
import { QrCode, Upload, CheckCircle2 } from "lucide-react";
import { PatientShell } from "@/components/patient-shell";
import { StatusBadge } from "@/components/admin/ui";
import { PAYMENT_STATUS_META, getStatusMeta } from "@/lib/admin-labels";
import { requirePatient } from "@/lib/session";
import { prisma, formatBRL, formatWhen } from "@apnutri/db";
import QRCode from "qrcode";
import { uploadProof } from "@/app/conta/pagamentos/actions";
import { PixCopyBox } from "./pix-copy-box";

export default async function PagamentosPage({ searchParams }: { searchParams: Promise<{ id?: string }> }) {
  const session = await requirePatient();
  const sp = await searchParams;
  const list = await prisma.appointment.findMany({
    where: { patientId: session.user.id },
    include: { type: true, proofs: true },
    orderBy: { start: "desc" },
    take: 12,
  });
  const current =
    list.find((a) => a.id === sp.id) ||
    list.find((a) => a.paymentStatus !== "PAID" && a.status !== "CANCELLED" && a.pixPayload) ||
    list[0];
  const qr = current?.pixPayload ? await QRCode.toDataURL(current.pixPayload, { margin: 1, width: 260 }) : null;
  const payMeta = current ? getStatusMeta(PAYMENT_STATUS_META, current.paymentStatus) : null;

  return (
    <PatientShell>
      <div className="space-y-4">
        <div className="hidden md:block">
          <h1 className="font-heading text-4xl">Pagamentos Pix</h1>
          <p className="mt-1 text-sm text-[var(--muted)]">
            Copie o código Pix ou escaneie o QR Code e envie seu comprovante para conferência.
          </p>
        </div>

        {current?.pixPayload ? (
          <div className="card p-5 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[color-mix(in_oklab,var(--ink)_7%,transparent)] pb-4">
              <div>
                <p className="font-heading text-xl text-[var(--ink)]">{current.type.name}</p>
                <p className="text-xs text-[var(--muted)]">{formatWhen(current.start)}</p>
              </div>
              <div className="text-right">
                <p className="font-heading text-2xl text-[var(--brand)]">{formatBRL(current.type.priceCents)}</p>
                {payMeta && <StatusBadge tone={payMeta.tone}>{payMeta.label}</StatusBadge>}
              </div>
            </div>

            {qr && (
              <div className="flex flex-col items-center">
                <div className="rounded-3xl border border-[color-mix(in_oklab,var(--ink)_8%,transparent)] bg-white p-3 shadow-xs">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={qr} alt="QR Code Pix" className="h-52 w-52 rounded-xl" />
                </div>
                <p className="mt-2 text-xs text-[var(--muted)]">Escaneie no app do banco ou toque para copiar abaixo</p>
              </div>
            )}

            <PixCopyBox payload={current.pixPayload} />

            {current.paymentStatus === "PAID" ? (
              <div className="flex items-center gap-2.5 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-medium text-emerald-900">
                <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" />
                <span>Pagamento confirmado pela clínica!</span>
              </div>
            ) : (
              <form
                action={uploadProof}
                className="space-y-3 rounded-2xl border border-[color-mix(in_oklab,var(--ink)_8%,transparent)] bg-[var(--paper)]/55 p-4"
                encType="multipart/form-data"
              >
                <input type="hidden" name="appointmentId" value={current.id} />
                <div>
                  <p className="text-sm font-semibold text-[var(--ink)]">Enviar comprovante</p>
                  <p className="text-xs text-[var(--muted)]">Aceita imagem (print) ou PDF do comprovante bancário.</p>
                </div>
                <input className="input" type="file" name="proof" accept="image/*,application/pdf" required />
                <button type="submit" className="btn btn-primary w-full">
                  <Upload className="h-4 w-4" />
                  Enviar comprovante
                </button>
              </form>
            )}
          </div>
        ) : (
          <div className="card flex flex-col items-center justify-center px-6 py-12 text-center">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[color-mix(in_oklab,var(--brand)_12%,transparent)] text-[var(--brand)]">
              <QrCode className="h-6 w-6" />
            </div>
            <h2 className="font-heading text-2xl">Nenhum Pix pendente</h2>
            <p className="mt-1.5 max-w-sm text-sm text-[var(--muted)]">
              Quando você agendar uma consulta com pagamento via Pix, o QR Code aparecerá aqui.
            </p>
            <Link href="/conta/agenda" className="btn btn-primary btn-sm mt-5">
              Agendar consulta
            </Link>
          </div>
        )}
      </div>
    </PatientShell>
  );
}
