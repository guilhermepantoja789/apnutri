import { NextRequest, NextResponse } from "next/server";
import { randomBytes } from "crypto";
import { Prisma, prisma } from "@apnutri/db";
import { getAuthenticatedApiUser } from "@/lib/session";
import { isStaffRole } from "@/lib/admin-labels";
import { getClientIp } from "@/lib/rate-limit";
import {
  createPrescriptionTemplateSchema,
  ensurePrescriptionTemplatesSeeded,
  normalizeTemplateItems,
  recordPrescriptionAuditLog,
  slugifyTemplateTitle,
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

export async function GET(req: NextRequest) {
  const auth = await getAuthenticatedApiUser();
  if (!auth) {
    return NextResponse.json({ error: "Não autenticado" }, { status: 401 });
  }
  if (!isStaffRole(auth.user.role)) {
    return NextResponse.json({ error: "Acesso restrito à equipe clínica" }, { status: 403 });
  }

  await ensurePrescriptionTemplatesSeeded();

  const q = req.nextUrl.searchParams.get("q")?.trim() || "";
  const goal = req.nextUrl.searchParams.get("goal")?.trim() || "";
  const includeInactive = req.nextUrl.searchParams.get("includeInactive") === "1";

  const where: Prisma.PrescriptionTemplateWhereInput = {
    ...(includeInactive ? {} : { active: true }),
    ...(goal ? { clinicalGoal: goal } : {}),
    ...(q
      ? {
          OR: [
            { title: { contains: q, mode: "insensitive" } },
            { clinicalGoal: { contains: q, mode: "insensitive" } },
            { description: { contains: q, mode: "insensitive" } },
          ],
        }
      : {}),
  };

  const templates = await prisma.prescriptionTemplate.findMany({
    where,
    orderBy: [{ active: "desc" }, { clinicalGoal: "asc" }, { title: "asc" }],
    take: 150,
  });

  return NextResponse.json({
    templates: templates.map(serializeTemplate),
  });
}

export async function POST(req: NextRequest) {
  const auth = await getAuthenticatedApiUser();
  if (!auth) {
    return NextResponse.json({ error: "Não autenticado" }, { status: 401 });
  }
  if (!isStaffRole(auth.user.role)) {
    return NextResponse.json({ error: "Acesso restrito à equipe clínica" }, { status: 403 });
  }

  const body = await req.json().catch(() => null);
  const parsed = createPrescriptionTemplateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Dados inválidos" },
      { status: 400 },
    );
  }

  const data = parsed.data;
  const baseSlug = slugifyTemplateTitle(data.title);
  const existingSlug = await prisma.prescriptionTemplate.findUnique({
    where: { slug: baseSlug },
    select: { id: true },
  });
  const slug = existingSlug ? `${baseSlug}-${randomBytes(3).toString("hex")}` : baseSlug;

  const created = await prisma.prescriptionTemplate.create({
    data: {
      slug,
      title: data.title,
      clinicalGoal: data.clinicalGoal,
      description: data.description?.trim() || null,
      generalNotes: data.generalNotes?.trim() || null,
      itemsJson: data.items.map((item, idx) => ({
        ...item,
        sortOrder: item.sortOrder ?? idx,
      })) as unknown as Prisma.InputJsonValue,
      active: data.active ?? true,
      isSystem: false,
      createdById: auth.user.id,
    },
  });

  await recordPrescriptionAuditLog({
    userId: auth.user.id,
    actorRole: auth.user.role,
    ip: getClientIp(req),
    userAgent: req.headers.get("user-agent"),
    action: "prescription_template.create",
    entity: "PrescriptionTemplate",
    entityId: created.id,
    meta: {
      title: created.title,
      clinicalGoal: created.clinicalGoal,
    },
  });

  return NextResponse.json({ template: serializeTemplate(created) }, { status: 201 });
}
