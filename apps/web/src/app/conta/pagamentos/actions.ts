"use server";

import { prisma, PaymentStatus } from "@apnutri/db";
import { requirePatient } from "@/lib/session";
import { saveUpload } from "@/lib/uploads";
import { revalidatePath } from "next/cache";

export async function uploadProof(formData: FormData) {
  const session = await requirePatient();
  const appointmentId = String(formData.get("appointmentId"));
  const file = formData.get("proof") as File;
  const appt = await prisma.appointment.findUnique({ where: { id: appointmentId } });
  if (!appt || appt.patientId !== session.user.id) throw new Error("Consulta inválida");
  const filePath = await saveUpload(file, "proofs");
  await prisma.paymentProof.create({
    data: { appointmentId, userId: session.user.id, filePath, source: "WEB" },
  });
  await prisma.appointment.update({
    where: { id: appointmentId },
    data: { paymentStatus: PaymentStatus.SUBMITTED },
  });
  revalidatePath("/conta/pagamentos");
}
