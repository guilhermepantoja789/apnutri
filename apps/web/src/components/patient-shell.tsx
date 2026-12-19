import Link from "next/link";
import { requirePatient } from "@/lib/session";
import { prisma } from "@apnutri/db";

const navItems = [
  { href: "/conta", label: "Início" },
  { href: "/conta/plano", label: "Plano" },
  { href: "/conta/diario", label: "Diário" },
  { href: "/conta/evolucao", label: "Evolução" },
  { href: "/conta/chat", label: "Chat" },
  { href: "/conta/feed", label: "Feed" },
  { href: "/conta/comunidade", label: "Comunidade" },
  { href: "/conta/agenda", label: "Agendar" },
  { href: "/conta/consultas", label: "Consultas" },
  { href: "/conta/anamnese", label: "Anamnese" },
  { href: "/conta/acompanhamento", label: "Follow-up" },
  { href: "/conta/pagamentos", label: "Pix" },
  { href: "/conta/dados", label: "Dados" },
];

const mobileBottom = [
  { href: "/conta/plano", label: "Plano" },
  { href: "/conta/diario", label: "Diário" },
  { href: "/conta/evolucao", label: "Evolução" },
  { href: "/conta/chat", label: "Chat" },
  { href: "/conta/feed", label: "Feed" },
];

export async function PatientShell({ children }: { children: React.ReactNode }) {
  const session = await requirePatient();
  const thread = await prisma.directThread.findUnique({
    where: { patientId: session.user.id },
    select: { unreadByPatient: true },
  });
  const unread = thread?.unreadByPatient || 0;

  return (
    <div className="mx-auto flex min-h-dvh max-w-6xl flex-col md:flex-row">
      <aside className="hidden w-56 shrink-0 border-r p-5 md:block">
        <p className="font-heading text-2xl">Olá,</p>
        <p className="mb-6 text-[var(--muted)]">{session.user.name?.split(" ")[0]}</p>
        <nav className="grid gap-1 text-sm">
          {navItems.map((i) => (
            <Link key={i.href} href={i.href} className="flex items-center justify-between rounded-xl px-3 py-2 hover:bg-[var(--surface)]">
              <span>{i.label}</span>
              {i.href === "/conta/chat" && unread > 0 && (
                <span className="rounded-full bg-[var(--accent)] px-2 py-0.5 text-[10px] font-semibold text-white">{unread}</span>
              )}
            </Link>
          ))}
        </nav>
      </aside>

      <main className="flex-1 p-4 pb-24 md:p-8">
        <div className="mb-4 flex gap-2 overflow-x-auto pb-1 md:hidden">
          {navItems
            .filter((i) => !mobileBottom.some((b) => b.href === i.href))
            .map((i) => (
              <Link key={i.href} href={i.href} className="btn btn-ghost !px-3 !py-1 whitespace-nowrap text-xs">
                {i.label}
              </Link>
            ))}
        </div>
        {children}
      </main>

      <nav className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t bg-[var(--surface)] p-1.5 text-xs shadow-lg md:hidden">
        {mobileBottom.map((i) => (
          <Link key={i.href} href={i.href} className="relative py-2 text-center font-medium">
            {i.label}
            {i.href === "/conta/chat" && unread > 0 && (
              <span className="ml-1 inline-block h-2 w-2 rounded-full bg-[var(--accent)]" />
            )}
          </Link>
        ))}
      </nav>
    </div>
  );
}
