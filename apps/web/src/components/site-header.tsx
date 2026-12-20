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
    <header className="pt-safe sticky top-0 z-30 border-b border-[color-mix(in_oklab,var(--ink)_7%,transparent)] bg-[var(--surface)]/88 backdrop-blur-xl">
      <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
        <Link href="/" className="flex min-w-0 items-center gap-2.5">
          {branding.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={branding.logoUrl} alt="" className="h-9 w-9 shrink-0 rounded-xl object-cover" />
          ) : (
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--brand)] text-base font-bold text-white shadow-sm">
              {branding.clinicName.slice(0, 1).toUpperCase()}
            </span>
          )}
          <span className="font-heading truncate text-lg text-[var(--ink)] sm:text-xl">{branding.clinicName}</span>
        </Link>

        <nav className="flex shrink-0 items-center gap-2 text-sm">
          <Link
            href="/#como-funciona"
            className="hidden px-2 text-sm font-medium text-[var(--muted)] hover:text-[var(--ink)] md:inline"
          >
            Como funciona
          </Link>
          {session?.user ? (
            <Link href={role === "ADMIN" ? "/admin" : "/conta"} className="btn btn-primary btn-sm">
              {role === "ADMIN" ? "Painel" : "Minha conta"}
            </Link>
          ) : (
            <>
              <Link href="/entrar" className="btn btn-ghost btn-sm">
                Entrar
              </Link>
              <Link href="/cadastro" className="btn btn-primary btn-sm">
                Começar
              </Link>
            </>
          )}
        </nav>
      </div>
    </header>
  );
}
