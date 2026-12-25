import Link from "next/link";
import { AlertTriangle, CheckCircle2, Clock3, QrCode, Upload } from "lucide-react";
import { PatientShell } from "@/components/patient-shell";
import { PdfActionButton } from "@/components/pdf-action-button";
import { StatusBadge } from "@/components/admin/ui";
import { PAYMENT_STATUS_META, getStatusMeta } from "@/lib/admin-labels";
import { requirePatient } from "@/lib/session";
import { prisma, formatBRL, formatWhen, isSlotAvailable } from "@apnutri/db";
import QRCode from "qrcode";
import { uploadProof } from "@/app/conta/pagamentos/actions";
import { PixCopyBox } from "./pix-copy-box";

export default async function PagamentosPage({
  searchParams,
}: {
  searchParams: Promise<{ id?: string; erro?: string }>;
}) {
  const session = await requirePatient();
  const sp = await searchParams;
  const list = await prisma.appointment.findMany({
    where: { patientId: session.user.id },
    include: { type: true, proofs: { orderBy: { createdAt: "desc" } } },
    orderBy: { start: "desc" },
    take: 12,
  });
  const current =
    list.find((a) => a.id === sp.id) ||
    list.find((a) => a.paymentStatus !== "PAID" && a.status !== "CANCELLED" && a.pixPayload) ||
    list[0];
  const qr = current?.pixPayload ? await QRCode.toDataURL(current.pixPayload, { margin: 1, width: 260 }) : null;
  const payMeta = current ? getStatusMeta(PAYMENT_STATUS_META, current.paymentStatus) : null;
  const latestProof = current?.proofs[0] || null;
  const slotAvailable =
    current && current.status !== "CANCELLED" && current.status !== "COMPLETED"
      ? await isSlotAvailable({
          start: current.start,
          end: current.end,
          excludeAppointmentId: current.id,
        })
      : false;

  return (
    <PatientShell>
      <div className="space-y-4">
        <div className="hidden md:block">
          <h1 className="font-heading text-4xl">Pagamentos Pix</h1>
          <p className="mt-1 text-sm text-[var(--muted)]">
            Ao enviar o comprovante, o horário fica reservado para você enquanto a nutricionista valida o pagamento.
          </p>
        </div>

        {(sp.erro === "ocupado" || (current?.pixPayload && current.paymentStatus !== "PAID" && !slotAvailable)) && (
          <div className="card border-rose-200 bg-rose-50/85 p-4 text-rose-950 space-y-2.5">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
              <div className="space-y-1 text-sm">
                <p className="font-semibold">Este horário não está mais disponível</p>
                <p className="text-xs text-rose-900/85">
                  Outro paciente reservou esta vaga antes do envio do comprovante. Escolha um novo horário disponível para continuar.
                </p>
              </div>
            </div>
            <Link
              href={current ? `/conta/agenda?tipo=${current.typeId}` : "/conta/agenda"}
              className="btn btn-primary btn-sm"
            >
              Escolher outro horário
            </Link>
          </div>
        )}

        {current?.pixPayload ? (
          <div className="card p-4 sm:p-5 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[color-mix(in_oklab,var(--ink)_7%,transparent)] pb-4">
              <div className="min-w-0 flex-1">
                <p className="font-heading break-words text-xl leading-snug text-[var(--ink)]">{current.type.name}</p>
                <p className="text-xs text-[var(--muted)]">{formatWhen(current.start)}</p>
              </div>
              <div className="shrink-0 sm:text-right">
                <p className="font-heading text-2xl text-[var(--brand)]">{formatBRL(current.type.priceCents)}</p>
                {payMeta && <StatusBadge tone={payMeta.tone}>{payMeta.label}</StatusBadge>}
              </div>
            </div>

            {current.paymentStatus === "PAID" ? (
              <div className="flex items-center gap-2.5 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-medium text-emerald-900">
                <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" />
                <span>Pagamento aprovado e consulta confirmada pela clínica!</span>
              </div>
            ) : current.paymentStatus === "SUBMITTED" ? (
              <div className="space-y-4">
                <div className="flex items-start gap-2.5 rounded-2xl border border-sky-200 bg-sky-50 p-4 text-sm text-sky-950">
                  <Clock3 className="mt-0.5 h-5 w-5 shrink-0 text-sky-600" />
                  <div className="space-y-1">
                    <p className="font-semibold">Comprovante recebido — horário reservado!</p>
                    <p className="text-xs text-sky-900/85">
                      Sua vaga já está reservada enquanto a nutricionista analisa e confirma o pagamento.
                    </p>
                    {latestProof && (
                      <PdfActionButton
                        href={latestProof.filePath}
                        shareTitle="Comprovante de pagamento"
                        label="Ver comprovante enviado"
                        iconVariant="external"
                        className="inline-flex items-center gap-1 pt-1 text-xs font-semibold text-sky-800 hover:underline"
                      />
                    )}
                  </div>
                </div>

                <details className="rounded-2xl border border-[color-mix(in_oklab,var(--ink)_8%,transparent)] bg-[var(--paper)]/55 p-4 text-sm">
                  <summary className="cursor-pointer font-semibold text-[var(--muted)]">
                    Precisa enviar outro comprovante?
                  </summary>
                  <form action={uploadProof} className="mt-3 space-y-3" encType="multipart/form-data">
                    <input type="hidden" name="appointmentId" value={current.id} />
                    <input
                        className="input overflow-hidden text-xs file:mr-2.5 file:rounded-full file:border-0 file:bg-[var(--paper)] file:px-3 file:py-1 file:text-xs file:font-semibold file:text-[var(--ink)]"
                        type="file"
                        name="proof"
                        accept="image/*,application/pdf"
                        required
                      />
                    <button type="submit" className="btn btn-outline w-full">
                      <Upload className="h-4 w-4" />
                      Substituir comprovante
                    </button>
                  </form>
                </details>
              </div>
            ) : (
              <>
                {current.paymentStatus === "REJECTED" && (
                  <div className="flex items-start gap-2.5 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-950">
                    <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
                    <div className="space-y-0.5">
                      <p className="font-semibold">O comprovante anterior não foi aprovado</p>
                      <p className="text-xs text-rose-900/85">
                        A vaga voltou a ficar livre. Envie um novo comprovante válido abaixo para reservar este horário novamente.
                      </p>
                    </div>
                  </div>
                )}

                {slotAvailable && (
                  <>
                    <p className="rounded-2xl border border-[color-mix(in_oklab,var(--brand)_22%,transparent)] bg-[color-mix(in_oklab,var(--brand)_7%,var(--surface))] px-4 py-2.5 text-xs text-[var(--ink)]">
                      Assim que você <strong>anexar o comprovante</strong> abaixo, o horário ficará reservado para você aguardando aprovação da nutricionista.
                    </p>

                    {qr && (
                      <div className="flex flex-col items-center">
                        <div className="rounded-3xl border border-[color-mix(in_oklab,var(--ink)_8%,transparent)] bg-white p-3 shadow-xs">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={qr} alt="QR Code Pix" className="h-52 w-52 rounded-xl" />
                        </div>
                        <p className="mt-2 text-xs text-[var(--muted)]">
                          Escaneie no app do banco ou toque para copiar abaixo
                        </p>
                      </div>
                    )}

                    <PixCopyBox payload={current.pixPayload} />

                    <form
                      action={uploadProof}
                      className="space-y-3 rounded-2xl border border-[color-mix(in_oklab,var(--ink)_8%,transparent)] bg-[var(--paper)]/55 p-4"
                      encType="multipart/form-data"
                    >
                      <input type="hidden" name="appointmentId" value={current.id} />
                      <div>
                        <p className="text-sm font-semibold text-[var(--ink)]">Enviar comprovante</p>
                        <p className="text-xs text-[var(--muted)]">
                          Aceita imagem (print) ou PDF do comprovante bancário.
                        </p>
                      </div>
                      <input
                        className="input overflow-hidden text-xs file:mr-2.5 file:rounded-full file:border-0 file:bg-[var(--paper)] file:px-3 file:py-1 file:text-xs file:font-semibold file:text-[var(--ink)]"
                        type="file"
                        name="proof"
                        accept="image/*,application/pdf"
                        required
                      />
                      <button type="submit" className="btn btn-primary w-full">
                        <Upload className="h-4 w-4" />
                        Enviar comprovante e reservar horário
                      </button>
                    </form>
                  </>
                )}
              </>
            )}
          </div>
        ) : (
          <div className="card flex flex-col items-center justify-center px-6 py-12 text-center">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[color-mix(in_oklab,var(--brand)_12%,transparent)] text-[var(--brand)]">
              <QrCode className="h-6 w-6" />
            </div>
            <h2 className="font-heading text-2xl">Nenhum Pix pendente</h2>
            <p className="mt-1.5 max-w-sm text-sm text-[var(--muted)]">
              Ao solicitar uma consulta gratuita, você pode optar por confirmar e reservar o horário com pagamento antecipado via Pix.
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              <Link href="/conta/consultas" className="btn btn-outline btn-sm">
                Ver minhas consultas
              </Link>
              <Link href="/conta/agenda" className="btn btn-primary btn-sm">
                Solicitar consulta
              </Link>
            </div>
          </div>
        )}
      </div>
    </PatientShell>
  );
}
