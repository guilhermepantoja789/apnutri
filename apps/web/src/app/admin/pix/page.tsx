import QRCode from "qrcode";
import { AdminShell } from "@/components/admin-shell";
import { PageHeader } from "@/components/admin/ui";
import { getSettings } from "@/lib/settings";
import { requireAdmin } from "@/lib/session";
import { buildPixPayload } from "@apnutri/db";
import { PixFormClient } from "./ui";

export const dynamic = "force-dynamic";

export default async function PixAdmin() {
  await requireAdmin();
  const { pix } = await getSettings();
  const payload = pix.key
    ? buildPixPayload({
        key: pix.key,
        merchantName: pix.merchantName || "APNUTRI",
        merchantCity: pix.merchantCity || "SAO PAULO",
        amount: 1,
        txid: "TESTEAPNUTRI",
      })
    : "";
  const qr = payload ? await QRCode.toDataURL(payload, { margin: 1, width: 240 }) : null;

  return (
    <AdminShell>
      <PageHeader
        title="Pix & Pagamentos"
        description="Configure sua chave Pix, nome e cidade do recebedor para gerar QR Codes EMV automáticos nos agendamentos."
        breadcrumbs={[{ label: "Painel", href: "/admin" }, { label: "Pix" }]}
      />
      <PixFormClient pix={pix} qrDataUrl={qr} samplePayload={payload} />
    </AdminShell>
  );
}
