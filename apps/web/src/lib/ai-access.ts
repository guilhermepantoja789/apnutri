import { prisma } from "@apnutri/db";

export const AI_MEAL_PLAN_REQUIRED_MESSAGE =
  "A análise de fotos por IA está disponível apenas para pacientes com plano alimentar atribuído.";

export async function hasAssignedMealPlan(userId?: string | null): Promise<boolean> {
  if (!userId) return false;
  const plan = await prisma.mealPlan.findFirst({
    where: {
      patientId: userId,
      isTemplate: false,
      isActive: true,
      publishedAt: { not: null },
    },
    select: { id: true },
  });
  return Boolean(plan);
}
