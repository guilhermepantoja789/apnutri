import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { prisma } from "@apnutri/db";
import { auth } from "./auth";

export async function getSession() {
  return auth.api.getSession({ headers: await headers() });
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

export async function requireAdmin() {
  const session = await getSession();
  if (!session?.user) redirect("/entrar");
  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { id: true, role: true, deletedAt: true },
  });
  if (!user || user.deletedAt) redirect("/entrar?disabled=1");
  if (user.role !== "ADMIN") redirect("/conta");
  return session;
}

export async function requirePatient() {
  const session = await getSession();
  if (!session?.user) redirect("/entrar");
  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { id: true, role: true, deletedAt: true },
  });
  if (!user || user.deletedAt) redirect("/entrar?disabled=1");
  if (user.role === "ADMIN") redirect("/admin");
  return session;
}
