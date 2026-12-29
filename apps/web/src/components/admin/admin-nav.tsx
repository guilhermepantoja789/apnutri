"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, useEffect } from "react";
import {
  LayoutDashboard,
  ShieldCheck,
  Users,
  Palette,
  QrCode,
  Megaphone,
  Plug,
  CalendarSync,
  Lock,
  CalendarDays,
  UserRound,
  MessageSquare,
  Clock3,
  CalendarClock,
  ClipboardList,
  FileHeart,
  Apple,
  BookOpen,
  Pill,
  Newspaper,
  ShoppingBag,
  Trophy,
  Workflow,
  Menu,
  X,
  ExternalLink,
  LogOut,
  LayoutGrid,
} from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { getInitials } from "@/lib/admin-labels";
import { vibrateLight } from "@/lib/device";

export interface AdminNavBadges {
  setupPending: number;
  unreadMessages: number;
  pendingPix: number;
  activeWaitlist: number;
}

export interface AdminNavUser {
  name: string;
  email: string;
  role: "ADMIN" | "NUTRITIONIST" | "SECRETARY";
  twoFactorEnabled: boolean;
}

interface NavItem {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  badgeKey?: keyof AdminNavBadges;
  badgeTone?: "warn" | "accent";
  exact?: boolean;
  adminOnly?: boolean;
  receptionAllowed?: boolean;
}

interface NavGroup {
  title: string;
  items: NavItem[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    title: "Visão Geral",
    items: [
      { href: "/admin", label: "Painel", icon: LayoutDashboard, exact: true, receptionAllowed: true },
      { href: "/admin/setup", label: "Setup & Saúde", icon: ShieldCheck, badgeKey: "setupPending", badgeTone: "warn", adminOnly: true },
    ],
  },
  {
    title: "Gestão & Sistema",
    items: [
      { href: "/admin/usuarios", label: "Usuários", icon: Users, adminOnly: true },
      { href: "/admin/aparencia", label: "Aparência & Site", icon: Palette, adminOnly: true },
      { href: "/admin/pix", label: "Pix & Pagamentos", icon: QrCode, adminOnly: true },
      { href: "/admin/marketing", label: "Marketing & LGPD", icon: Megaphone, adminOnly: true },
      { href: "/admin/integracoes", label: "Integrações & IA", icon: Plug, adminOnly: true },
      { href: "/admin/calendario", label: "Google Calendar", icon: CalendarSync, receptionAllowed: true },
      { href: "/admin/configuracoes", label: "Segurança (2FA)", icon: Lock, receptionAllowed: true },
    ],
  },
  {
    title: "Atendimento Clínico",
    items: [
      { href: "/admin/agenda", label: "Agenda", icon: CalendarDays, badgeKey: "pendingPix", badgeTone: "warn", receptionAllowed: true },
      { href: "/admin/pacientes", label: "Pacientes", icon: UserRound, receptionAllowed: true },
      { href: "/admin/mensagens", label: "Mensagens 1:1", icon: MessageSquare, badgeKey: "unreadMessages", badgeTone: "accent" },
      { href: "/admin/espera", label: "Lista de Espera", icon: Clock3, badgeKey: "activeWaitlist", badgeTone: "accent", receptionAllowed: true },
      { href: "/admin/disponibilidade", label: "Horários & Bloqueios", icon: CalendarClock, receptionAllowed: true },
      { href: "/admin/tipos", label: "Tipos de Consulta", icon: ClipboardList },
      { href: "/admin/anamnese", label: "Anamnese", icon: FileHeart },
    ],
  },
  {
    title: "Nutrição & Conteúdo",
    items: [
      { href: "/admin/alimentos", label: "Alimentos", icon: Apple },
      { href: "/admin/templates", label: "Templates", icon: BookOpen },
      { href: "/admin/receituario", label: "Receituário & Fórmulas", icon: Pill },
      { href: "/admin/feed", label: "Feed & Cardápio", icon: Newspaper },
      { href: "/admin/comunidade", label: "Comunidade", icon: Trophy },
      { href: "/admin/vitrine", label: "Vitrine & Indicações", icon: ShoppingBag },
      { href: "/admin/fluxos", label: "Fluxos (Bot)", icon: Workflow, adminOnly: true },
    ],
  },
];

const MOBILE_BOTTOM_TABS: NavItem[] = [
  { href: "/admin", label: "Painel", icon: LayoutDashboard, exact: true },
  { href: "/admin/agenda", label: "Agenda", icon: CalendarDays, badgeKey: "pendingPix", badgeTone: "warn" },
  { href: "/admin/pacientes", label: "Pacientes", icon: UserRound },
  { href: "/admin/mensagens", label: "Chat", icon: MessageSquare, badgeKey: "unreadMessages", badgeTone: "accent" },
];

const SECRETARY_MOBILE_BOTTOM_TABS: NavItem[] = [
  { href: "/admin", label: "Painel", icon: LayoutDashboard, exact: true },
  { href: "/admin/agenda", label: "Agenda", icon: CalendarDays, badgeKey: "pendingPix", badgeTone: "warn" },
  { href: "/admin/espera", label: "Espera", icon: Clock3, badgeKey: "activeWaitlist", badgeTone: "accent" },
  { href: "/admin/pacientes", label: "Pacientes", icon: UserRound },
];

export function AdminNav({
  clinicName,
  logoUrl,
  user,
  badges,
  children,
}: {
  clinicName: string;
  logoUrl?: string | null;
  user: AdminNavUser;
  badges: AdminNavBadges;
  children?: React.ReactNode;
}) {
  const pathname = usePathname() || "/admin";
  const [mobileOpen, setMobileOpen] = useState(false);
  const isAdmin = user.role === "ADMIN";
  const isSecretary = user.role === "SECRETARY";
  const mobileBottomTabs = isSecretary ? SECRETARY_MOBILE_BOTTOM_TABS : MOBILE_BOTTOM_TABS;
  const visibleGroups = NAV_GROUPS.map((group) => ({
    ...group,
    title:
      isSecretary && group.title === "Atendimento Clínico"
        ? "Recepção & Agenda"
        : !isAdmin && group.title === "Gestão & Sistema"
          ? "Conta & Segurança"
          : group.title,
    items: group.items.filter((item) => {
      if (isSecretary) return Boolean(item.receptionAllowed);
      return isAdmin || !item.adminOnly;
    }),
  })).filter((group) => group.items.length > 0);

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!mobileOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mobileOpen]);

  function isActive(item: NavItem) {
    if (item.exact) return pathname === item.href;
    return pathname === item.href || pathname.startsWith(`${item.href}/`);
  }

  const isMenuRouteActive = !mobileBottomTabs.some((t) => isActive(t));

  function signOut() {
    vibrateLight(12);
    void authClient.signOut({
      fetchOptions: {
        onSuccess: () => {
          window.location.href = "/";
        },
      },
    });
  }

  const sidebarContent = (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between gap-2 border-b border-[color-mix(in_oklab,var(--ink)_8%,transparent)] px-4 pb-4 pt-[calc(env(safe-area-inset-top,0px)+1rem)]">
        <Link href="/admin" className="flex min-w-0 items-center gap-2.5">
          {logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={logoUrl} alt="" className="h-9 w-9 shrink-0 rounded-xl object-cover shadow-sm" />
          ) : (
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--brand)] text-sm font-bold text-white shadow-sm">
              {clinicName.slice(0, 1).toUpperCase()}
            </span>
          )}
          <div className="min-w-0">
            <p className="font-heading truncate text-xl leading-tight text-[var(--ink)]">{clinicName}</p>
            <p className="text-[11px] font-medium uppercase tracking-wider text-[var(--muted)]">
              {isAdmin ? "Painel Admin" : isSecretary ? "Recepção" : "Painel Clínico"}
            </p>
          </div>
        </Link>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="btn-icon bg-[var(--paper)] text-[var(--muted)] lg:hidden"
          aria-label="Fechar menu"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav className="admin-scroll pwa-scroll space-y-5 px-3 py-4" aria-label="Navegação administrativa">
        {visibleGroups.map((group) => (
          <div key={group.title}>
            <p className="mb-1.5 px-2.5 text-[10px] font-bold uppercase tracking-wider text-[var(--muted)]/85">
              {group.title}
            </p>
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = isActive(item);
                const count = item.badgeKey ? badges[item.badgeKey] : 0;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => vibrateLight(8)}
                    className={`group flex min-h-[40px] items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-[13px] font-medium transition ${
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
                          active
                            ? "bg-white/25 text-white"
                            : item.badgeTone === "warn"
                              ? "bg-amber-100 text-amber-900"
                              : "bg-[var(--accent)] text-white"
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

      <div className="border-t border-[color-mix(in_oklab,var(--ink)_8%,transparent)] px-3 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))] space-y-2">
        <div className="flex items-center gap-2.5 rounded-xl bg-[var(--paper)]/80 px-2.5 py-2">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--brand)] text-xs font-bold text-white">
            {getInitials(user.name)}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-semibold text-[var(--ink)]">{user.name}</p>
            <p className="truncate text-[11px] text-[var(--muted)]">{user.email}</p>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <Link
            href="/"
            target="_blank"
            className="flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-[color-mix(in_oklab,var(--ink)_10%,transparent)] bg-white/70 px-2.5 py-1.5 text-xs font-medium text-[var(--ink)] hover:bg-white"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            Ver site
          </Link>
          <button
            type="button"
            onClick={signOut}
            className="flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl border border-[color-mix(in_oklab,var(--ink)_10%,transparent)] bg-white/70 px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50"
            title="Sair da conta"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sair
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="pwa-frame lg:flex-row">
      {/* Solid fixed cap across the iOS notch/Dynamic Island safe area */}
      <div className="safe-top-shield lg:hidden" aria-hidden="true" />

      {/* Desktop sticky sidebar */}
      <aside className="hidden h-full w-64 shrink-0 border-r border-[color-mix(in_oklab,var(--ink)_8%,transparent)] bg-[var(--surface)] lg:block">
        {sidebarContent}
      </aside>

      {/* Mobile Native Top Bar — solid opaque surface to avoid iOS frosted/gradient safe-area artifacts */}
      <header className="pt-safe px-safe shrink-0 border-b border-[color-mix(in_oklab,var(--ink)_8%,transparent)] bg-[var(--surface)] lg:hidden z-30">
        <div className="flex h-14 items-center justify-between gap-3 px-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              onClick={() => {
                vibrateLight(8);
                setMobileOpen(true);
              }}
              className="btn-icon -ml-1 text-[var(--ink)] hover:bg-[var(--paper)]"
              aria-label="Abrir menu administrativo"
            >
              <Menu className="h-5 w-5" />
            </button>
            <Link href="/admin" className="flex min-w-0 items-center gap-2">
              {logoUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={logoUrl} alt="" className="h-8 w-8 shrink-0 rounded-lg object-cover shadow-xs" />
              )}
              <div className="min-w-0">
                <p className="font-heading truncate text-lg leading-tight text-[var(--ink)]">{clinicName}</p>
                <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--muted)]">
                  {isAdmin ? "Admin" : isSecretary ? "Recepção" : "Nutri"}
                </p>
              </div>
            </Link>
          </div>

          {isAdmin && badges.setupPending > 0 && (
            <Link
              href="/admin/setup"
              className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs font-semibold text-amber-900"
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              {badges.setupPending} pendente{badges.setupPending > 1 ? "s" : ""}
            </Link>
          )}
        </div>
      </header>

      {/* Scrollable Main Content */}
      <main className="pwa-scroll px-safe min-w-0">
        <div className="mx-auto w-full min-w-0 max-w-6xl px-3.5 py-4 pb-10 sm:px-6 lg:px-10 lg:py-8">{children}</div>
      </main>

      {/* Mobile Native Admin Bottom Tab Bar — stays in flow so iOS keyboard focus never shifts inputs */}
      <nav
        aria-label="Atalhos administrativos"
        className="pb-safe px-safe shrink-0 border-t border-[color-mix(in_oklab,var(--ink)_8%,transparent)] bg-[var(--surface)] lg:hidden z-30"
      >
        <div className="grid h-16 grid-cols-5 items-center px-1.5">
          {mobileBottomTabs.map((item) => {
            const Icon = item.icon;
            const active = isActive(item);
            const count = item.badgeKey ? badges[item.badgeKey] : 0;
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
                  <Icon className="h-[20px] w-[20px]" />
                  {count > 0 && (
                    <span className="absolute right-1.5 top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--accent)] px-1 text-[9px] font-bold text-white">
                      {count > 9 ? "9+" : count}
                    </span>
                  )}
                </span>
                <span className={`text-[10px] leading-none ${active ? "font-bold" : "font-medium"}`}>{item.label}</span>
              </Link>
            );
          })}

          <button
            type="button"
            onClick={() => {
              vibrateLight(8);
              setMobileOpen(true);
            }}
            className={`relative flex flex-col items-center justify-center gap-0.5 py-1 transition active:scale-95 ${
              mobileOpen || isMenuRouteActive ? "text-[var(--brand)]" : "text-[var(--muted)]"
            }`}
          >
            <span
              className={`relative flex h-8 w-12 items-center justify-center rounded-full transition-colors ${
                mobileOpen || isMenuRouteActive ? "bg-[color-mix(in_oklab,var(--brand)_14%,transparent)]" : ""
              }`}
            >
              <LayoutGrid className="h-[20px] w-[20px]" />
              {(isAdmin ? badges.setupPending : 0) + badges.activeWaitlist > 0 && (
                <span className="absolute right-2 top-1 h-2 w-2 rounded-full bg-amber-500" />
              )}
            </span>
            <span className={`text-[10px] leading-none ${mobileOpen || isMenuRouteActive ? "font-bold" : "font-medium"}`}>
              Menu
            </span>
          </button>
        </div>
      </nav>

      {/* Mobile drawer overlay */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden" role="dialog" aria-modal="true" aria-label="Menu administrativo">
          <div
            className="fixed inset-0 bg-black/40 backdrop-blur-[2px] animate-fade-in"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 flex h-full w-76 max-w-[86vw] flex-col bg-[var(--surface)] shadow-2xl">
            {sidebarContent}
          </aside>
        </div>
      )}
    </div>
  );
}
