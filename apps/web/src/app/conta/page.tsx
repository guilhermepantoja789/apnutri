import Link from "next/link";
import {
  Flame,
  UtensilsCrossed,
  CalendarDays,
  CalendarPlus,
  TrendingUp,
  QrCode,
  MessageCircle,
  ArrowRight,
  ChevronRight,
  Sparkles,
  ShieldCheck,
  Clock,
  Camera,
  ChefHat,
  PlayCircle,
  Bell,
  ShoppingBag,
  Star,
  Ticket,
  FlaskConical,
  Pill,
} from "lucide-react";
import { PatientShell } from "@/components/patient-shell";
import { EnablePush } from "@/components/enable-push";
import { QuickHydrationCard } from "@/components/quick-hydration-card";
import { DailyGoalsCheckIn, type DailyGoalCheckInItem } from "@/components/patient/daily-goals-checkin";
import { FoodCollageStrip, MacroSplitBar, ProgressRing } from "@/components/visual-rings";
import { OptimizedImage } from "@/components/optimized-image";
import { requirePatient } from "@/lib/session";
import {
  getActiveMealPlans,
  getPlanVariantDisplayName,
  getWeekdayInTimezone,
  selectActiveMealPlanForWeekday,
} from "@/lib/meal-plans";
import {
  buildDailyRecommendationMenu,
  getCurrentMealSlot,
  getLocalDateKey,
  type MealSlotKey,
} from "@/lib/dish-feed";
import { RECOMMENDATION_CATEGORY_MAP, type RecommendationCategoryKey } from "@/lib/vitrine";
import { computeGoalStreak, getLocalDateParts, prisma, formatWhen } from "@apnutri/db";

const FEED_KIND_META: Record<string, { label: string; badgeClass: string; Icon: typeof Sparkles }> = {
  DISH: { label: "Prato", badgeClass: "bg-emerald-50 text-emerald-800", Icon: UtensilsCrossed },
  RECIPE: { label: "Receita", badgeClass: "bg-emerald-50 text-emerald-800", Icon: ChefHat },
  TIP: { label: "Dica", badgeClass: "bg-amber-50 text-amber-800", Icon: Sparkles },
  VIDEO: { label: "Vídeo", badgeClass: "bg-sky-50 text-sky-800", Icon: PlayCircle },
  NOTICE: { label: "Aviso", badgeClass: "bg-rose-50 text-rose-800", Icon: Bell },
};

function parseMinutes(hhmm?: string | null): number | null {
  if (!hhmm) return null;
  const match = /^(\d{1,2}):(\d{2})/.exec(hhmm.trim());
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

export default async function ContaHome() {
  const session = await requirePatient();
  const now = new Date();
  const startOfDay = new Date(now);
  startOfDay.setHours(0, 0, 0, 0);

  const [
    currentUser,
    nextConfirmed,
    nextRequested,
    activePlans,
    todayLogs,
    todayWater,
    latestPost,
    activeDishes,
    vitrineHighlights,
    thread,
    pendingPixCount,
    labExamsCount,
    labOrdersCount,
    activePrescriptionsCount,
    activeGoals,
  ] = await Promise.all([
      prisma.user.findUnique({
        where: { id: session.user.id },
        select: { lgpdConsentAt: true, timezone: true },
      }),
      prisma.appointment.findFirst({
        where: {
          patientId: session.user.id,
          start: { gte: now },
          status: { in: ["SCHEDULED", "CONFIRMED"] },
        },
        include: { type: true },
        orderBy: { start: "asc" },
      }),
      prisma.appointment.findFirst({
        where: {
          patientId: session.user.id,
          start: { gte: now },
          status: "REQUESTED",
        },
        include: { type: true },
        orderBy: { start: "asc" },
      }),
      getActiveMealPlans(session.user.id),
      prisma.foodLogEntry.findMany({
        where: { patientId: session.user.id, loggedAt: { gte: startOfDay } },
        include: {
          food: { select: { id: true, name: true, imagePath: true, category: true } },
        },
        orderBy: { loggedAt: "desc" },
      }),
      prisma.hydrationLog.aggregate({
        where: { patientId: session.user.id, loggedAt: { gte: startOfDay } },
        _sum: { amountMl: true },
      }),
      prisma.feedPost.findFirst({
        where: { published: true, archived: false, kind: { not: "DISH" } },
        orderBy: [{ pinned: "desc" }, { createdAt: "desc" }],
      }),
      prisma.feedPost.findMany({
        where: { kind: "DISH", published: true, archived: false },
        select: {
          id: true,
          kind: true,
          title: true,
          mealSlot: true,
          coverPath: true,
          pinned: true,
          published: true,
          archived: true,
          energyKcal: true,
          proteinG: true,
          carbsG: true,
          fatG: true,
          prepTimeMin: true,
          portionLabel: true,
          createdAt: true,
        },
        orderBy: [{ pinned: "desc" }, { createdAt: "desc" }],
        take: 60,
      }),
      prisma.recommendationItem.findMany({
        where: { published: true, archived: false },
        select: {
          id: true,
          title: true,
          brand: true,
          category: true,
          coverPath: true,
          couponCode: true,
          priceHint: true,
          featured: true,
        },
        orderBy: [{ featured: "desc" }, { sortOrder: "asc" }, { createdAt: "desc" }],
        take: 8,
      }),
      prisma.directThread.findUnique({ where: { patientId: session.user.id } }),
      prisma.appointment.count({
        where: {
          patientId: session.user.id,
          paymentStatus: { in: ["PENDING", "REJECTED"] },
          pixPayload: { not: null },
          status: { not: "CANCELLED" },
        },
      }),
      prisma.labExamRecord.count({
        where: {
          patientId: session.user.id,
          releasedToPatient: true,
        },
      }),
      prisma.labExamOrder.count({
        where: { patientId: session.user.id },
      }),
      prisma.prescription.count({
        where: { patientId: session.user.id, isActive: true },
      }),
      prisma.goal.findMany({
        where: { patientId: session.user.id, status: "active" },
        include: {
          checkIns: {
            where: { completed: true },
            select: { date: true },
            orderBy: { date: "desc" },
            take: 180,
          },
        },
        orderBy: { createdAt: "asc" },
      }),
    ]);

  const todayWeekday = getWeekdayInTimezone(now, currentUser?.timezone);
  const todayYmd = getLocalDateParts(now, currentUser?.timezone).ymd;
  const dailyGoals: DailyGoalCheckInItem[] = activeGoals.map((g) => {
    const streak = computeGoalStreak(
      g.checkIns.map((c) => c.date),
      todayYmd,
    );
    return {
      id: g.id,
      title: g.title,
      target: g.target,
      frequency: g.frequency,
      icon: g.icon,
      completedToday: streak.completedToday,
      currentStreak: streak.currentStreak,
      longestStreak: streak.longestStreak,
      last7DaysCount: streak.last7DaysCount,
      last14DaysRate: streak.last14DaysRate,
    };
  });
  const plan = selectActiveMealPlanForWeekday(activePlans, todayWeekday);
  const next = nextConfirmed || nextRequested;

  const kcalToday = Math.round(todayLogs.reduce((a, b) => a + b.energyKcal, 0));
  const proteinToday = Math.round(todayLogs.reduce((a, b) => a + b.proteinG, 0));
  const carbsToday = Math.round(todayLogs.reduce((a, b) => a + b.carbsG, 0));
  const fatToday = Math.round(todayLogs.reduce((a, b) => a + b.fatG, 0));
  const kcalGoal = Math.round(plan?.targetKcal || 1900);
  const kcalPct = Math.min(100, Math.round((kcalToday / Math.max(1, kcalGoal)) * 100));
  const kcalRemaining = Math.max(0, kcalGoal - kcalToday);

  const waterToday = todayWater._sum.amountMl || 0;
  const waterGoal = plan?.waterMl || 2000;
  const firstName = session.user.name?.split(" ")[0] || "você";

  const todayLabel = now.toLocaleDateString("pt-BR", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });

  // Deduplicated photos captured today (plate photos first, then food catalog photos)
  const todayVisualMeals = (() => {
    const seen = new Set<string>();
    const list: Array<{ id: string; src: string; mealName: string; label: string; kcal: number; isPlate: boolean }> =
      [];
    for (const entry of todayLogs) {
      const src = entry.photoPath || entry.food?.imagePath || null;
      if (!src || seen.has(src)) continue;
      seen.add(src);
      list.push({
        id: entry.id,
        src,
        mealName: entry.mealName,
        label: entry.food?.name || entry.customLabel || entry.mealName,
        kcal: Math.round(entry.energyKcal),
        isPlate: Boolean(entry.photoPath),
      });
    }
    return list.sort((a, b) => Number(b.isPlate) - Number(a.isPlate)).slice(0, 6);
  })();

  // Deduplicated foods from the active plan for the visual collage strip
  const planCollageItems = (() => {
    if (!plan) return [];
    const seen = new Set<string>();
    const items: Array<{ id: string; name: string; imagePath?: string | null; category?: string | null }> = [];
    for (const meal of plan.meals) {
      for (const it of meal.items) {
        if (!it.food) continue;
        if (seen.has(it.food.id)) continue;
        seen.add(it.food.id);
        items.push({
          id: it.food.id,
          name: it.food.name,
          imagePath: it.food.imagePath,
          category: it.food.category,
        });
      }
    }
    return items;
  })();

  // Highlight the next upcoming meal by schedule time
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const nextMeal =
    plan?.meals.find((m) => {
      const mins = parseMinutes(m.time);
      return mins !== null && mins >= nowMinutes - 30;
    }) ||
    plan?.meals[0] ||
    null;

  const latestKind = latestPost ? FEED_KIND_META[latestPost.kind] || FEED_KIND_META.TIP : null;

  const todayDateKey = getLocalDateKey(now);
  const currentMealSlot = getCurrentMealSlot(now);
  const dailyDishHighlights = buildDailyRecommendationMenu(
    activeDishes.map((d) => ({ ...d, mealSlot: d.mealSlot as MealSlotKey | null })),
    todayDateKey,
  )
    .filter((entry) => entry.featured !== null)
    .sort((a, b) => Number(b.slot === currentMealSlot) - Number(a.slot === currentMealSlot));

  return (
    <PatientShell>
      <div className="space-y-4 sm:space-y-5">
        {/* Desktop heading (mobile uses top app bar) */}
        <div className="hidden md:flex md:items-end md:justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[var(--muted)] capitalize">{todayLabel}</p>
            <h1 className="font-heading text-4xl text-[var(--ink)]">Olá, {firstName}</h1>
          </div>
          <Link href="/conta/diario" className="btn btn-primary btn-sm">
            <Camera className="h-4 w-4" />
            Registrar refeição
          </Link>
        </div>

        {/* Mobile subtle date subtitle */}
        <p className="text-xs font-semibold uppercase tracking-wider text-[var(--muted)] capitalize md:hidden">
          {todayLabel}
        </p>

        {/* Actionable alert pills */}
        {(!currentUser?.lgpdConsentAt || (thread && thread.unreadByPatient > 0) || pendingPixCount > 0) && (
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
            {!currentUser?.lgpdConsentAt && (
              <Link
                href="/conta/dados"
                className="card-interactive flex min-w-0 flex-1 items-center justify-between gap-3 rounded-2xl border border-[color-mix(in_oklab,var(--brand)_28%,transparent)] bg-[color-mix(in_oklab,var(--brand)_8%,var(--surface))] px-3.5 py-3 text-sm sm:px-4"
              >
                <span className="flex min-w-0 items-center gap-2.5 font-semibold text-[var(--ink)]">
                  <ShieldCheck className="h-4 w-4 shrink-0 text-[var(--brand)]" />
                  <span className="break-words leading-snug">Confirme seu consentimento LGPD</span>
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-[var(--muted)]" />
              </Link>
            )}
            {thread && thread.unreadByPatient > 0 && (
              <Link
                href="/conta/chat"
                className="card-interactive flex min-w-0 flex-1 items-center justify-between gap-3 rounded-2xl border border-[color-mix(in_oklab,var(--accent)_30%,transparent)] bg-[color-mix(in_oklab,var(--accent)_10%,var(--surface))] px-3.5 py-3 text-sm sm:px-4"
              >
                <span className="flex min-w-0 items-center gap-2.5 font-semibold text-[var(--ink)]">
                  <MessageCircle className="h-4 w-4 shrink-0 text-[var(--accent)]" />
                  <span className="break-words leading-snug">{thread.unreadByPatient} nova(s) mensagem(ns) da nutri</span>
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-[var(--muted)]" />
              </Link>
            )}
            {pendingPixCount > 0 && (
              <Link
                href="/conta/pagamentos"
                className="card-interactive flex min-w-0 flex-1 items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50/90 px-3.5 py-3 text-sm sm:px-4"
              >
                <span className="flex min-w-0 items-center gap-2.5 font-semibold text-amber-950">
                  <QrCode className="h-4 w-4 shrink-0 text-amber-700" />
                  <span className="break-words leading-snug">Pix pendente de envio ({pendingPixCount})</span>
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-amber-700" />
              </Link>
            )}
          </div>
        )}

        {/* Daily Energy Ring + Hydration Ring Bento */}
        <div className="grid gap-3.5 md:grid-cols-2">
          <div className="card relative overflow-hidden p-4 sm:p-5 flex flex-col justify-between gap-4">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -right-10 -top-10 h-28 w-28 rounded-full bg-[var(--brand)]/10 blur-2xl"
            />

            <div className="relative flex items-center justify-between gap-3">
              <div className="min-w-0 space-y-1">
                <div className="flex items-center gap-1.5">
                  <span className="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-[color-mix(in_oklab,var(--brand)_14%,transparent)] text-[var(--brand)]">
                    <Flame className="h-3.5 w-3.5" />
                  </span>
                  <p className="text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">Energia hoje</p>
                </div>
                <p className="font-heading text-2xl leading-tight text-[var(--ink)] tabular-nums">
                  {kcalToday}{" "}
                  <span className="font-body text-xs font-normal text-[var(--muted)]">/ {kcalGoal} kcal</span>
                </p>
                <p className="text-xs text-[var(--muted)]">
                  {kcalToday >= kcalGoal
                    ? "Meta energética do dia alcançada"
                    : `Restam ${kcalRemaining} kcal previstas`}
                </p>
              </div>

              <ProgressRing
                valuePct={kcalPct}
                size={68}
                strokeWidth={6.5}
                color="var(--brand)"
                ariaLabel={`Energia consumida em ${kcalPct}%`}
              >
                <span className="text-xs font-bold tabular-nums text-[var(--ink)]">{kcalPct}%</span>
              </ProgressRing>
            </div>

            <MacroSplitBar proteinG={proteinToday} carbsG={carbsToday} fatG={fatToday} />

            <Link href="/conta/diario" className="btn btn-primary btn-sm w-full">
              Registrar refeição
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <QuickHydrationCard initialWaterMl={waterToday} goalMl={waterGoal} />
        </div>

        {/* Interactive Daily Goals / Habits Check-in Widget */}
        <DailyGoalsCheckIn initialGoals={dailyGoals} todayYmd={todayYmd} />

        {/* Today's Visual Plate Strip (shown whenever there are real food/plate photos today) */}
        {todayVisualMeals.length > 0 && (
          <section className="space-y-2.5">
            <div className="flex items-center justify-between gap-2 px-0.5">
              <div className="flex min-w-0 items-center gap-1.5">
                <Camera className="h-4 w-4 shrink-0 text-[var(--brand)]" />
                <h2 className="font-heading truncate text-lg text-[var(--ink)]">Registros visuais de hoje</h2>
              </div>
              <Link href="/conta/diario" className="shrink-0 text-xs font-semibold text-[var(--brand)] hover:underline">
                Ver diário
              </Link>
            </div>
            <div className="no-scrollbar flex gap-3 overflow-x-auto pb-1">
              {todayVisualMeals.map((item, idx) => (
                <div key={item.id} className="w-40 shrink-0 sm:w-44">
                  <div className="card overflow-hidden">
                    <div className="relative aspect-[4/3] w-full">
                      <OptimizedImage
                        src={item.src}
                        alt={item.label}
                        width={400}
                        fit="cover"
                        priority={idx < 2}
                        zoomable
                        caption={`${item.mealName} · ${item.label}${item.kcal > 0 ? ` (${item.kcal} kcal)` : ""}`}
                        className="h-full w-full"
                      />
                      <span className="glass-badge pointer-events-none absolute left-2 top-2 max-w-[85%] truncate rounded-full px-2 py-0.5 text-[10px] font-semibold">
                        {item.mealName}
                      </span>
                    </div>
                    <div className="px-2.5 py-2">
                      <p className="truncate text-xs font-semibold text-[var(--ink)]">{item.label}</p>
                      <p className="text-[11px] tabular-nums text-[var(--muted)]">
                        {item.kcal > 0 ? `${item.kcal} kcal` : "Foto registrada"}
                      </p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Daily Dish Recommendations Visual Showcase */}
        {dailyDishHighlights.length > 0 && (
          <section className="space-y-2.5">
            <div className="flex items-center justify-between gap-2 px-0.5">
              <div className="flex min-w-0 items-center gap-1.5">
                <ChefHat className="h-4 w-4 shrink-0 text-[var(--brand)]" />
                <h2 className="font-heading truncate text-lg text-[var(--ink)]">Recomendações de pratos hoje</h2>
              </div>
              <Link href="/conta/feed" className="shrink-0 text-xs font-semibold text-[var(--brand)] hover:underline">
                Ver cardápio
              </Link>
            </div>
            <div className="no-scrollbar flex gap-3 overflow-x-auto pb-1">
              {dailyDishHighlights.map(({ slot, meta, featured }, idx) => {
                const dish = featured!;
                const isNow = slot === currentMealSlot;
                return (
                  <Link
                    key={slot}
                    href={`/conta/feed?refeicao=${slot}&prato=${dish.id}`}
                    className="card card-interactive w-52 shrink-0 overflow-hidden sm:w-56"
                  >
                    <div className="relative aspect-[4/3] w-full bg-[var(--paper)]">
                      {dish.coverPath ? (
                        <OptimizedImage
                          src={dish.coverPath}
                          alt={dish.title}
                          width={400}
                          fit="cover"
                          priority={idx < 2}
                          className="h-full w-full"
                        />
                      ) : (
                        <div
                          className={`flex h-full w-full items-center justify-center bg-gradient-to-br ${meta.gradientClass}`}
                        >
                          <ChefHat className="h-7 w-7 text-[var(--brand)]/70" />
                        </div>
                      )}
                      <span className="glass-badge pointer-events-none absolute left-2 top-2 inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-semibold">
                        {isNow && <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />}
                        {isNow ? `Agora · ${meta.shortLabel}` : meta.shortLabel}
                      </span>
                      {dish.energyKcal != null && (
                        <span className="glass-badge pointer-events-none absolute bottom-2 left-2 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold tabular-nums">
                          <Flame className="h-3 w-3 text-amber-300" />
                          {Math.round(dish.energyKcal)} kcal
                        </span>
                      )}
                    </div>
                    <div className="space-y-1 px-3 py-2.5">
                      <p className="line-clamp-1 text-xs font-semibold text-[var(--ink)]">{dish.title}</p>
                      <p className="text-[11px] tabular-nums text-[var(--muted)]">
                        {dish.proteinG != null || dish.carbsG != null || dish.fatG != null
                          ? `P ${dish.proteinG ?? 0}g · C ${dish.carbsG ?? 0}g · G ${dish.fatG ?? 0}g`
                          : dish.portionLabel || "Toque para ver ficha"}
                      </p>
                    </div>
                  </Link>
                );
              })}
            </div>
          </section>
        )}

        {/* Vitrine de Suplementos & Indicações Visual Showcase */}
        {vitrineHighlights.length > 0 && (
          <section className="space-y-2.5">
            <div className="flex items-center justify-between gap-2 px-0.5">
              <div className="flex min-w-0 items-center gap-1.5">
                <ShoppingBag className="h-4 w-4 shrink-0 text-[var(--accent)]" />
                <h2 className="font-heading truncate text-lg text-[var(--ink)]">Vitrine & indicações da nutri</h2>
              </div>
              <Link href="/conta/vitrine" className="shrink-0 text-xs font-semibold text-[var(--brand)] hover:underline">
                Ver vitrine
              </Link>
            </div>
            <div className="no-scrollbar flex gap-3 overflow-x-auto pb-1">
              {vitrineHighlights.map((item) => {
                const meta = RECOMMENDATION_CATEGORY_MAP[item.category as RecommendationCategoryKey];
                return (
                  <Link
                    key={item.id}
                    href={`/conta/vitrine?item=${item.id}`}
                    className="card card-interactive w-52 shrink-0 overflow-hidden sm:w-56"
                  >
                    <div className="relative aspect-[4/3] w-full bg-[var(--paper)]">
                      {item.coverPath ? (
                        <OptimizedImage
                          src={item.coverPath}
                          alt={item.title}
                          width={400}
                          fit="cover"
                          className="h-full w-full"
                        />
                      ) : (
                        <div
                          className={`flex h-full w-full items-center justify-center bg-gradient-to-br ${meta.gradientClass}`}
                        >
                          <ShoppingBag className="h-7 w-7 text-[var(--brand)]/70" />
                        </div>
                      )}
                      <span className="glass-badge pointer-events-none absolute left-2 top-2 inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-semibold">
                        {item.featured && <Star className="h-2.5 w-2.5 fill-amber-300 text-amber-300" />}
                        {meta.shortLabel}
                      </span>
                      {item.couponCode && (
                        <span className="glass-badge pointer-events-none absolute bottom-2 left-2 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold">
                          <Ticket className="h-3 w-3 text-amber-300" />
                          {item.couponCode}
                        </span>
                      )}
                    </div>
                    <div className="space-y-0.5 px-3 py-2.5">
                      {item.brand && (
                        <p className="truncate text-[10px] font-bold uppercase tracking-wider text-[var(--brand)]">
                          {item.brand}
                        </p>
                      )}
                      <p className="line-clamp-1 text-xs font-semibold text-[var(--ink)]">{item.title}</p>
                      <p className="truncate text-[11px] text-[var(--muted)]">
                        {item.priceHint || "Toque para ver orientação"}
                      </p>
                    </div>
                  </Link>
                );
              })}
            </div>
          </section>
        )}

        {/* Fast 4-tile Shortcuts */}
        <div className="grid grid-cols-4 gap-2 sm:gap-3">
          {[
            { href: "/conta/evolucao", label: "Evolução", icon: TrendingUp, tint: "bg-emerald-50 text-emerald-700" },
            { href: "/conta/agenda", label: "Agendar", icon: CalendarPlus, tint: "bg-amber-50 text-amber-700" },
            { href: "/conta/feed", label: "Cardápio", icon: ChefHat, tint: "bg-sky-50 text-sky-700" },
            { href: "/conta/pagamentos", label: "Pix", icon: QrCode, tint: "bg-violet-50 text-violet-700" },
          ].map((tile) => {
            const Icon = tile.icon;
            return (
              <Link
                key={tile.href}
                href={tile.href}
                className="card card-interactive flex min-w-0 flex-col items-center justify-center gap-1.5 px-1.5 py-3 text-center sm:px-2 sm:py-3.5"
              >
                <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl ${tile.tint}`}>
                  <Icon className="h-5 w-5" />
                </div>
                <span className="max-w-full truncate text-[11px] font-semibold leading-tight text-[var(--ink)] sm:text-xs">
                  {tile.label}
                </span>
              </Link>
            );
          })}
        </div>

        {/* Meal Plan (with real food photo collage) + Next Appointment */}
        <div className="grid gap-3.5 md:grid-cols-2">
          <Link
            href="/conta/plano"
            className="card card-interactive group flex flex-col justify-between gap-3.5 p-4 sm:p-5"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[color-mix(in_oklab,var(--brand)_12%,transparent)] text-[var(--brand)]">
                  <UtensilsCrossed className="h-5 w-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-medium text-[var(--muted)]">
                    {activePlans.length > 1 && plan
                      ? `Plano de hoje · ${getPlanVariantDisplayName(plan)}`
                      : "Plano alimentar ativo"}
                  </p>
                  <p className="font-heading line-clamp-2 break-words text-lg leading-snug text-[var(--ink)]">
                    {plan?.title || "Ainda não publicado"}
                  </p>
                </div>
              </div>
              <ChevronRight className="h-5 w-5 shrink-0 text-[var(--muted)] transition group-hover:translate-x-0.5" />
            </div>

            {plan && planCollageItems.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl bg-[var(--paper)]/75 px-3 py-2.5">
                <div className="shrink-0">
                  <FoodCollageStrip items={planCollageItems} max={4} size="sm" />
                </div>
                {nextMeal && (
                  <div className="min-w-0 flex-1 text-right">
                    <p className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-[var(--brand)]">
                      <Clock className="h-3 w-3 shrink-0" />
                      {nextMeal.time ? `Próxima · ${nextMeal.time}` : "Em destaque"}
                    </p>
                    <p className="truncate text-xs font-semibold text-[var(--ink)]">{nextMeal.name}</p>
                  </div>
                )}
              </div>
            )}

            <p className="text-xs leading-relaxed text-[var(--muted)]">
              {plan
                ? `${plan.meals.length} refeições · trocas inteligentes, receitas e lista de compras offline`
                : "Seu plano aparecerá aqui assim que a nutricionista publicar após a consulta."}
            </p>
          </Link>

          <div className="card flex flex-col justify-between gap-3 p-4 sm:p-5">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[color-mix(in_oklab,var(--accent)_14%,transparent)] text-[var(--accent)]">
                  <CalendarDays className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-medium text-[var(--muted)]">
                    {next?.status === "REQUESTED" ? "Solicitação aguardando confirmação" : "Próxima consulta"}
                  </p>
                  {next ? (
                    <>
                      <p className="font-heading break-words text-lg leading-snug text-[var(--ink)]">{formatWhen(next.start)}</p>
                      <p className="line-clamp-2 break-words text-xs text-[var(--muted)]">{next.type.name}</p>
                    </>
                  ) : (
                    <p className="text-sm font-semibold text-[var(--ink)]">Nenhuma consulta marcada</p>
                  )}
                </div>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <Link href="/conta/agenda" className="btn btn-ghost btn-sm flex-1">
                {next ? "Remarcar / Nova" : "Agendar agora"}
              </Link>
              <Link href="/conta/consultas" className="btn btn-outline btn-sm">
                Histórico
              </Link>
            </div>
          </div>
        </div>

        {/* Prescriptions & Lab Exams Quick Entry Cards */}
        <div className="grid gap-3 md:grid-cols-2">
          <Link
            href="/conta/prescricoes"
            className="card card-interactive group flex items-center justify-between gap-3 p-4 sm:px-5"
          >
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-violet-50 text-violet-700">
                <Pill className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <p className="font-heading text-base leading-snug text-[var(--ink)]">
                  Minhas Prescrições / Suplementos
                </p>
                <p className="truncate text-xs text-[var(--muted)]">
                  {activePrescriptionsCount > 0
                    ? `${activePrescriptionsCount} receituário(s) ativo(s) · posologia por horário e PDF`
                    : "Suplementos, manipulados e receituário digital em PDF"}
                </p>
              </div>
            </div>
            <ChevronRight className="h-5 w-5 shrink-0 text-[var(--muted)] transition group-hover:translate-x-0.5" />
          </Link>

          <Link
            href="/conta/exames"
            className="card card-interactive group flex items-center justify-between gap-3 p-4 sm:px-5"
          >
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-teal-700">
                <FlaskConical className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <p className="font-heading text-base leading-snug text-[var(--ink)]">
                  Exames Laboratoriais
                </p>
                <p className="truncate text-xs text-[var(--muted)]">
                  {labOrdersCount > 0 || labExamsCount > 0
                    ? `${labOrdersCount} pedido(s) em PDF · ${labExamsCount} exame(s) liberado(s)`
                    : "Pedidos de exames em PDF, resultados e envio de laudos"}
                </p>
              </div>
            </div>
            <ChevronRight className="h-5 w-5 shrink-0 text-[var(--muted)] transition group-hover:translate-x-0.5" />
          </Link>
        </div>

        {/* Clinic Feed Highlight (showcasing real coverPath when available) */}
        {latestPost && latestKind && (
          <article className="card overflow-hidden">
            {latestPost.coverPath ? (
              <div className="relative aspect-[16/9] max-h-60 w-full bg-[var(--paper)]">
                <OptimizedImage
                  src={latestPost.coverPath}
                  alt={latestPost.title}
                  width={800}
                  fit="cover"
                  zoomable
                  caption={latestPost.title}
                  className="h-full w-full"
                />
                <div className="pointer-events-none absolute inset-x-0 top-0 flex items-center justify-between gap-2 p-3">
                  <span className="glass-badge inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-semibold uppercase tracking-wide">
                    <Sparkles className="h-3 w-3" />
                    Novidade · {latestKind.label}
                  </span>
                </div>
              </div>
            ) : null}

            <div className="p-4 sm:p-5 space-y-3">
              {!latestPost.coverPath && (
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide ${latestKind.badgeClass}`}
                  >
                    <latestKind.Icon className="h-3 w-3" />
                    Novidade · {latestKind.label}
                  </span>
                  <Link href="/conta/feed" className="text-xs font-semibold text-[var(--brand)] hover:underline">
                    Ver tudo
                  </Link>
                </div>
              )}

              <div className="min-w-0">
                <h2 className="font-heading break-words [overflow-wrap:anywhere] text-xl leading-snug text-[var(--ink)]">
                  {latestPost.title}
                </h2>
                <p className="mt-1 line-clamp-2 break-words [overflow-wrap:anywhere] text-sm leading-relaxed text-[var(--muted)]">
                  {latestPost.bodyMd}
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-2">
                  <Link href="/conta/feed" className="btn btn-ghost btn-sm">
                    Ler no Feed
                  </Link>
                  <Link href="/conta/comunidade" className="btn btn-outline btn-sm">
                    Comunidade
                  </Link>
                </div>
                {latestPost.coverPath && (
                  <Link href="/conta/feed" className="shrink-0 text-xs font-semibold text-[var(--brand)] hover:underline">
                    Ver tudo
                  </Link>
                )}
              </div>
            </div>
          </article>
        )}

        <EnablePush />
      </div>
    </PatientShell>
  );
}
