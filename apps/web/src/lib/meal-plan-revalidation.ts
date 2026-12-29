import { revalidatePath } from "next/cache";
import { invalidatePatientPlanSnapshotCache } from "@/lib/cache";
import { invalidateConsolidatedMealPlanPdfCache, invalidateMealPlanPdfCache } from "@/lib/pdf-cache";

export function revalidateMealPlanPaths(patientId?: string | null, planId?: string) {
  if (planId) {
    void invalidateMealPlanPdfCache(planId);
  }
  if (patientId) {
    void invalidateConsolidatedMealPlanPdfCache(patientId);
    void invalidatePatientPlanSnapshotCache(patientId);
    revalidatePath(`/admin/pacientes/${patientId}`);
    if (planId) revalidatePath(`/admin/pacientes/${patientId}/planos/${planId}`);
  }
  revalidatePath("/admin/templates");
  revalidatePath("/conta");
  revalidatePath("/conta/plano");
  revalidatePath("/conta/diario");
}
