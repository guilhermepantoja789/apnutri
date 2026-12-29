import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { NextResponse } from "next/server";
import { prisma } from "@apnutri/db";
import { auth } from "./auth";
import {
  isBackofficeRole,
  isClinicalRole,
  isReceptionRole,
  isSecretaryRole,
  type AppRole,
  type BackofficeRole,
  type ClinicalRole,
} from "./rbac";

function shouldEnforceStaff2fa(): boolean {
  if (process.env.REQUIRE_STAFF_2FA === "false") return false;
  if (process.env.REQUIRE_STAFF_2FA === "true") return true;
  return process.env.NODE_ENV === "production";
}

export async function getSession() {
  return auth.api.getSession({ headers: await headers() });
}

export type AuthenticatedApiUser = NonNullable<Awaited<ReturnType<typeof getAuthenticatedApiUser>>>;

export async function getAuthenticatedApiUser() {
  const session = await getSession();
  if (!session?.user) return null;
  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { id: true, role: true, deletedAt: true, twoFactorEnabled: true },
  });
  if (!user || user.deletedAt) return null;
  return {
    session,
    user: {
      id: user.id,
      role: user.role as AppRole,
      twoFactorEnabled: user.twoFactorEnabled,
    },
  };
}

export async function requireApiClinicalAccess(): Promise<
  | { ok: true; auth: AuthenticatedApiUser }
  | { ok: false; response: NextResponse }
> {
  const apiAuth = await getAuthenticatedApiUser();
  if (!apiAuth) {
    return {
      ok: false,
      response: NextResponse.json({ error: "Não autenticado" }, { status: 401 }),
    };
  }
  if (!isClinicalRole(apiAuth.user.role)) {
    return {
      ok: false,
      response: NextResponse.json({ error: "Acesso restrito à equipe clínica" }, { status: 403 }),
    };
  }
  return { ok: true, auth: apiAuth };
}

export async function requireApiReceptionAccess(): Promise<
  | { ok: true; auth: AuthenticatedApiUser }
  | { ok: false; response: NextResponse }
> {
  const apiAuth = await getAuthenticatedApiUser();
  if (!apiAuth) {
    return {
      ok: false,
      response: NextResponse.json({ error: "Não autenticado" }, { status: 401 }),
    };
  }
  if (!isReceptionRole(apiAuth.user.role)) {
    return {
      ok: false,
      response: NextResponse.json({ error: "Acesso restrito à equipe da clínica" }, { status: 403 }),
    };
  }
  return { ok: true, auth: apiAuth };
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

/**
 * Allows ONLY clinical roles (`ADMIN | NUTRITIONIST`).
 * Redirects `SECRETARY` to `/admin/agenda` and `PATIENT` to `/conta`.
 */
export async function requireClinicalAccess(opts?: { allowWithout2fa?: boolean }) {
  const session = await getSession();
  if (!session?.user) redirect("/entrar");
  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { id: true, role: true, deletedAt: true, twoFactorEnabled: true },
  });
  if (!user || user.deletedAt) redirect("/entrar?disabled=1");
  if (isSecretaryRole(user.role)) redirect("/admin/agenda");
  if (!isClinicalRole(user.role)) redirect("/conta");
  if (!opts?.allowWithout2fa && shouldEnforceStaff2fa() && !user.twoFactorEnabled) {
    redirect("/admin/configuracoes?require2fa=1");
  }
  return { ...session, role: user.role as ClinicalRole };
}

/**
 * Alias for `requireClinicalAccess` — keeps all existing clinical pages & server actions
 * locked down against `SECRETARY` and `PATIENT`.
 */
export async function requireStaff(opts?: { allowWithout2fa?: boolean }) {
  return requireClinicalAccess(opts);
}

/**
 * Allows reception & scheduling roles (`ADMIN | NUTRITIONIST | SECRETARY`).
 * Redirects `PATIENT` to `/conta`.
 */
export async function requireReceptionAccess(opts?: { allowWithout2fa?: boolean }) {
  const session = await getSession();
  if (!session?.user) redirect("/entrar");
  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { id: true, role: true, deletedAt: true, twoFactorEnabled: true },
  });
  if (!user || user.deletedAt) redirect("/entrar?disabled=1");
  if (!isReceptionRole(user.role)) redirect("/conta");
  if (!opts?.allowWithout2fa && shouldEnforceStaff2fa() && !user.twoFactorEnabled) {
    redirect("/admin/configuracoes?require2fa=1");
  }
  return { ...session, role: user.role as BackofficeRole };
}

/**
 * Allows ONLY `ADMIN`.
 * Redirects `SECRETARY` to `/admin/agenda`, `NUTRITIONIST` to `/admin`, `PATIENT` to `/conta`.
 */
export async function requireAdmin(opts?: { allowWithout2fa?: boolean }) {
  const session = await getSession();
  if (!session?.user) redirect("/entrar");
  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { id: true, role: true, deletedAt: true, twoFactorEnabled: true },
  });
  if (!user || user.deletedAt) redirect("/entrar?disabled=1");
  if (isSecretaryRole(user.role)) redirect("/admin/agenda");
  if (user.role === "NUTRITIONIST") redirect("/admin");
  if (user.role !== "ADMIN") redirect("/conta");
  if (!opts?.allowWithout2fa && shouldEnforceStaff2fa() && !user.twoFactorEnabled) {
    redirect("/admin/configuracoes?require2fa=1");
  }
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
  if (isSecretaryRole(user.role)) redirect("/admin/agenda");
  if (isBackofficeRole(user.role)) redirect("/admin");
  return session;
}
