import { cache } from "react";
import { prisma } from "@apnutri/db";
import { requireReceptionAccess } from "@/lib/session";
import { getSettings } from "@/lib/settings";
import { getQuickSetupPendingCount } from "@/lib/setup-diagnostics";
import { AdminNav } from "@/components/admin/admin-nav";
import type { BackofficeRole } from "@/lib/rbac";

const getAdminShellData = cache(async (userId: string, role: BackofficeRole) => {
  const isSecretary = role === "SECRETARY";
  const [settings, user, unreadAgg, pendingPix, activeWaitlist, setupPending] = await Promise.all([
    getSettings(),
    prisma.user.findUnique({
      where: { id: userId },
      select: { name: true, email: true, twoFactorEnabled: true },
    }),
    isSecretary
      ? Promise.resolve({ _sum: { unreadByAdmin: 0 } })
      : prisma.directThread.aggregate({ _sum: { unreadByAdmin: true } }).catch(() => ({ _sum: { unreadByAdmin: 0 } })),
    prisma.appointment
      .count({
        where: {
          status: { not: "CANCELLED" },
          OR: [
            { paymentStatus: "SUBMITTED" },
            { paymentStatus: { in: ["PENDING", "REJECTED"] }, pixPayload: { not: null } },
          ],
        },
      })
      .catch(() => 0),
    prisma.waitlistEntry.count({ where: { status: "ACTIVE" } }).catch(() => 0),
    role === "ADMIN" ? getQuickSetupPendingCount(userId) : Promise.resolve(0),
  ]);

  return {
    clinicName: settings.branding.clinicName || "Apnutri",
    logoUrl: settings.branding.logoUrl || "",
    user: {
      name:
        user?.name ||
        (role === "ADMIN" ? "Administrador" : role === "SECRETARY" ? "Secretária" : "Nutricionista"),
      email: user?.email || "",
      role,
      twoFactorEnabled: Boolean(user?.twoFactorEnabled),
    },
    badges: {
      setupPending,
      unreadMessages: isSecretary ? 0 : unreadAgg._sum.unreadByAdmin || 0,
      pendingPix,
      activeWaitlist,
    },
  };
});

export async function AdminShell({
  children,
  allowWithout2fa = false,
}: {
  children: React.ReactNode;
  allowWithout2fa?: boolean;
}) {
  const session = await requireReceptionAccess({ allowWithout2fa });
  const data = await getAdminShellData(session.user.id, session.role);

  return (
    <AdminNav clinicName={data.clinicName} logoUrl={data.logoUrl} user={data.user} badges={data.badges}>
      {children}
    </AdminNav>
  );
}
