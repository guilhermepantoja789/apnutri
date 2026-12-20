import { requirePatient } from "@/lib/session";
import { prisma } from "@apnutri/db";
import { getSettings } from "@/lib/settings";
import { buildWhatsappUrl } from "@/lib/utils";
import { PatientAppChrome } from "@/components/patient-app-chrome";

export async function PatientShell({
  children,
  fullHeight = false,
}: {
  children: React.ReactNode;
  fullHeight?: boolean;
}) {
  const session = await requirePatient();
  const [thread, pendingPix, pendingFollowUps, { branding, lgpd, content }] = await Promise.all([
    prisma.directThread
      .findUnique({
        where: { patientId: session.user.id },
        select: { unreadByPatient: true },
      })
      .catch(() => null),
    prisma.appointment
      .count({
        where: {
          patientId: session.user.id,
          paymentStatus: { in: ["PENDING", "REJECTED"] },
          pixPayload: { not: null },
          status: { not: "CANCELLED" },
        },
      })
      .catch(() => 0),
    prisma.followUp
      .count({
        where: {
          patientId: session.user.id,
          status: { not: "completed" },
        },
      })
      .catch(() => 0),
    getSettings(),
  ]);

  const whatsappUrl = content.floatingWhatsapp
    ? buildWhatsappUrl(content.whatsappDisplay, content.whatsappMessage, branding.clinicName)
    : null;

  return (
    <PatientAppChrome
      clinicName={branding.clinicName || "Apnutri"}
      logoUrl={branding.logoUrl}
      patientName={session.user.name || "Paciente"}
      patientEmail={session.user.email || ""}
      unreadMessages={thread?.unreadByPatient || 0}
      pendingPix={pendingPix}
      pendingFollowUps={pendingFollowUps}
      privacyUrl={lgpd.privacyUrl}
      termsUrl={lgpd.termsUrl}
      whatsappUrl={whatsappUrl}
      fullHeight={fullHeight}
    >
      {children}
    </PatientAppChrome>
  );
}
