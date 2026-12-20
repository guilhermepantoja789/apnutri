"use client";

import { useState } from "react";
import { Download } from "lucide-react";
import { exportMyData } from "@/app/conta/actions";

export function ExportDataButton() {
  const [busy, setBusy] = useState(false);

  async function handleExport() {
    setBusy(true);
    try {
      const json = await exportMyData();
      const blob = new Blob([json], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "meus-dados-apnutri.json";
      a.click();
      URL.revokeObjectURL(url);
    } finally {
      setBusy(false);
    }
  }

  return (
    <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={handleExport}>
      <Download className="h-4 w-4" />
      {busy ? "Exportando…" : "Exportar dados (JSON)"}
    </button>
  );
}
