import { NextResponse } from "next/server";
import { getAuthenticatedApiUser } from "@/lib/session";
import { prisma } from "@apnutri/db";
import { computeSubstitutionGroupPortionEstimate } from "@/lib/equivalent-groups";

export async function GET() {
  const auth = await getAuthenticatedApiUser();
  if (!auth) return NextResponse.json({ error: "Não autenticado" }, { status: 401 });

  const groups = await prisma.substitutionGroup.findMany({
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    include: {
      foods: {
        where: { active: true, verified: true },
        orderBy: [{ priority: "desc" }, { name: "asc" }],
        take: 10,
        include: {
          measures: { orderBy: [{ isDefault: "desc" }, { grams: "asc" }] },
        },
      },
    },
  });

  return NextResponse.json({
    groups: groups.map((g) => computeSubstitutionGroupPortionEstimate(g)),
  });
}
