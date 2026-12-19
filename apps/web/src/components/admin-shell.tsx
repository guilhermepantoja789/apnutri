import { cache } from "react";
import { prisma } from "@apnutri/db";
import { requireAdmin } from "@/lib/session";
import { getSettings } from "@/lib/settings";
import { getQuickSetupPendingCount } from "@/lib/setup-diagnostics";
import { AdminNav } from "@/components/admin/admin-nav";

const getAdminShellData = cache(async (userId: string) => {
  const [settings, user, unreadAgg, pendingPix, activeWaitlist, setupPending] = await Promise.all([
    getSettings(),
    prisma.user.findUnique({
      where: { id: userId },
      select: { name: true, email: true, twoFactorEnabled: true },
    }),
    prisma.directThread.aggregate({ _sum: { unreadByAdmin: true } }).catch(() => ({ _sum: { unreadByAdmin: 0 } })),
    prisma.appointment
      .count({ where: { paymentStatus: { in: ["PENDING", "SUBMITTED"] }, status: { not: "CANCELLED" } } })
      .catch(() => 0),
    prisma.waitlistEntry.count({ where: { status: "ACTIVE" } }).catch(() => 0),
    getQuickSetupPendingCount(userId),
  ]);

  return {
    clinicName: settings.branding.clinicName || "Apnutri",
    user: {
      name: user?.name || "Administrador",
      email: user?.email || "",
      twoFactorEnabled: Boolean(user?.twoFactorEnabled),
    },
    badges: {
      setupPending,
      unreadMessages: unreadAgg._sum.unreadByAdmin || 0,
      pendingPix,
      activeWaitlist,
    },
  };
});

export async function AdminShell({ children }: { children: React.ReactNode }) {
  const session = await requireAdmin();
  const data = await getAdminShellData(session.user.id);

  return (
    <div className="min-h-dvh lg:flex">
      <AdminNav clinicName={data.clinicName} user={data.user} badges={data.badges} />
      <main className="min-w-0 flex-1 px-4 py-6 sm:px-6 lg:px-10 lg:py-8">
        <div className="mx-auto max-w-6xl">{children}</div>
      </main>
    </div>
  );
}
