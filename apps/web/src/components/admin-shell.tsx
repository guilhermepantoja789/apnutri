import Link from "next/link";
import { requireAdmin } from "@/lib/session";

const items = [
  { href: "/admin", label: "Painel" },
  { href: "/admin/agenda", label: "Agenda" },
  { href: "/admin/pacientes", label: "Pacientes" },
  { href: "/admin/mensagens", label: "Mensagens 1:1" },
  { href: "/admin/alimentos", label: "Alimentos" },
  { href: "/admin/templates", label: "Templates" },
  { href: "/admin/feed", label: "Feed" },
  { href: "/admin/comunidade", label: "Comunidade" },
  { href: "/admin/disponibilidade", label: "Horários" },
  { href: "/admin/tipos", label: "Tipos" },
  { href: "/admin/espera", label: "Espera" },
  { href: "/admin/fluxos", label: "Fluxos" },
  { href: "/admin/anamnese", label: "Anamnese" },
  { href: "/admin/aparencia", label: "Aparência" },
  { href: "/admin/marketing", label: "Marketing" },
  { href: "/admin/pix", label: "Pix" },
  { href: "/admin/calendario", label: "Google" },
  { href: "/admin/integracoes", label: "Integrações & IA" },
  { href: "/admin/configuracoes", label: "Segurança" },
];

export async function AdminShell({ children }: { children: React.ReactNode }) {
  await requireAdmin();
  return (
    <div className="mx-auto flex min-h-dvh max-w-7xl">
      <aside className="hidden w-56 shrink-0 border-r p-5 md:block">
        <p className="font-heading mb-6 text-2xl">Admin</p>
        <nav className="grid gap-1 text-sm">
          {items.map((i) => (
            <Link key={i.href} href={i.href} className="rounded-xl px-3 py-2 hover:bg-[var(--surface)]">
              {i.label}
            </Link>
          ))}
        </nav>
      </aside>
      <main className="flex-1 p-4 md:p-8">
        <div className="mb-4 flex gap-2 overflow-x-auto md:hidden">
          {items.map((i) => (
            <Link key={i.href} href={i.href} className="btn btn-ghost whitespace-nowrap text-xs">
              {i.label}
            </Link>
          ))}
        </div>
        {children}
      </main>
    </div>
  );
}
