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
  return session;
}

export async function requireAdmin() {
  const session = await requireUser();
  const user = await prisma.user.findUnique({ where: { id: session.user.id } });
  if (user?.role !== "ADMIN") redirect("/conta");
  return session;
}

export async function requirePatient() {
  const session = await requireUser();
  const user = await prisma.user.findUnique({ where: { id: session.user.id } });
  if (user?.role === "ADMIN") redirect("/admin");
  return session;
}
