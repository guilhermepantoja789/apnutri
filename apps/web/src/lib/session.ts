import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { prisma } from "@apnutri/db";
import { auth } from "./auth";
import { isStaffRole, type AppRole } from "./admin-labels";

export async function getSession() {
  return auth.api.getSession({ headers: await headers() });
}

export async function getAuthenticatedApiUser() {
  const session = await getSession();
  if (!session?.user) return null;
  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { id: true, role: true, deletedAt: true },
  });
  if (!user || user.deletedAt) return null;
  return {
    session,
    user: {
      id: user.id,
      role: user.role as AppRole,
    },
  };
}

export async function requireUser() {
  const session = await getSession();
  if (!session?.user) redirect("/entrar");
  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { id: true, role: true, deletedAt: true },
  });
  if (!user || user.deletedAt) redirect("/entrar?disabled=1");
  return session;
}

export async function requireStaff() {
  const session = await getSession();
  if (!session?.user) redirect("/entrar");
  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { id: true, role: true, deletedAt: true },
  });
  if (!user || user.deletedAt) redirect("/entrar?disabled=1");
  if (!isStaffRole(user.role)) redirect("/conta");
  return { ...session, role: user.role as "ADMIN" | "NUTRITIONIST" };
}

export async function requireAdmin() {
  const session = await getSession();
  if (!session?.user) redirect("/entrar");
  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { id: true, role: true, deletedAt: true },
  });
  if (!user || user.deletedAt) redirect("/entrar?disabled=1");
  if (user.role === "NUTRITIONIST") redirect("/admin");
  if (user.role !== "ADMIN") redirect("/conta");
  return { ...session, role: "ADMIN" as const };
}

export async function requirePatient() {
  const session = await getSession();
  if (!session?.user) redirect("/entrar");
  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { id: true, role: true, deletedAt: true },
  });
  if (!user || user.deletedAt) redirect("/entrar?disabled=1");
  if (isStaffRole(user.role)) redirect("/admin");
  return session;
}
