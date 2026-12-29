import { NextRequest, NextResponse } from "next/server";
import { Prisma, prisma } from "@apnutri/db";
import { getAuthenticatedApiUser } from "@/lib/session";
import { isStaffRole } from "@/lib/admin-labels";
import { getClientIp } from "@/lib/rate-limit";
import {
  normalizeTemplateItems,
  recordPrescriptionAuditLog,
  updatePrescriptionTemplateSchema,
} from "@/lib/prescriptions";

function serializeTemplate(tpl: {
  id: string;
  slug: string;
  title: string;
  clinicalGoal: string;
  description: string | null;
  generalNotes: string | null;
  itemsJson: unknown;
  active: boolean;
  isSystem: boolean;
  createdById: string | null;
  createdAt: Date;
  updatedAt: Date;
}) {
  return {
    id: tpl.id,
    slug: tpl.slug,
    title: tpl.title,
    clinicalGoal: tpl.clinicalGoal,
    description: tpl.description,
    generalNotes: tpl.generalNotes,
    items: normalizeTemplateItems(tpl.itemsJson),
    active: tpl.active,
    isSystem: tpl.isSystem,
    createdById: tpl.createdById,
    createdAt: tpl.createdAt.toISOString(),
    updatedAt: tpl.updatedAt.toISOString(),
  };
}

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await getAuthenticatedApiUser();
  if (!auth) {
    return NextResponse.json({ error: "Não autenticado" }, { status: 401 });
  }
  if (!isStaffRole(auth.user.role)) {
    return NextResponse.json({ error: "Acesso restrito à equipe clínica" }, { status: 403 });
  }

  const { id } = await context.params;
  const tpl = await prisma.prescriptionTemplate.findUnique({ where: { id } });
  if (!tpl) {
    return NextResponse.json({ error: "Template não encontrado" }, { status: 404 });
  }

  return NextResponse.json({ template: serializeTemplate(tpl) });
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await getAuthenticatedApiUser();
  if (!auth) {
    return NextResponse.json({ error: "Não autenticado" }, { status: 401 });
  }
  if (!isStaffRole(auth.user.role)) {
    return NextResponse.json({ error: "Acesso restrito à equipe clínica" }, { status: 403 });
  }

  const { id } = await context.params;
  const existing = await prisma.prescriptionTemplate.findUnique({
    where: { id },
    select: { id: true },
  });
  if (!existing) {
    return NextResponse.json({ error: "Template não encontrado" }, { status: 404 });
  }

  const body = await req.json().catch(() => null);
  const parsed = updatePrescriptionTemplateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Dados inválidos" },
      { status: 400 },
    );
  }

  const data = parsed.data;
  const updateData: Prisma.PrescriptionTemplateUncheckedUpdateInput = {};
  if (data.title !== undefined) updateData.title = data.title;
  if (data.clinicalGoal !== undefined) updateData.clinicalGoal = data.clinicalGoal;
  if (data.description !== undefined) updateData.description = data.description?.trim() || null;
  if (data.generalNotes !== undefined) updateData.generalNotes = data.generalNotes?.trim() || null;
  if (data.active !== undefined) updateData.active = data.active;
  if (data.items !== undefined) {
    updateData.itemsJson = data.items.map((item, idx) => ({
      ...item,
      sortOrder: item.sortOrder ?? idx,
    })) as unknown as Prisma.InputJsonValue;
  }

  const updated = await prisma.prescriptionTemplate.update({
    where: { id },
    data: updateData,
  });

  await recordPrescriptionAuditLog({
    userId: auth.user.id,
    actorRole: auth.user.role,
    ip: getClientIp(req),
    userAgent: req.headers.get("user-agent"),
    action: "prescription_template.update",
    entity: "PrescriptionTemplate",
    entityId: updated.id,
    meta: { title: updated.title, active: updated.active },
  });

  return NextResponse.json({ template: serializeTemplate(updated) });
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await getAuthenticatedApiUser();
  if (!auth) {
    return NextResponse.json({ error: "Não autenticado" }, { status: 401 });
  }
  if (!isStaffRole(auth.user.role)) {
    return NextResponse.json({ error: "Acesso restrito à equipe clínica" }, { status: 403 });
  }

  const { id } = await context.params;
  const existing = await prisma.prescriptionTemplate.findUnique({
    where: { id },
    select: { id: true, title: true },
  });
  if (!existing) {
    return NextResponse.json({ error: "Template não encontrado" }, { status: 404 });
  }

  await prisma.prescriptionTemplate.delete({ where: { id } });

  await recordPrescriptionAuditLog({
    userId: auth.user.id,
    actorRole: auth.user.role,
    ip: getClientIp(req),
    userAgent: req.headers.get("user-agent"),
    action: "prescription_template.delete",
    entity: "PrescriptionTemplate",
    entityId: existing.id,
    meta: { title: existing.title },
  });

  return NextResponse.json({ ok: true });
}
