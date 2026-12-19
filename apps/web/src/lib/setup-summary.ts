export type CheckCategory = "infra" | "clinic" | "channels" | "optional";
export type CheckStatus = "ok" | "pending" | "warning" | "optional";

export interface DiagnosticCheck {
  id: string;
  category: CheckCategory;
  title: string;
  description: string;
  required: boolean;
  status: CheckStatus;
  detail: string;
  hint?: string;
  actionHref?: string;
  actionLabel?: string;
}

export interface SetupSummary {
  essentialTotal: number;
  essentialOk: number;
  essentialPending: number;
  warningsCount: number;
  optionalOk: number;
  optionalTotal: number;
  readinessPct: number;
}

export function computeSetupSummary(checks: Pick<DiagnosticCheck, "required" | "status">[]): SetupSummary {
  const essential = checks.filter((c) => c.required);
  const optional = checks.filter((c) => !c.required);
  const essentialOk = essential.filter((c) => c.status === "ok").length;
  const essentialPending = essential.length - essentialOk;
  const warningsCount = checks.filter((c) => c.status === "warning").length;
  const optionalOk = optional.filter((c) => c.status === "ok").length;
  const readinessPct = essential.length > 0 ? Math.round((essentialOk / essential.length) * 100) : 100;

  return {
    essentialTotal: essential.length,
    essentialOk,
    essentialPending,
    warningsCount,
    optionalOk,
    optionalTotal: optional.length,
    readinessPct,
  };
}
