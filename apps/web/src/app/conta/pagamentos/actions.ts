"use server";

import { AppointmentStatus, isSlotAvailable, PaymentStatus, prisma } from "@apnutri/db";
import { requirePatient } from "@/lib/session";
import { saveUpload } from "@/lib/uploads";
import { calendarQueue } from "@/lib/queue";
import { emitWebhookEvent } from "@/lib/webhooks";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

export async function uploadProof(formData: FormData) {
  const session = await requirePatient();
  const appointmentId = String(formData.get("appointmentId") || "");
  const file = formData.get("proof") as File | null;
  if (!file || file.size === 0) throw new Error("Anexe um arquivo de comprovante válido");

  const appt = await prisma.appointment.findUnique({
    where: { id: appointmentId },
    include: { type: true },
  });
  if (!appt || appt.patientId !== session.user.id) throw new Error("Consulta inválida");
  if (appt.status === AppointmentStatus.CANCELLED || appt.status === AppointmentStatus.COMPLETED) {
    throw new Error("Não é possível enviar comprovante para esta consulta");
  }
  if (appt.type.priceCents <= 0) {
    throw new Error("Esta consulta é gratuita");
  }

  // Check slot availability before persisting upload to avoid orphan files.
  const freeBeforeUpload = await isSlotAvailable({
    start: appt.start,
    end: appt.end,
    excludeAppointmentId: appt.id,
  });
  if (!freeBeforeUpload) {
    redirect(`/conta/pagamentos?id=${appointmentId}&erro=ocupado`);
  }

  const filePath = await saveUpload(file, "proofs");

  const reserved = await prisma.$transaction(async (tx) => {
    const stillFree = await isSlotAvailable(
      {
        start: appt.start,
        end: appt.end,
        excludeAppointmentId: appt.id,
      },
      tx,
    );
    if (!stillFree) return false;

    await tx.paymentProof.create({
      data: { appointmentId, userId: session.user.id, filePath, source: "WEB" },
    });
    await tx.appointment.update({
      where: { id: appointmentId },
      data: {
        status: appt.status === AppointmentStatus.CONFIRMED ? AppointmentStatus.CONFIRMED : AppointmentStatus.SCHEDULED,
        paymentStatus: PaymentStatus.SUBMITTED,
      },
    });
    return true;
  });

  if (!reserved) {
    redirect(`/conta/pagamentos?id=${appointmentId}&erro=ocupado`);
  }

  await calendarQueue().add("upsert", { appointmentId }).catch(() => null);
  await emitWebhookEvent("payment.submitted", {
    appointmentId,
    patientId: session.user.id,
    filePath,
    source: "WEB",
  });

  revalidatePath("/conta/pagamentos");
  revalidatePath("/conta/consultas");
  revalidatePath("/conta");
  revalidatePath("/admin/agenda");
  revalidatePath("/admin");
}
