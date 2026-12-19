import Link from "next/link";
import { SiteHeader } from "@/components/site-header";

export default function OfflinePage() {
  return (
    <div>
      <SiteHeader />
      <div className="mx-auto max-w-lg px-5 py-20 text-center">
        <h1 className="font-heading text-4xl">Você está offline</h1>
        <p className="mt-4 text-[var(--muted)]">O app continua instalado. Quando a rede voltar, suas ações seguem.</p>
        <Link href="/" className="btn btn-primary mt-8">
          Tentar de novo
        </Link>
      </div>
    </div>
  );
}
