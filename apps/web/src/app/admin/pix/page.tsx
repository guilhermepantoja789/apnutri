import { AdminShell } from "@/components/admin-shell";
import { getSettings } from "@/lib/settings";
import { requireAdmin } from "@/lib/session";
import { saveJsonSettings } from "@/app/admin/actions";
import { buildPixPayload } from "@apnutri/db";
import QRCode from "qrcode";

export default async function PixAdmin() {
  await requireAdmin();
  const { pix } = await getSettings();
  const payload = pix.key
    ? buildPixPayload({
        key: pix.key,
        merchantName: pix.merchantName,
        merchantCity: pix.merchantCity,
        amount: 1,
        txid: "TESTEAPNUTRI",
      })
    : "";
  const qr = payload ? await QRCode.toDataURL(payload, { margin: 1, width: 220 }) : null;
  return (
    <AdminShell>
      <h1 className="font-heading text-4xl">Pix</h1>
      <p className="mt-2 text-[var(--muted)]">Chave + nome + cidade. O sistema gera EMV/QR; a baixa é manual na agenda.</p>
      <form action={saveJsonSettings} className="card mt-6 grid gap-3 p-6">
        <input type="hidden" name="section" value="pix" />
        <textarea className="input min-h-52 font-mono text-xs" name="json" defaultValue={JSON.stringify(pix, null, 2)} />
        <button className="btn btn-primary">Salvar Pix</button>
      </form>
      {qr && (
        <div className="card mt-6 p-6">
          <p className="text-sm">Prévia (R$ 1,00)</p>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={qr} alt="QR teste" className="mt-3" />
        </div>
      )}
    </AdminShell>
  );
}
