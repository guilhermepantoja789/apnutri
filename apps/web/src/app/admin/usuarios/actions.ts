"use server";

import { randomBytes } from "crypto";
import { hash } from "bcryptjs";
import { z } from "zod";
import { prisma, Role } from "@apnutri/db";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/session";
import { ROLE_META, validateUserLifecycleGuard, type AppRole } from "@/lib/admin-labels";
import type { ActionState } from "@/components/admin/form-controls";

const createUserSchema = z.object({
  name: z.string().trim().min(2, "Informe o nome completo (mínimo 2 caracteres)."),
  email: z.string().trim().toLowerCase().email("Informe um e-mail válido."),
  phone: z.string().trim().optional(),
  password: z.string().min(8, "A senha deve ter pelo menos 8 caracteres."),
  role: z.enum(["ADMIN", "NUTRITIONIST", "SECRETARY", "PATIENT"]),
  emailVerified: z.boolean(),
});

const updateUserSchema = z.object({
  userId: z.string().min(1),
  name: z.string().trim().min(2, "Informe o nome completo."),
  email: z.string().trim().toLowerCase().email("Informe um e-mail válido."),
  phone: z.string().trim().optional(),
  dateOfBirth: z.string().optional(),
  timezone: z.string().trim().min(1).default("America/Sao_Paulo"),
  emailVerified: z.boolean(),
});

function normalizePhone(raw: string | undefined): string | null {
  if (!raw) return null;
  const cleaned = raw.trim();
  return cleaned.length > 0 ? cleaned : null;
}

async function logAdminAudit(actorId: string, action: string, entityId: string, meta?: Record<string, unknown>) {
  await prisma.auditLog
    .create({
      data: {
        userId: actorId,
        action,
        entity: "User",
        entityId,
        meta: (meta ?? {}) as object,
      },
    })
    .catch(() => null);
}

export async function createAdminManagedUser(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const session = await requireAdmin();

  const parsed = createUserSchema.safeParse({
    name: String(formData.get("name") || ""),
    email: String(formData.get("email") || ""),
    phone: String(formData.get("phone") || ""),
    password: String(formData.get("password") || ""),
    role: String(formData.get("role") || "PATIENT"),
    emailVerified: formData.get("emailVerified") === "on",
  });

  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message || "Dados inválidos." };
  }

  const { name, email, password, role, emailVerified } = parsed.data;
  const phone = normalizePhone(parsed.data.phone);

  const existingEmail = await prisma.user.findUnique({ where: { email } });
  if (existingEmail) {
    return { ok: false, message: "Já existe um usuário cadastrado com este e-mail." };
  }

  if (phone) {
    const existingPhone = await prisma.user.findUnique({ where: { phone } });
    if (existingPhone) {
      return { ok: false, message: "Já existe um usuário cadastrado com este telefone." };
    }
  }

  const userId = randomBytes(16).toString("hex");
  const accountId = randomBytes(16).toString("hex");
  const passwordHash = await hash(password, 12);

  await prisma.user.create({
    data: {
      id: userId,
      name,
      email,
      phone,
      role: role as Role,
      emailVerified,
      // Do not fabricate LGPD consent for patients created by staff; patient records consent explicitly
      lgpdConsentAt: role === "PATIENT" ? null : new Date(),
      accounts: {
        create: {
          id: accountId,
          accountId: userId,
          providerId: "credential",
          issuer: "local:credential",
          password: passwordHash,
        },
      },
      ...(role === "PATIENT" ? { profile: { create: {} } } : {}),
    },
  });

  await logAdminAudit(session.user.id, "admin.user.created", userId, { email, role });
  revalidatePath("/admin/usuarios");
  revalidatePath("/admin/pacientes");
  revalidatePath("/admin");

  const roleLabel = ROLE_META[role]?.label || role;
  return { ok: true, message: `Usuário ${name} (${roleLabel}) criado com sucesso.` };
}

export async function updateUserDetails(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const session = await requireAdmin();

  const parsed = updateUserSchema.safeParse({
    userId: String(formData.get("userId") || ""),
    name: String(formData.get("name") || ""),
    email: String(formData.get("email") || ""),
    phone: String(formData.get("phone") || ""),
    dateOfBirth: String(formData.get("dateOfBirth") || ""),
    timezone: String(formData.get("timezone") || "America/Sao_Paulo"),
    emailVerified: formData.get("emailVerified") === "on",
  });

  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message || "Dados inválidos." };
  }

  const { userId, name, email, timezone, emailVerified, dateOfBirth } = parsed.data;
  const phone = normalizePhone(parsed.data.phone);

  const dupEmail = await prisma.user.findFirst({ where: { email, NOT: { id: userId } } });
  if (dupEmail) return { ok: false, message: "Este e-mail já está em uso por outra conta." };

  if (phone) {
    const dupPhone = await prisma.user.findFirst({ where: { phone, NOT: { id: userId } } });
    if (dupPhone) return { ok: false, message: "Este telefone já está em uso por outra conta." };
  }

  let dob: Date | null = null;
  if (dateOfBirth) {
    const dt = new Date(dateOfBirth);
    if (!Number.isNaN(dt.getTime())) dob = dt;
  }

  await prisma.user.update({
    where: { id: userId },
    data: { name, email, phone, timezone, emailVerified, dateOfBirth: dob },
  });

  await logAdminAudit(session.user.id, "admin.user.updated", userId, { email, phone, emailVerified });
  revalidatePath(`/admin/usuarios/${userId}`);
  revalidatePath("/admin/usuarios");
  revalidatePath("/admin/pacientes");

  return { ok: true, message: "Dados cadastrais atualizados com sucesso." };
}

export async function updateUserRole(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const session = await requireAdmin();
  const userId = String(formData.get("userId") || "");
  const nextRole = String(formData.get("role") || "") as AppRole;

  if (!["ADMIN", "NUTRITIONIST", "SECRETARY", "PATIENT"].includes(nextRole)) {
    return { ok: false, message: "Papel inválido." };
  }

  const [target, activeAdminCount] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId }, select: { id: true, role: true, deletedAt: true } }),
    prisma.user.count({ where: { role: "ADMIN", deletedAt: null } }),
  ]);

  if (!target) return { ok: false, message: "Usuário não encontrado." };
  if (target.role === nextRole) return { ok: true, message: "O papel do usuário já está atualizado." };

  if (target.role === "ADMIN" && nextRole !== "ADMIN") {
    const guard = validateUserLifecycleGuard({
      actorUserId: session.user.id,
      targetUserId: target.id,
      targetRole: target.role,
      targetIsActive: target.deletedAt === null,
      activeAdminCount,
      action: "demote",
    });
    if (!guard.allowed) return { ok: false, message: guard.reason };
  }

  await prisma.user.update({
    where: { id: userId },
    data: { role: nextRole as Role },
  });

  if (nextRole === "PATIENT") {
    await prisma.patientProfile.upsert({
      where: { userId },
      update: {},
      create: { userId },
    });
  }

  await logAdminAudit(session.user.id, "admin.user.role_changed", userId, { from: target.role, to: nextRole });
  revalidatePath(`/admin/usuarios/${userId}`);
  revalidatePath("/admin/usuarios");
  revalidatePath("/admin/pacientes");

  const nextRoleLabel = ROLE_META[nextRole]?.label || nextRole;
  return {
    ok: true,
    message: `Papel alterado para ${nextRoleLabel}.`,
  };
}

export async function resetUserPassword(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const session = await requireAdmin();
  const userId = String(formData.get("userId") || "");
  const newPassword = String(formData.get("password") || "");
  const revokeSessions = formData.get("revokeSessions") === "on";

  if (newPassword.length < 8) {
    return { ok: false, message: "A nova senha deve ter no mínimo 8 caracteres." };
  }

  const passwordHash = await hash(newPassword, 12);
  const existingAccount = await prisma.account.findFirst({
    where: { userId, providerId: "credential" },
  });

  if (existingAccount) {
    await prisma.account.update({
      where: { id: existingAccount.id },
      data: { password: passwordHash },
    });
  } else {
    await prisma.account.create({
      data: {
        id: randomBytes(16).toString("hex"),
        accountId: userId,
        providerId: "credential",
        issuer: "local:credential",
        userId,
        password: passwordHash,
      },
    });
  }

  if (revokeSessions) {
    await prisma.session.deleteMany({ where: { userId } });
  }

  await logAdminAudit(session.user.id, "admin.user.password_reset", userId, { revokeSessions });
  revalidatePath(`/admin/usuarios/${userId}`);

  return {
    ok: true,
    message: revokeSessions
      ? "Senha redefinida e todas as sessões ativas foram encerradas."
      : "Senha redefinida com sucesso.",
  };
}

export async function revokeUserSession(formData: FormData) {
  const session = await requireAdmin();
  const sessionId = String(formData.get("sessionId") || "");
  const userId = String(formData.get("userId") || "");
  if (!sessionId) return;

  await prisma.session.deleteMany({ where: { id: sessionId, userId } });
  await logAdminAudit(session.user.id, "admin.user.session_revoked", userId, { sessionId });
  revalidatePath(`/admin/usuarios/${userId}`);
}

export async function revokeAllUserSessions(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const session = await requireAdmin();
  const userId = String(formData.get("userId") || "");
  const result = await prisma.session.deleteMany({ where: { userId } });
  await logAdminAudit(session.user.id, "admin.user.all_sessions_revoked", userId, { count: result.count });
  revalidatePath(`/admin/usuarios/${userId}`);
  return { ok: true, message: `${result.count} sessão(ões) encerrada(s).` };
}

export async function resetUserTwoFactor(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const session = await requireAdmin();
  const userId = String(formData.get("userId") || "");

  await prisma.$transaction([
    prisma.twoFactor.deleteMany({ where: { userId } }),
    prisma.user.update({ where: { id: userId }, data: { twoFactorEnabled: false } }),
  ]);

  await logAdminAudit(session.user.id, "admin.user.2fa_reset", userId);
  revalidatePath(`/admin/usuarios/${userId}`);
  revalidatePath("/admin/usuarios");
  return { ok: true, message: "2FA desativado para este usuário." };
}

export async function disconnectUserIntegrations(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const session = await requireAdmin();
  const userId = String(formData.get("userId") || "");
  const target = String(formData.get("target") || "");

  if (target === "google") {
    await prisma.googleCalendarConnection.deleteMany({ where: { userId } });
    await logAdminAudit(session.user.id, "admin.user.google_disconnected", userId);
    revalidatePath(`/admin/usuarios/${userId}`);
    revalidatePath("/admin/calendario");
    return { ok: true, message: "Conexão com Google Calendar removida." };
  }

  if (target === "push") {
    const res = await prisma.pushSubscription.deleteMany({ where: { userId } });
    await logAdminAudit(session.user.id, "admin.user.push_cleared", userId, { count: res.count });
    revalidatePath(`/admin/usuarios/${userId}`);
    return { ok: true, message: `${res.count} inscrição(ões) de Web Push removida(s).` };
  }

  if (target === "withings") {
    await prisma.patientProfile.updateMany({
      where: { userId },
      data: {
        withingsUserId: null,
        withingsAccessToken: null,
        withingsRefreshToken: null,
        withingsTokenExpiry: null,
      },
    });
    await logAdminAudit(session.user.id, "admin.user.withings_disconnected", userId);
    revalidatePath(`/admin/usuarios/${userId}`);
    return { ok: true, message: "Integração Withings desconectada." };
  }

  return { ok: false, message: "Integração inválida." };
}

export async function deactivateUser(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const session = await requireAdmin();
  const userId = String(formData.get("userId") || "");

  const [target, activeAdminCount] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId }, select: { id: true, role: true, deletedAt: true } }),
    prisma.user.count({ where: { role: "ADMIN", deletedAt: null } }),
  ]);

  if (!target) return { ok: false, message: "Usuário não encontrado." };

  const guard = validateUserLifecycleGuard({
    actorUserId: session.user.id,
    targetUserId: target.id,
    targetRole: target.role,
    targetIsActive: target.deletedAt === null,
    activeAdminCount,
    action: "deactivate",
  });
  if (!guard.allowed) return { ok: false, message: guard.reason };

  await prisma.$transaction([
    prisma.user.update({ where: { id: userId }, data: { deletedAt: new Date() } }),
    prisma.session.deleteMany({ where: { userId } }),
  ]);

  await logAdminAudit(session.user.id, "admin.user.deactivated", userId);
  revalidatePath(`/admin/usuarios/${userId}`);
  revalidatePath("/admin/usuarios");
  revalidatePath("/admin/pacientes");
  revalidatePath("/admin");

  return { ok: true, message: "Conta desativada e todas as sessões foram revogadas." };
}

export async function reactivateUser(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const session = await requireAdmin();
  const userId = String(formData.get("userId") || "");

  await prisma.user.update({ where: { id: userId }, data: { deletedAt: null } });
  await logAdminAudit(session.user.id, "admin.user.reactivated", userId);
  revalidatePath(`/admin/usuarios/${userId}`);
  revalidatePath("/admin/usuarios");
  revalidatePath("/admin/pacientes");
  revalidatePath("/admin");

  return { ok: true, message: "Conta reativada com sucesso." };
}

export async function deleteUserPermanently(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const session = await requireAdmin();
  const userId = String(formData.get("userId") || "");
  const confirmEmail = String(formData.get("confirmEmail") || "").trim().toLowerCase();

  const [target, activeAdminCount] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId }, select: { id: true, email: true, role: true, deletedAt: true } }),
    prisma.user.count({ where: { role: "ADMIN", deletedAt: null } }),
  ]);

  if (!target) return { ok: false, message: "Usuário não encontrado." };
  if (confirmEmail !== target.email.toLowerCase()) {
    return { ok: false, message: "Digite o e-mail exato do usuário para confirmar a exclusão definitiva." };
  }

  const guard = validateUserLifecycleGuard({
    actorUserId: session.user.id,
    targetUserId: target.id,
    targetRole: target.role,
    targetIsActive: target.deletedAt === null,
    activeAdminCount,
    action: "delete",
  });
  if (!guard.allowed) return { ok: false, message: guard.reason };

  await prisma.$transaction(async (tx) => {
    // Reassign clinical notes authored by this user on OTHER patients so FK stays intact
    await tx.clinicalNote.updateMany({
      where: { authorId: userId, NOT: { patientId: userId } },
      data: { authorId: session.user.id },
    });
    // Detach nullable references cleanly
    await tx.flowSession.updateMany({ where: { userId }, data: { userId: null } });
    await tx.auditLog.updateMany({ where: { userId }, data: { userId: null } });
    // Delete user (cascades sessions, accounts, profile, appointments, meal plans, measurements, logs, etc.)
    await tx.user.delete({ where: { id: userId } });
    await tx.auditLog.create({
      data: {
        userId: session.user.id,
        action: "admin.user.deleted_permanently",
        entity: "User",
        entityId: userId,
        meta: { email: target.email, role: target.role },
      },
    });
  });

  revalidatePath("/admin/usuarios");
  revalidatePath("/admin/pacientes");
  revalidatePath("/admin");
  redirect("/admin/usuarios?deleted=1");
}
