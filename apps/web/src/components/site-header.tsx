import Link from "next/link";
import { getSettings } from "@/lib/settings";
import { getSession } from "@/lib/session";

export async function SiteHeader() {
  const { branding } = await getSettings();
  let session: Awaited<ReturnType<typeof getSession>> = null;
  try {
    session = await getSession();
  } catch {
    session = null;
  }
  const role = (session?.user as { role?: string } | undefined)?.role;
  return (
    <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-5 py-5">
      <Link href="/" className="flex items-center gap-3">
        {branding.logoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={branding.logoUrl} alt="" className="h-10 w-10 rounded-2xl object-cover" />
        ) : (
          <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[var(--brand)] text-lg font-bold text-white">
            {branding.clinicName.slice(0, 1)}
          </span>
        )}
        <span className="font-heading text-xl">{branding.clinicName}</span>
      </Link>
      <nav className="flex items-center gap-3 text-sm">
        <Link href="/#como-funciona" className="hidden sm:inline text-[var(--muted)]">
          Como funciona
        </Link>
        {session?.user ? (
          <Link href={role === "ADMIN" ? "/admin" : "/conta"} className="btn btn-primary">
            {role === "ADMIN" ? "Painel" : "Minha conta"}
          </Link>
        ) : (
          <>
            <Link href="/entrar" className="btn btn-ghost">
              Entrar
            </Link>
            <Link href="/cadastro" className="btn btn-primary">
              Criar conta
            </Link>
          </>
        )}
      </nav>
    </header>
  );
}
