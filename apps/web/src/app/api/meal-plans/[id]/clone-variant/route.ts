import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedApiUser } from "@/lib/session";
import { isStaffRole } from "@/lib/admin-labels";
import { cloneMealPlanAsVariant } from "@/lib/meal-plans";
import { revalidateMealPlanPaths } from "@/lib/meal-plan-revalidation";
import { z } from "zod";

const CloneVariantSchema = z.object({
  title: z.string().max(140).optional(),
  variantLabel: z.string().max(60).optional().nullable(),
  weekdays: z.array(z.number().int().min(0).max(6)).max(7).optional(),
  displayOrder: z.number().int().min(0).max(99).optional(),
  activate: z.boolean().optional(),
});

export async function POST(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await getAuthenticatedApiUser();
  if (!auth || !isStaffRole(auth.user.role)) {
    return NextResponse.json({ error: "Acesso restrito" }, { status: 403 });
  }

  const { id } = await context.params;
  let rawBody: unknown = {};
  try {
    const text = await req.text();
    if (text.trim()) rawBody = JSON.parse(text);
  } catch {
    return NextResponse.json({ error: "JSON inválido" }, { status: 400 });
  }

  const parsed = CloneVariantSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json({ error: "Payload inválido", details: parsed.error.flatten() }, { status: 400 });
  }

  const res = await cloneMealPlanAsVariant(id, parsed.data);
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.status });
  }

  revalidateMealPlanPaths(res.plan.patientId, res.plan.id);
  return NextResponse.json({ ok: true, plan: res.plan }, { status: 201 });
}
