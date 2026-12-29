"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  Home,
  UtensilsCrossed,
  BookOpenCheck,
  MessageCircle,
  LayoutGrid,
  TrendingUp,
  CalendarPlus,
  CalendarDays,
  Clock3,
  ClipboardList,
  CheckCircle2,
  FlaskConical,
  Pill,
  Newspaper,
  ShoppingBag,
  Users,
  QrCode,
  ShieldCheck,
  ChevronLeft,
  ChevronRight,
  LogOut,
  X,
  MessageSquare,
} from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { vibrateLight } from "@/lib/device";
import { getInitials } from "@/lib/admin-labels";
import { LegalLink } from "@/components/legal-link";
import { DEFAULT_PRIVACY_PATH, DEFAULT_TERMS_PATH } from "@/lib/legal";

export interface PatientChromeProps {
  clinicName: string;
  logoUrl?: string | null;
  patientName: string;
  patientEmail: string;
  unreadMessages: number;
  pendingPix: number;
  pendingFollowUps: number;
  privacyUrl?: string;
  termsUrl?: string;
  whatsappUrl?: string | null;
  fullHeight?: boolean;
  children: React.ReactNode;
}

const ROUTE_META: Array<{ match: string; exact?: boolean; title: string; isRootTab?: boolean }> = [
  { match: "/conta", exact: true, title: "Início", isRootTab: true },
  { match: "/conta/plano", title: "Meu Plano", isRootTab: true },
  { match: "/conta/diario", title: "Diário", isRootTab: true },
  { match: "/conta/chat", title: "Mensagens", isRootTab: true },
  { match: "/conta/evolucao", title: "Minha Evolução" },
  { match: "/conta/prescricoes", title: "Minhas Prescrições" },
  { match: "/conta/exames", title: "Meus Exames" },
  { match: "/conta/agenda", title: "Agendar Consulta" },
  { match: "/conta/consultas", title: "Minhas Consultas" },
  { match: "/conta/espera", title: "Lista de Espera" },
  { match: "/conta/anamnese", title: "Anamnese" },
  { match: "/conta/acompanhamento", title: "Acompanhamento" },
  { match: "/conta/pagamentos", title: "Pagamentos Pix" },
  { match: "/conta/feed", title: "Cardápio & Feed" },
  { match: "/conta/comunidade", title: "Comunidade" },
  { match: "/conta/vitrine", title: "Vitrine & Indicações" },
  { match: "/conta/dados", title: "Meus Dados & LGPD" },
];

const PRIMARY_TABS = [
  { href: "/conta", label: "Início", icon: Home, exact: true },
  { href: "/conta/plano", label: "Plano", icon: UtensilsCrossed },
  { href: "/conta/diario", label: "Diário", icon: BookOpenCheck },
  { href: "/conta/chat", label: "Chat", icon: MessageCircle, hasUnread: true },
];

interface MenuEntry {
  href: string;
  label: string;
  sub?: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: "pix" | "followup" | "chat";
}

const DESKTOP_GROUPS: Array<{ title: string; items: MenuEntry[] }> = [
  {
    title: "Dia a dia",
    items: [
      { href: "/conta", label: "Início", icon: Home },
      { href: "/conta/plano", label: "Meu Plano", icon: UtensilsCrossed },
      { href: "/conta/diario", label: "Diário & Água", icon: BookOpenCheck },
      { href: "/conta/evolucao", label: "Evolução", icon: TrendingUp },
      { href: "/conta/chat", label: "Mensagens", icon: MessageCircle, badge: "chat" },
    ],
  },
  {
    title: "Consultas & Clínico",
    items: [
      { href: "/conta/agenda", label: "Agendar", icon: CalendarPlus },
      { href: "/conta/consultas", label: "Consultas", icon: CalendarDays },
      { href: "/conta/pagamentos", label: "Pagamentos Pix", icon: QrCode, badge: "pix" },
      { href: "/conta/prescricoes", label: "Prescrições", icon: Pill },
      { href: "/conta/exames", label: "Exames", icon: FlaskConical },
      { href: "/conta/anamnese", label: "Anamnese", icon: ClipboardList },
      { href: "/conta/acompanhamento", label: "Follow-up", icon: CheckCircle2, badge: "followup" },
      { href: "/conta/espera", label: "Lista de Espera", icon: Clock3 },
    ],
  },
  {
    title: "Clínica & Conta",
    items: [
      { href: "/conta/feed", label: "Cardápio & Feed", icon: Newspaper },
      { href: "/conta/comunidade", label: "Comunidade", icon: Users },
      { href: "/conta/vitrine", label: "Vitrine & Indicações", icon: ShoppingBag },
      { href: "/conta/dados", label: "Dados & Privacidade", icon: ShieldCheck },
    ],
  },
];

const SHEET_QUICK_TILES: MenuEntry[] = [
  { href: "/conta/evolucao", label: "Evolução", sub: "Gráficos e metas", icon: TrendingUp },
  { href: "/conta/agenda", label: "Agendar", sub: "Novo horário", icon: CalendarPlus },
  { href: "/conta/consultas", label: "Consultas", sub: "Histórico", icon: CalendarDays },
  { href: "/conta/pagamentos", label: "Pix", sub: "QR e comprovante", icon: QrCode, badge: "pix" },
];

const SHEET_MORE_LIST: MenuEntry[] = [
  { href: "/conta/feed", label: "Cardápio & Feed", sub: "Pratos recomendados, dicas e receitas", icon: Newspaper },
  { href: "/conta/comunidade", label: "Comunidade & Desafios", sub: "Check-ins e conquistas", icon: Users },
  { href: "/conta/vitrine", label: "Vitrine & Indicações", sub: "Suplementos, medicamentos e produtos", icon: ShoppingBag },
  { href: "/conta/prescricoes", label: "Minhas Prescrições", sub: "Suplementos, manipulados e receituário PDF", icon: Pill },
  { href: "/conta/exames", label: "Exames Laboratoriais", sub: "Pedidos em PDF, resultados e envio de laudos", icon: FlaskConical },
  { href: "/conta/anamnese", label: "Anamnese", sub: "Questionário de saúde", icon: ClipboardList },
  { href: "/conta/acompanhamento", label: "Acompanhamento", sub: "Formulários pós-consulta", icon: CheckCircle2, badge: "followup" },
  { href: "/conta/espera", label: "Lista de Espera", sub: "Avisos de novas vagas", icon: Clock3 },
  { href: "/conta/dados", label: "Meus Dados & LGPD", sub: "Perfil, comunidade e privacidade", icon: ShieldCheck },
];

export function PatientAppChrome({
  clinicName,
  logoUrl,
  patientName,
  patientEmail,
  unreadMessages,
  pendingPix,
  pendingFollowUps,
  privacyUrl,
  termsUrl,
  whatsappUrl,
  fullHeight = false,
  children,
}: PatientChromeProps) {
  const pathname = usePathname() || "/conta";
  const router = useRouter();
  const [sheetOpen, setSheetOpen] = useState(false);

  useEffect(() => {
    setSheetOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!sheetOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSheetOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [sheetOpen]);

  const currentMeta =
    ROUTE_META.find((r) => (r.exact ? pathname === r.match : pathname === r.match || pathname.startsWith(`${r.match}/`))) ||
    ROUTE_META[0];

  const isSecondaryRoute = !currentMeta.isRootTab;
  const moreAlerts = pendingPix + pendingFollowUps;
  const firstName = patientName.trim().split(" ")[0] || "Paciente";

  function isActive(href: string, exact = false) {
    if (exact || href === "/conta") return pathname === href;
    return pathname === href || pathname.startsWith(`${href}/`);
  }

  function getBadgeCount(badge?: "pix" | "followup" | "chat") {
    if (badge === "chat") return unreadMessages;
    if (badge === "pix") return pendingPix;
    if (badge === "followup") return pendingFollowUps;
    return 0;
  }

  async function handleSignOut() {
    vibrateLight(14);
    if (typeof window !== "undefined" && "caches" in window) {
      await Promise.all([
        window.caches.delete("apnutri-patient-offline").catch(() => false),
        window.caches.delete("apnutri-food-feed-images").catch(() => false),
      ]);
    }
    void authClient.signOut({
      fetchOptions: {
        onSuccess: () => {
          window.location.href = "/";
        },
      },
    });
  }

  return (
    <div className="pwa-frame md:flex-row">
      {/* Solid fixed cap across the iOS notch/Dynamic Island safe area */}
      <div className="safe-top-shield md:hidden" aria-hidden="true" />

      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 flex-col border-r border-[color-mix(in_oklab,var(--ink)_8%,transparent)] bg-[var(--surface)] shadow-[1px_0_0_rgba(0,0,0,0.02)] md:flex">
        <div className="flex items-center gap-3 border-b border-[color-mix(in_oklab,var(--ink)_8%,transparent)] px-5 py-4">
          {logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={logoUrl}
              alt=""
              decoding="async"
              className="h-10 w-10 rounded-2xl object-cover ring-1 ring-[color-mix(in_oklab,var(--ink)_8%,transparent)] shadow-xs"
            />
          ) : (
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[var(--brand)] text-sm font-bold text-white shadow-sm">
              {clinicName.slice(0, 1).toUpperCase()}
            </span>
          )}
          <div className="min-w-0">
            <p className="font-heading truncate text-lg leading-tight text-[var(--ink)]">{clinicName}</p>
            <p className="text-[11px] font-medium text-[var(--muted)]">Área do paciente</p>
          </div>
        </div>

        <nav className="admin-scroll flex-1 space-y-5 overflow-y-auto px-3 py-4" aria-label="Menu do paciente">
          {DESKTOP_GROUPS.map((group) => (
            <div key={group.title}>
              <p className="mb-1.5 px-3 text-[10px] font-bold uppercase tracking-wider text-[var(--muted)]/80">
                {group.title}
              </p>
              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const active = isActive(item.href, item.href === "/conta");
                  const count = getBadgeCount(item.badge);
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      className={`group flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-[13px] font-medium transition ${
                        active
                          ? "bg-[var(--brand)] text-white shadow-sm"
                          : "text-[var(--ink)]/85 hover:bg-[color-mix(in_oklab,var(--brand)_8%,transparent)] hover:text-[var(--ink)]"
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-2.5">
                        <Icon
                          className={`h-4 w-4 shrink-0 ${
                            active ? "text-white" : "text-[var(--muted)] group-hover:text-[var(--brand)]"
                          }`}
                        />
                        <span className="truncate">{item.label}</span>
                      </span>
                      {count > 0 && (
                        <span
                          className={`shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-bold leading-none ${
                            active ? "bg-white/25 text-white" : "bg-[var(--accent)] text-white"
                          }`}
                        >
                          {count > 99 ? "99+" : count}
                        </span>
                      )}
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className="border-t border-[color-mix(in_oklab,var(--ink)_8%,transparent)] p-3 space-y-2.5">
          <div className="flex items-center gap-2.5 rounded-xl bg-[var(--paper)]/80 px-2.5 py-2">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--brand)] text-xs font-bold text-white">
              {getInitials(patientName)}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-semibold text-[var(--ink)]">{patientName}</p>
              <p className="truncate text-[11px] text-[var(--muted)]">{patientEmail}</p>
            </div>
            <button
              type="button"
              onClick={handleSignOut}
              className="rounded-lg p-1.5 text-[var(--muted)] transition hover:bg-rose-50 hover:text-rose-700"
              title="Sair"
              aria-label="Sair da conta"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
          <div className="flex items-center justify-between px-1 text-[11px] text-[var(--muted)]">
            <LegalLink href={privacyUrl} fallback={DEFAULT_PRIVACY_PATH} className="hover:text-[var(--ink)] hover:underline">
              Privacidade
            </LegalLink>
            <LegalLink href={termsUrl} fallback={DEFAULT_TERMS_PATH} className="hover:text-[var(--ink)] hover:underline">
              Termos
            </LegalLink>
          </div>
        </div>
      </aside>

      {/* Mobile Native Top App Bar — solid opaque surface to avoid iOS frosted/gradient safe-area artifacts */}
      <header className="pt-safe px-safe shrink-0 border-b border-[color-mix(in_oklab,var(--ink)_8%,transparent)] bg-[var(--surface)] md:hidden z-30">
        <div className="flex h-14 items-center justify-between gap-2 px-3">
          <div className="flex min-w-0 items-center gap-2">
            {isSecondaryRoute ? (
              <button
                type="button"
                onClick={() => {
                  vibrateLight(8);
                  if (window.history.length > 1) router.back();
                  else router.push("/conta");
                }}
                className="btn-icon -ml-1 text-[var(--ink)] hover:bg-[color-mix(in_oklab,var(--ink)_6%,transparent)]"
                aria-label="Voltar"
              >
                <ChevronLeft className="h-5 w-5" />
              </button>
            ) : (
              <Link
                href="/conta"
                className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-[var(--brand)] text-sm font-bold text-white shadow-sm ring-1 ring-[color-mix(in_oklab,var(--ink)_8%,transparent)]"
              >
                {logoUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={logoUrl} alt="" decoding="async" className="h-9 w-9 rounded-xl object-cover" />
                ) : (
                  clinicName.slice(0, 1).toUpperCase()
                )}
              </Link>
            )}
            <div className="min-w-0">
              <p className="font-heading truncate text-lg leading-tight text-[var(--ink)]">
                {pathname === "/conta" ? `Olá, ${firstName}` : currentMeta.title}
              </p>
              {pathname === "/conta" && (
                <p className="truncate text-[11px] leading-tight text-[var(--muted)]">{clinicName}</p>
              )}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            {pathname !== "/conta/agenda" && (
              <Link
                href="/conta/agenda"
                onClick={() => vibrateLight(8)}
                className="btn-icon text-[var(--brand)] hover:bg-[color-mix(in_oklab,var(--brand)_10%,transparent)]"
                aria-label="Agendar consulta"
                title="Agendar consulta"
              >
                <CalendarPlus className="h-5 w-5" />
              </Link>
            )}
            <button
              type="button"
              onClick={() => {
                vibrateLight(8);
                setSheetOpen(true);
              }}
              className="relative flex h-9 w-9 items-center justify-center rounded-full bg-[color-mix(in_oklab,var(--brand)_14%,transparent)] text-xs font-bold text-[var(--brand)] transition active:scale-95"
              aria-label="Abrir menu da conta"
            >
              {getInitials(patientName)}
              {moreAlerts > 0 && (
                <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full border-2 border-[var(--surface)] bg-[var(--accent)]" />
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Area */}
      {fullHeight ? (
        <main className="px-safe flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
          <div className="mx-auto flex min-h-0 min-w-0 w-full max-w-5xl flex-1 flex-col px-3 py-2.5 sm:px-6 sm:py-3 md:px-8 md:py-6">
            {children}
          </div>
        </main>
      ) : (
        <main className="pwa-scroll px-safe min-w-0">
          <div className="mx-auto w-full min-w-0 max-w-5xl px-3.5 py-4 pb-10 sm:px-6 md:px-8 md:py-7">
            {children}
          </div>
        </main>
      )}

      {/* Mobile Native Bottom Tab Bar — stays in flow so iOS keyboard focus never shifts inputs */}
      <nav
        aria-label="Navegação principal"
        className="pb-safe px-safe shrink-0 border-t border-[color-mix(in_oklab,var(--ink)_8%,transparent)] bg-[var(--surface)] md:hidden z-30"
      >
        <div className="grid h-16 grid-cols-5 items-center px-1.5">
          {PRIMARY_TABS.map((item) => {
            const Icon = item.icon;
            const active = isActive(item.href, item.exact);
            const showUnread = item.hasUnread && unreadMessages > 0;
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => vibrateLight(8)}
                aria-current={active ? "page" : undefined}
                className={`relative flex flex-col items-center justify-center gap-0.5 py-1 transition active:scale-95 ${
                  active ? "text-[var(--brand)]" : "text-[var(--muted)]"
                }`}
              >
                <span
                  className={`relative flex h-8 w-12 items-center justify-center rounded-full transition-colors ${
                    active ? "bg-[color-mix(in_oklab,var(--brand)_14%,transparent)]" : ""
                  }`}
                >
                  <Icon className="h-[20px] w-[20px]" strokeWidth={active ? 2.3 : 1.8} />
                  {showUnread && (
                    <span className="absolute right-1.5 top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--accent)] px-1 text-[9px] font-bold text-white shadow-sm">
                      {unreadMessages > 9 ? "9+" : unreadMessages}
                    </span>
                  )}
                </span>
                <span className={`text-[10px] leading-none ${active ? "font-bold" : "font-medium"}`}>
                  {item.label}
                </span>
              </Link>
            );
          })}

          <button
            type="button"
            onClick={() => {
              vibrateLight(8);
              setSheetOpen(true);
            }}
            aria-expanded={sheetOpen}
            className={`relative flex flex-col items-center justify-center gap-0.5 py-1 transition active:scale-95 ${
              sheetOpen || isSecondaryRoute ? "text-[var(--brand)]" : "text-[var(--muted)]"
            }`}
          >
            <span
              className={`relative flex h-8 w-12 items-center justify-center rounded-full transition-colors ${
                sheetOpen || isSecondaryRoute ? "bg-[color-mix(in_oklab,var(--brand)_14%,transparent)]" : ""
              }`}
            >
              <LayoutGrid className="h-[20px] w-[20px]" strokeWidth={sheetOpen || isSecondaryRoute ? 2.3 : 1.8} />
              {moreAlerts > 0 && (
                <span className="absolute right-2 top-1 h-2 w-2 rounded-full bg-[var(--accent)]" />
              )}
            </span>
            <span className={`text-[10px] leading-none ${sheetOpen || isSecondaryRoute ? "font-bold" : "font-medium"}`}>
              Mais
            </span>
          </button>
        </div>
      </nav>

      {/* Native Bottom Sheet ("Mais") */}
      {sheetOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center md:hidden" role="dialog" aria-modal="true" aria-label="Menu completo">
          <div
            className="fixed inset-0 bg-black/40 backdrop-blur-[2px] animate-fade-in"
            onClick={() => setSheetOpen(false)}
            aria-hidden="true"
          />
          <div className="animate-sheet-up pb-safe relative z-10 flex max-h-[86dvh] w-full flex-col rounded-t-[1.75rem] bg-[var(--surface)] shadow-2xl">
            {/* Drag handle */}
            <div className="flex justify-center pt-2.5 pb-1">
              <div className="h-1.5 w-11 rounded-full bg-[color-mix(in_oklab,var(--ink)_15%,transparent)]" />
            </div>

            {/* Profile Header */}
            <div className="flex items-center justify-between gap-3 border-b border-[color-mix(in_oklab,var(--ink)_7%,transparent)] px-4 pb-3.5 pt-2 sm:px-5">
              <div className="flex min-w-0 flex-1 items-center gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[var(--brand)] text-sm font-bold text-white shadow-sm">
                  {getInitials(patientName)}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold text-sm text-[var(--ink)]">{patientName}</p>
                  <p className="truncate text-xs text-[var(--muted)]">{patientEmail}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSheetOpen(false)}
                className="btn-icon shrink-0 bg-[var(--paper)] text-[var(--muted)]"
                aria-label="Fechar menu"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Scrollable sheet body */}
            <div className="pwa-scroll px-4 py-4 pb-6 space-y-5 sm:px-5">
              {/* Quick 2x2 tiles */}
              <div className="grid grid-cols-2 gap-2.5">
                {SHEET_QUICK_TILES.map((item) => {
                  const Icon = item.icon;
                  const active = isActive(item.href);
                  const count = getBadgeCount(item.badge);
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => {
                        vibrateLight(8);
                        setSheetOpen(false);
                      }}
                      className={`card-interactive relative flex min-w-0 items-center gap-2.5 rounded-2xl border p-3 sm:gap-3 sm:p-3.5 ${
                        active
                          ? "border-[var(--brand)] bg-[color-mix(in_oklab,var(--brand)_10%,var(--surface))]"
                          : "border-[color-mix(in_oklab,var(--ink)_8%,transparent)] bg-[var(--paper)]/60"
                      }`}
                    >
                      <div
                        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl sm:h-10 sm:w-10 ${
                          active ? "bg-[var(--brand)] text-white" : "bg-[var(--surface)] text-[var(--brand)] shadow-xs"
                        }`}
                      >
                        <Icon className="h-5 w-5" />
                      </div>
                      <div className={`min-w-0 flex-1 ${count > 0 ? "pr-5" : ""}`}>
                        <p className="truncate text-sm font-semibold text-[var(--ink)]">{item.label}</p>
                        {item.sub && <p className="truncate text-[11px] text-[var(--muted)]">{item.sub}</p>}
                      </div>
                      {count > 0 && (
                        <span className="absolute right-2 top-2 flex h-5 min-w-5 items-center justify-center rounded-full bg-[var(--accent)] px-1.5 text-[10px] font-bold text-white">
                          {count}
                        </span>
                      )}
                    </Link>
                  );
                })}
              </div>

              {/* Full list */}
              <div className="overflow-hidden rounded-2xl border border-[color-mix(in_oklab,var(--ink)_8%,transparent)] bg-white/75 divide-y divide-[color-mix(in_oklab,var(--ink)_6%,transparent)]">
                {SHEET_MORE_LIST.map((item) => {
                  const Icon = item.icon;
                  const active = isActive(item.href);
                  const count = getBadgeCount(item.badge);
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => {
                        vibrateLight(8);
                        setSheetOpen(false);
                      }}
                      className={`flex items-center justify-between gap-3 px-4 py-3.5 transition active:bg-[var(--paper)] ${
                        active ? "bg-[color-mix(in_oklab,var(--brand)_8%,transparent)]" : ""
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <Icon className={`h-5 w-5 shrink-0 ${active ? "text-[var(--brand)]" : "text-[var(--muted)]"}`} />
                        <div className="min-w-0">
                          <p className={`truncate text-sm font-medium ${active ? "text-[var(--brand)] font-semibold" : "text-[var(--ink)]"}`}>
                            {item.label}
                          </p>
                          {item.sub && <p className="truncate text-xs text-[var(--muted)]">{item.sub}</p>}
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        {count > 0 && (
                          <span className="rounded-full bg-[var(--accent)] px-2 py-0.5 text-[10px] font-bold text-white">
                            {count}
                          </span>
                        )}
                        <ChevronRight className="h-4 w-4 text-[var(--muted)]/70" />
                      </div>
                    </Link>
                  );
                })}

                {whatsappUrl && (
                  <a
                    href={whatsappUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center justify-between gap-3 px-4 py-3.5 transition active:bg-[var(--paper)]"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <MessageSquare className="h-5 w-5 shrink-0 text-emerald-600" />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-[var(--ink)]">Atendimento no WhatsApp</p>
                        <p className="truncate text-xs text-[var(--muted)]">Abrir conversa externa</p>
                      </div>
                    </div>
                    <ChevronRight className="h-4 w-4 text-[var(--muted)]/70" />
                  </a>
                )}
              </div>

              {/* Footer actions */}
              <div className="flex items-center justify-between gap-3 pt-1 pb-2">
                <div className="flex items-center gap-3 text-xs text-[var(--muted)]">
                  <LegalLink href={privacyUrl} fallback={DEFAULT_PRIVACY_PATH} className="underline">
                    Privacidade
                  </LegalLink>
                  <LegalLink href={termsUrl} fallback={DEFAULT_TERMS_PATH} className="underline">
                    Termos
                  </LegalLink>
                </div>
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="inline-flex items-center gap-1.5 rounded-full bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-700 active:scale-95"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Sair
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
