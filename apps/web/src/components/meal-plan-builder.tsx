"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Activity,
  AlertTriangle,
  ArrowDown,
  ArrowLeftRight,
  ArrowRightLeft,
  ArrowUp,
  BookmarkPlus,
  BookOpen,
  BookOpenText,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Copy,
  FolderInput,
  Layers,
  ListChecks,
  MessageSquareText,
  PauseCircle,
  Plus,
  Save,
  Search,
  Send,
  ShieldCheck,
  ShoppingCart,
  Sparkles,
  Trash2,
  UtensilsCrossed,
  X,
} from "lucide-react";
import {
  buildShoppingList,
  CLINICAL_FILTER_OPTIONS,
  evaluateMicronutrients,
  nutrientsForGrams,
  summarizeMealPlan,
  type ClinicalFilterKey,
  type DriSex,
  type FoodMeasureRef,
  type MealItemCalcMode,
} from "@apnutri/nutrition";
import { AiDraftDialog, AI_SOURCE_LABELS, type AiDraftGeneratedPayload } from "@/components/ai-draft-dialog";
import { DriMicronutrientsPanel } from "@/components/admin/dri-micronutrients-panel";
import { FoodThumbnail } from "@/components/food-thumbnail";
import { MealPortionControls } from "@/components/meal-portion-controls";
import { PdfActionButton } from "@/components/pdf-action-button";
import { ResponsiveDialog } from "@/components/ui/responsive-dialog";
import {
  computeSubstitutionGroupPortionEstimate,
  formatPortionsLabel,
  scaleEquivalentEstimate,
  toMealItemCalcInput,
  type EquivalentGroupOption,
} from "@/lib/equivalent-groups";
import {
  formatQuantityPtBr,
  formatWeekdaysLabel,
  getComplementaryWeekdays,
  getMealPlanStatus,
  normalizeWeekdays,
  suggestCloneVariantLabel,
  VARIANT_LABEL_PRESETS,
  WEEKDAY_OPTIONS,
} from "@/lib/meal-plan-utils";

export interface BuilderFood {
  id: string;
  name: string;
  source: string;
  category: string;
  imagePath?: string | null;
  energyKcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  fiberG: number;
  sodiumMg?: number | null;
  micronutrients?: unknown | null;
  substitutionGroup?: { id: string; name: string; slug: string } | null;
  measures: FoodMeasureRef[];
}

export interface BuilderSubstitution {
  foodId: string;
  food: { id: string; name: string; imagePath?: string | null; category?: string | null; measures?: FoodMeasureRef[] };
  measureId?: string | null;
  measure?: { id: string; label: string; grams: number } | null;
  quantity: number;
  grams: number;
}

export interface BuilderMealItem {
  mode?: MealItemCalcMode;
  foodId?: string | null;
  food?: BuilderFood | null;
  substitutionGroupId?: string | null;
  substitutionGroup?: EquivalentGroupOption | null;
  qualitativeText?: string | null;
  estimatedKcal?: number | null;
  estimatedProteinG?: number | null;
  estimatedCarbsG?: number | null;
  estimatedFatG?: number | null;
  estimatedFiberG?: number | null;
  measureId?: string | null;
  measure?: FoodMeasureRef | null;
  quantity: number;
  grams: number;
  notes?: string | null;
  substitutions: BuilderSubstitution[];
}

export interface BuilderMeal {
  name: string;
  time?: string | null;
  notes?: string | null;
  items: BuilderMealItem[];
}

export interface BuilderTemplateRef {
  id: string;
  title: string;
  targetKcal?: number | null;
  mealsCount: number;
}

export interface BuilderCalcRef {
  id: string;
  formula: string;
  targetKcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  waterMl: number;
}

export interface BuilderPlanProps {
  planId: string;
  patientId?: string | null;
  patientName?: string | null;
  patientWeightKg?: number | null;
  patientSex?: DriSex | null;
  patientAgeYears?: number | null;
  patientAllergies?: string | null;
  patientRestrictions?: string | null;
  substitutionGroups?: EquivalentGroupOption[];
  templates?: BuilderTemplateRef[];
  latestCalculation?: BuilderCalcRef | null;
  initialPlan: {
    title: string;
    variantLabel?: string | null;
    weekdays?: number[];
    displayOrder?: number;
    notes?: string | null;
    isTemplate: boolean;
    isActive?: boolean;
    publishedAt?: string | null;
    sentWhatsappAt?: string | null;
    targetKcal?: number | null;
    targetProteinG?: number | null;
    targetCarbsG?: number | null;
    targetFatG?: number | null;
    targetFiberG?: number | null;
    waterMl?: number | null;
    recipesJson?: {
      recipes?: Array<{ title: string; prepTimeMin: number; ingredients: string[]; steps: string[]; tip?: string }>;
    } | null;
    meals: BuilderMeal[];
  };
}

interface SubSuggestion {
  foodId: string;
  foodName: string;
  imagePath?: string | null;
  category?: string | null;
  grams: number;
  deltaPct: number;
  measure?: { id: string; label: string; quantity: number; gramsPerUnit: number };
}

const MEAL_PRESETS = [
  { name: "Café da manhã", time: "07:30" },
  { name: "Lanche da manhã", time: "10:00" },
  { name: "Almoço", time: "12:30" },
  { name: "Lanche da tarde", time: "16:00" },
  { name: "Pré-treino", time: "17:30" },
  { name: "Jantar", time: "20:00" },
  { name: "Ceia", time: "22:00" },
];

const QUALITATIVE_PRESETS = [
  "Metade do prato composta por vegetais crus e cozidos variados",
  "Priorizar temperos naturais (alho, cebola, ervas) e evitar molhos ultraprocessados",
  "Fruta da estação in natura à vontade conforme saciedade",
  "Mastigar devagar e evitar líquidos volumosos durante a refeição",
  "Chá sem açúcar (camomila, erva-doce ou hortelã) para relaxamento noturno",
];

export function MealPlanBuilder({
  planId,
  patientId,
  patientName,
  patientWeightKg,
  patientSex = null,
  patientAgeYears = null,
  patientAllergies = null,
  patientRestrictions = null,
  substitutionGroups = [],
  templates = [],
  latestCalculation = null,
  initialPlan,
}: BuilderPlanProps) {
  const router = useRouter();
  const [title, setTitle] = useState(initialPlan.title);
  const [variantLabel, setVariantLabel] = useState(initialPlan.variantLabel || "");
  const [weekdays, setWeekdays] = useState<number[]>(() => normalizeWeekdays(initialPlan.weekdays));
  const [displayOrder, setDisplayOrder] = useState(initialPlan.displayOrder ?? 0);
  const [notes, setNotes] = useState(initialPlan.notes || "");
  const [meals, setMeals] = useState<BuilderMeal[]>(initialPlan.meals);
  const [targetKcal, setTargetKcal] = useState(Math.round(initialPlan.targetKcal || 1900));
  const [targetProteinG, setTargetProteinG] = useState(Math.round(initialPlan.targetProteinG || 130));
  const [targetCarbsG, setTargetCarbsG] = useState(Math.round(initialPlan.targetCarbsG || 210));
  const [targetFatG, setTargetFatG] = useState(Math.round(initialPlan.targetFatG || 55));
  const [waterMl, setWaterMl] = useState(Math.round(initialPlan.waterMl || 2200));
  const [isActive, setIsActive] = useState(Boolean(initialPlan.isActive));
  const [publishedAt, setPublishedAt] = useState<string | null>(initialPlan.publishedAt || null);
  const [recipes, setRecipes] = useState(initialPlan.recipesJson?.recipes || []);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [duplicating, setDuplicating] = useState(false);
  const [cloneVariantOpen, setCloneVariantOpen] = useState(false);
  const [cloneVariantLabel, setCloneVariantLabel] = useState("");
  const [cloneVariantTitle, setCloneVariantTitle] = useState("");
  const [cloneVariantWeekdays, setCloneVariantWeekdays] = useState<number[]>([]);
  const [cloneVariantActivate, setCloneVariantActivate] = useState(true);
  const [cloningVariant, setCloningVariant] = useState(false);

  const [tab, setTab] = useState<"editor" | "micronutrients" | "shopping" | "recipes">("editor");
  const [shopDays, setShopDays] = useState(7);
  const [collapsedMeals, setCollapsedMeals] = useState<Record<number, boolean>>({});
  const [expandedItemNote, setExpandedItemNote] = useState<string | null>(null);
  const [expandedMealNote, setExpandedMealNote] = useState<Record<number, boolean>>({});
  const [targetsOpen, setTargetsOpen] = useState(false);
  const [macroUnitMode, setMacroUnitMode] = useState<"g" | "gkg" | "pct">("g");

  // Food Picker Modal State
  const [pickerMealIdx, setPickerMealIdx] = useState<number | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchSource, setSearchSource] = useState("");
  const [searchClinicalFilters, setSearchClinicalFilters] = useState<ClinicalFilterKey[]>([]);
  const [excludePatientAllergens, setExcludePatientAllergens] = useState(true);
  const [searchExcludedAllergensCount, setSearchExcludedAllergensCount] = useState(0);
  const [searchResults, setSearchResults] = useState<BuilderFood[]>([]);
  const [searching, setSearching] = useState(false);
  const [recentlyAddedIds, setRecentlyAddedIds] = useState<string[]>([]);
  const searchInputRef = useRef<HTMLInputElement>(null);

  // Equivalent Group Picker Modal State
  const [availableGroups, setAvailableGroups] = useState<EquivalentGroupOption[]>(substitutionGroups);
  const [equivMealIdx, setEquivMealIdx] = useState<number | null>(null);
  const [selectedGroupId, setSelectedGroupId] = useState<string>(substitutionGroups[0]?.id || "");
  const [equivPortions, setEquivPortions] = useState<number>(1);
  const [equivNotes, setEquivNotes] = useState("");

  // Qualitative Guidance Modal State
  const [qualMealIdx, setQualMealIdx] = useState<number | null>(null);
  const [qualText, setQualText] = useState("");
  const [qualNotes, setQualNotes] = useState("");

  // Move Item Popover / Modal
  const [moveItemCtx, setMoveItemCtx] = useState<{ mealIdx: number; itemIdx: number; name: string } | null>(null);

  // Template Picker Modal
  const [templateModalOpen, setTemplateModalOpen] = useState(false);
  const [applyingTemplate, setApplyingTemplate] = useState(false);

  // Substitutions Modal
  const [subClinicalFilters, setSubClinicalFilters] = useState<ClinicalFilterKey[]>([]);
  const [subLoading, setSubLoading] = useState(false);
  const [subModal, setSubModal] = useState<{
    mealIdx: number;
    itemIdx: number;
    foodId: string;
    grams: number;
    sourceName: string;
    suggestions: SubSuggestion[];
    excludedByAllergens?: number;
  } | null>(null);

  const hasPatientRestrictions = Boolean(patientAllergies?.trim() || patientRestrictions?.trim());

  const [status, setStatus] = useState<{ tone: "ok" | "err" | "info"; text: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiDialogOpen, setAiDialogOpen] = useState(false);
  const [aiRationale, setAiRationale] = useState<string | null>(null);
  const [aiSourcesUsed, setAiSourcesUsed] = useState<string[]>([]);
  const [aiRationaleOpen, setAiRationaleOpen] = useState(true);
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPickerMealIdx((prev) => (prev !== null ? prev : 0));
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void persistPlan();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  useEffect(() => {
    if (pickerMealIdx === null) return;
    setTimeout(() => searchInputRef.current?.focus(), 80);
  }, [pickerMealIdx]);

  useEffect(() => {
    if (equivMealIdx === null || availableGroups.length > 0) return;
    fetch("/api/foods/substitution-groups")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.groups?.length) {
          setAvailableGroups(data.groups);
          setSelectedGroupId((prev) => prev || data.groups[0].id);
        }
      })
      .catch(() => null);
  }, [equivMealIdx, availableGroups.length]);

  useEffect(() => {
    if (pickerMealIdx === null) return;
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const params = new URLSearchParams({ q: searchQuery, limit: "20" });
        if (searchSource) params.set("source", searchSource);
        if (searchClinicalFilters.length > 0) {
          params.set("clinicalFilters", searchClinicalFilters.join(","));
        }
        if (patientId) {
          params.set("patientId", patientId);
          params.set("excludeAllergens", excludePatientAllergens ? "1" : "0");
        }
        const res = await fetch(`/api/foods/search?${params.toString()}`);
        if (res.ok) {
          const data = await res.json();
          setSearchResults(data.items || []);
          setSearchExcludedAllergensCount(Number(data.excludedByAllergens || 0));
        }
      } finally {
        setSearching(false);
      }
    }, 150);
    return () => clearTimeout(timer);
  }, [searchQuery, searchSource, searchClinicalFilters, excludePatientAllergens, patientId, pickerMealIdx]);

  useEffect(() => {
    if (!status || status.tone === "info") return;
    const t = setTimeout(() => setStatus(null), 5000);
    return () => clearTimeout(t);
  }, [status]);

  const summary = useMemo(
    () =>
      summarizeMealPlan(
        meals.map((m) => ({
          name: m.name,
          items: m.items.map((it) => toMealItemCalcInput(it)),
        })),
        patientWeightKg,
        {
          kcal: targetKcal,
          proteinG: targetProteinG,
          carbsG: targetCarbsG,
          fatG: targetFatG,
          fiberG: initialPlan.targetFiberG || 28,
        },
      ),
    [meals, patientWeightKg, targetKcal, targetProteinG, targetCarbsG, targetFatG, initialPlan.targetFiberG],
  );

  const driPreview = useMemo(
    () => evaluateMicronutrients(summary.micronutrients, patientSex ?? "FEMALE", patientAgeYears ?? 30),
    [summary.micronutrients, patientSex, patientAgeYears],
  );

  const shoppingList = useMemo(
    () =>
      buildShoppingList(
        meals.map((m) => ({
          name: m.name,
          items: m.items.map((it) => toMealItemCalcInput(it)),
        })),
        shopDays,
      ),
    [meals, shopDays],
  );

  function addFoodToMeal(food: BuilderFood, targetIdx?: number) {
    const defaultMeasure = food.measures[0] || null;
    const item: BuilderMealItem = {
      mode: "QUANTITATIVE",
      foodId: food.id,
      food,
      measureId: defaultMeasure?.id || null,
      measure: defaultMeasure,
      quantity: defaultMeasure ? 1 : 100,
      grams: defaultMeasure ? defaultMeasure.grams : 100,
      notes: "",
      substitutions: [],
    };
    setMeals((prev) => {
      const next = [...prev];
      const idx = Math.min(targetIdx ?? pickerMealIdx ?? 0, Math.max(0, next.length - 1));
      if (!next[idx]) next.push({ name: "Nova refeição", time: "12:00", items: [item] });
      else next[idx] = { ...next[idx], items: [...next[idx].items, item] };
      return next;
    });
    setDirty(true);
    setRecentlyAddedIds((prev) => [...prev.filter((x) => x !== food.id), food.id].slice(-6));
  }

  function addEquivalentGroupToMeal() {
    if (equivMealIdx === null) return;
    const group = availableGroups.find((g) => g.id === selectedGroupId) || availableGroups[0];
    if (!group) return;
    const portions = Math.max(0.25, Number(equivPortions) || 1);
    const est = scaleEquivalentEstimate(group.portionEstimate, portions);
    const item: BuilderMealItem = {
      mode: "EQUIVALENT_GROUP",
      foodId: null,
      food: null,
      substitutionGroupId: group.id,
      substitutionGroup: group,
      qualitativeText: null,
      estimatedKcal: est.kcal,
      estimatedProteinG: est.proteinG,
      estimatedCarbsG: est.carbsG,
      estimatedFatG: est.fatG,
      estimatedFiberG: est.fiberG,
      measureId: null,
      measure: null,
      quantity: portions,
      grams: 0,
      notes: equivNotes.trim() || null,
      substitutions: [],
    };
    setMeals((prev) =>
      prev.map((m, idx) => (idx === equivMealIdx ? { ...m, items: [...m.items, item] } : m)),
    );
    setDirty(true);
    setEquivNotes("");
    setEquivPortions(1);
    setEquivMealIdx(null);
  }

  function addQualitativeToMeal() {
    if (qualMealIdx === null) return;
    const text = qualText.trim();
    if (!text) return;
    const item: BuilderMealItem = {
      mode: "QUALITATIVE",
      foodId: null,
      food: null,
      substitutionGroupId: null,
      substitutionGroup: null,
      qualitativeText: text,
      estimatedKcal: null,
      estimatedProteinG: null,
      estimatedCarbsG: null,
      estimatedFatG: null,
      estimatedFiberG: null,
      measureId: null,
      measure: null,
      quantity: 1,
      grams: 0,
      notes: qualNotes.trim() || null,
      substitutions: [],
    };
    setMeals((prev) =>
      prev.map((m, idx) => (idx === qualMealIdx ? { ...m, items: [...m.items, item] } : m)),
    );
    setDirty(true);
    setQualText("");
    setQualNotes("");
    setQualMealIdx(null);
  }

  function updateItem(mealIdx: number, itemIdx: number, patch: Partial<BuilderMealItem>) {
    setDirty(true);
    setMeals((prev) =>
      prev.map((m, mi) =>
        mi !== mealIdx
          ? m
          : {
              ...m,
              items: m.items.map((it, ii) => (ii !== itemIdx ? it : { ...it, ...patch })),
            },
      ),
    );
  }

  function removeItem(mealIdx: number, itemIdx: number) {
    setDirty(true);
    setMeals((prev) =>
      prev.map((m, mi) => (mi !== mealIdx ? m : { ...m, items: m.items.filter((_, ii) => ii !== itemIdx) })),
    );
  }

  function moveItem(mealIdx: number, itemIdx: number, delta: -1 | 1) {
    setDirty(true);
    setMeals((prev) =>
      prev.map((m, mi) => {
        if (mi !== mealIdx) return m;
        const target = itemIdx + delta;
        if (target < 0 || target >= m.items.length) return m;
        const items = [...m.items];
        const [moved] = items.splice(itemIdx, 1);
        items.splice(target, 0, moved);
        return { ...m, items };
      }),
    );
  }

  function transferItemToMeal(fromMealIdx: number, itemIdx: number, toMealIdx: number) {
    if (fromMealIdx === toMealIdx) {
      setMoveItemCtx(null);
      return;
    }
    setDirty(true);
    setMeals((prev) => {
      const moved = prev[fromMealIdx]?.items[itemIdx];
      if (!moved) return prev;
      return prev.map((m, mi) => {
        if (mi === fromMealIdx) return { ...m, items: m.items.filter((_, ii) => ii !== itemIdx) };
        if (mi === toMealIdx) return { ...m, items: [...m.items, moved] };
        return m;
      });
    });
    setMoveItemCtx(null);
  }

  function duplicateMeal(mealIdx: number) {
    setDirty(true);
    setMeals((prev) => {
      const copy = structuredClone(prev[mealIdx]);
      copy.name = `${copy.name} (cópia)`;
      const next = [...prev];
      next.splice(mealIdx + 1, 0, copy);
      return next;
    });
  }

  function moveMeal(mealIdx: number, delta: -1 | 1) {
    const target = mealIdx + delta;
    if (target < 0 || target >= meals.length) return;
    setDirty(true);
    setMeals((prev) => {
      const next = [...prev];
      const [moved] = next.splice(mealIdx, 1);
      next.splice(target, 0, moved);
      return next;
    });
  }

  function addMeal(preset?: { name: string; time: string }) {
    setDirty(true);
    const nextIdx = meals.length;
    setMeals((prev) => [...prev, { name: preset?.name || `Refeição ${prev.length + 1}`, time: preset?.time || "", items: [] }]);
    setPickerMealIdx(nextIdx);
  }

  async function fetchSubstitutionsForItem(
    mealIdx: number,
    itemIdx: number,
    foodId: string,
    grams: number,
    sourceName: string,
    filters: ClinicalFilterKey[],
  ) {
    setSubLoading(true);
    try {
      const params = new URLSearchParams({
        foodId,
        grams: String(grams),
      });
      if (patientId) {
        params.set("patientId", patientId);
        params.set("excludeAllergens", excludePatientAllergens ? "1" : "0");
      }
      if (filters.length > 0) {
        params.set("clinicalFilters", filters.join(","));
      }
      const res = await fetch(`/api/foods/substitutions?${params.toString()}`);
      if (!res.ok) return;
      const data = await res.json();
      setSubModal({
        mealIdx,
        itemIdx,
        foodId,
        grams,
        sourceName,
        suggestions: data.suggestions || [],
        excludedByAllergens: Number(data.excludedByAllergens || 0),
      });
    } finally {
      setSubLoading(false);
    }
  }

  async function openSubstitutions(mealIdx: number, itemIdx: number) {
    const item = meals[mealIdx]?.items[itemIdx];
    if (!item || !item.foodId || !item.food) return;
    await fetchSubstitutionsForItem(
      mealIdx,
      itemIdx,
      item.foodId,
      item.grams,
      item.food.name,
      subClinicalFilters,
    );
  }

  function toggleSubClinicalFilter(key: ClinicalFilterKey) {
    const next = subClinicalFilters.includes(key)
      ? subClinicalFilters.filter((k) => k !== key)
      : [...subClinicalFilters, key];
    setSubClinicalFilters(next);
    if (subModal) {
      void fetchSubstitutionsForItem(
        subModal.mealIdx,
        subModal.itemIdx,
        subModal.foodId,
        subModal.grams,
        subModal.sourceName,
        next,
      );
    }
  }

  function addSubstitution(s: SubSuggestion) {
    if (!subModal) return;
    const { mealIdx, itemIdx } = subModal;
    const current = meals[mealIdx].items[itemIdx];
    if (current.substitutions.some((x) => x.foodId === s.foodId)) return;
    const newSub: BuilderSubstitution = {
      foodId: s.foodId,
      food: { id: s.foodId, name: s.foodName, imagePath: s.imagePath, category: s.category },
      measureId: s.measure?.id || null,
      measure: s.measure ? { id: s.measure.id, label: s.measure.label, grams: s.measure.gramsPerUnit } : null,
      quantity: s.measure ? s.measure.quantity : s.grams,
      grams: s.grams,
    };
    updateItem(mealIdx, itemIdx, { substitutions: [...current.substitutions, newSub] });
  }

  async function applyTemplate(templateId: string) {
    setApplyingTemplate(true);
    try {
      const res = await fetch(`/api/meal-plans/${templateId}`);
      if (!res.ok) {
        setStatus({ tone: "err", text: "Não foi possível carregar o template." });
        return;
      }
      const data = await res.json();
      const tpl = data.plan;
      if (!tpl) return;
      const mappedMeals: BuilderMeal[] = (tpl.meals || []).map((m: BuilderMeal) => ({
        name: m.name,
        time: m.time || "",
        notes: m.notes || "",
        items: (m.items || []).map((it: BuilderMealItem & { substitutionGroup?: unknown }) => {
          const rawGroup = it.substitutionGroup as Parameters<typeof computeSubstitutionGroupPortionEstimate>[0] | null | undefined;
          const mappedGroup =
            rawGroup && "portionEstimate" in rawGroup
              ? (rawGroup as unknown as EquivalentGroupOption)
              : rawGroup
                ? computeSubstitutionGroupPortionEstimate(rawGroup)
                : null;
          return {
            mode: it.mode || "QUANTITATIVE",
            foodId: it.foodId || null,
            food: it.food || null,
            substitutionGroupId: it.substitutionGroupId || null,
            substitutionGroup: mappedGroup,
            qualitativeText: it.qualitativeText || null,
            estimatedKcal: it.estimatedKcal ?? null,
            estimatedProteinG: it.estimatedProteinG ?? null,
            estimatedCarbsG: it.estimatedCarbsG ?? null,
            estimatedFatG: it.estimatedFatG ?? null,
            estimatedFiberG: it.estimatedFiberG ?? null,
            measureId: it.measureId || null,
            measure: it.measure || null,
            quantity: it.quantity,
            grams: it.grams,
            notes: it.notes || "",
            substitutions: (it.substitutions || []).map((s: BuilderSubstitution) => ({
              foodId: s.foodId,
              food: s.food,
              measureId: s.measureId || null,
              measure: s.measure || null,
              quantity: s.quantity,
              grams: s.grams,
            })),
          };
        }),
      }));
      setMeals(mappedMeals);
      if (tpl.notes && !notes) setNotes(tpl.notes);
      if (tpl.targetKcal) setTargetKcal(Math.round(tpl.targetKcal));
      if (tpl.targetProteinG) setTargetProteinG(Math.round(tpl.targetProteinG));
      if (tpl.targetCarbsG) setTargetCarbsG(Math.round(tpl.targetCarbsG));
      if (tpl.targetFatG) setTargetFatG(Math.round(tpl.targetFatG));
      if (tpl.waterMl) setWaterMl(Math.round(tpl.waterMl));
      setDirty(true);
      setTemplateModalOpen(false);
      setStatus({ tone: "ok", text: `Template "${tpl.title}" aplicado! Revise e salve.` });
    } finally {
      setApplyingTemplate(false);
    }
  }

  async function saveAsTemplate() {
    setSaving(true);
    try {
      const ok = await persistPlan();
      if (!ok) return;
      const res = await fetch(`/api/meal-plans/${planId}/save-template`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: `Template — ${title}` }),
      });
      if (!res.ok) setStatus({ tone: "err", text: "Falha ao salvar template." });
      else setStatus({ tone: "ok", text: "Cópia salva em Templates de Cardápio!" });
    } finally {
      setSaving(false);
    }
  }

  function applyLatestCalc() {
    if (!latestCalculation) return;
    setTargetKcal(Math.round(latestCalculation.targetKcal));
    setTargetProteinG(Math.round(latestCalculation.proteinG));
    setTargetCarbsG(Math.round(latestCalculation.carbsG));
    setTargetFatG(Math.round(latestCalculation.fatG));
    setWaterMl(Math.round(latestCalculation.waterMl));
    setDirty(true);
    setStatus({ tone: "ok", text: `Metas atualizadas pelo cálculo (${latestCalculation.formula}).` });
  }

  async function persistPlan(opts?: { publish?: boolean; activate?: boolean }): Promise<boolean> {
    setSaving(true);
    try {
      const body: Record<string, unknown> = {
        title,
        variantLabel: variantLabel.trim() || null,
        weekdays,
        displayOrder,
        notes,
        targetKcal,
        targetProteinG,
        targetCarbsG,
        targetFatG,
        waterMl,
        recipesJson: recipes.length ? { recipes } : undefined,
        meals: meals.map((m) => ({
          name: m.name,
          time: m.time || null,
          notes: m.notes || null,
          items: m.items.map((it) => {
            const mode = it.mode || "QUANTITATIVE";
            if (mode === "EQUIVALENT_GROUP") {
              return {
                mode,
                foodId: null,
                substitutionGroupId: it.substitutionGroupId || null,
                qualitativeText: null,
                estimatedKcal: it.estimatedKcal ?? null,
                estimatedProteinG: it.estimatedProteinG ?? null,
                estimatedCarbsG: it.estimatedCarbsG ?? null,
                estimatedFatG: it.estimatedFatG ?? null,
                estimatedFiberG: it.estimatedFiberG ?? null,
                measureId: null,
                quantity: Math.max(0.25, Number(it.quantity) || 1),
                grams: 0,
                notes: it.notes || null,
                substitutions: [],
              };
            }
            if (mode === "QUALITATIVE") {
              return {
                mode,
                foodId: null,
                substitutionGroupId: null,
                qualitativeText: (it.qualitativeText || "").trim(),
                estimatedKcal: null,
                estimatedProteinG: null,
                estimatedCarbsG: null,
                estimatedFatG: null,
                estimatedFiberG: null,
                measureId: null,
                quantity: 1,
                grams: 0,
                notes: it.notes || null,
                substitutions: [],
              };
            }
            return {
              mode: "QUANTITATIVE" as const,
              foodId: it.foodId,
              substitutionGroupId: null,
              qualitativeText: null,
              measureId: it.measureId || null,
              quantity: Number(it.quantity) || 1,
              grams: Math.max(1, Number(it.grams) || 1),
              notes: it.notes || null,
              substitutions: it.substitutions.map((s) => ({
                foodId: s.foodId,
                measureId: s.measureId || null,
                quantity: Number(s.quantity) || 1,
                grams: Math.max(1, Number(s.grams) || 1),
              })),
            };
          }),
        })),
      };
      if (opts?.publish !== undefined) body.publish = opts.publish;
      if (opts?.activate !== undefined) body.activate = opts.activate;

      const res = await fetch(`/api/meal-plans/${planId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        setStatus({ tone: "err", text: err.error || "Erro ao salvar plano." });
        return false;
      }

      const data = await res.json().catch(() => ({}));
      setDirty(false);
      if (data.plan) {
        setIsActive(Boolean(data.plan.isActive));
        setPublishedAt(data.plan.publishedAt || null);
      } else if (opts?.activate === true || opts?.publish === true) {
        setIsActive(Boolean(patientId && !initialPlan.isTemplate));
        setPublishedAt((prev) => prev || new Date().toISOString());
      } else if (opts?.activate === false) {
        setIsActive(false);
      }

      setStatus({
        tone: "ok",
        text:
          opts?.activate === true || opts?.publish === true
            ? "Plano salvo e ativado no app do paciente (outros planos ativos preservados)!"
            : opts?.activate === false
              ? "Plano salvo e desativado (não aparece mais como ativo no app)."
              : "Plano salvo com sucesso.",
      });
      return true;
    } finally {
      setSaving(false);
    }
  }

  function openCloneVariantModal() {
    const suggested = suggestCloneVariantLabel(variantLabel || title);
    const compDays = getComplementaryWeekdays(weekdays);
    const baseTitle = variantLabel.trim()
      ? title
          .replace(new RegExp(`\\s*[—–-]\\s*${variantLabel.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i"), "")
          .trim() || title
      : title;
    setCloneVariantLabel(suggested);
    setCloneVariantTitle(`${baseTitle} — ${suggested}`);
    setCloneVariantWeekdays(compDays);
    setCloneVariantActivate(isActive);
    setCloneVariantOpen(true);
  }

  async function submitCloneVariant() {
    setCloningVariant(true);
    try {
      if (dirty) {
        const ok = await persistPlan();
        if (!ok) return;
      }
      const res = await fetch(`/api/meal-plans/${planId}/clone-variant`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: cloneVariantTitle.trim() || undefined,
          variantLabel: cloneVariantLabel.trim() || null,
          weekdays: cloneVariantWeekdays,
          displayOrder: Math.min(99, displayOrder + 1),
          activate: cloneVariantActivate,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.plan?.id) {
        setStatus({ tone: "err", text: data.error || "Não foi possível clonar como variação." });
        return;
      }
      setCloneVariantOpen(false);
      setStatus({ tone: "ok", text: `Variação "${data.plan.title}" criada! Abrindo no construtor…` });
      if (patientId) {
        router.push(`/admin/pacientes/${patientId}/planos/${data.plan.id}`);
      }
    } finally {
      setCloningVariant(false);
    }
  }

  async function duplicateCurrentPlan() {
    setDuplicating(true);
    try {
      if (dirty) {
        const ok = await persistPlan();
        if (!ok) return;
      }
      const res = await fetch(`/api/meal-plans/${planId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "duplicate" }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.plan?.id) {
        setStatus({ tone: "err", text: data.error || "Não foi possível duplicar o plano." });
        return;
      }
      setStatus({ tone: "ok", text: `Cópia "${data.plan.title}" criada! Abrindo…` });
      if (patientId && !initialPlan.isTemplate) {
        router.push(`/admin/pacientes/${patientId}/planos/${data.plan.id}`);
      } else {
        router.push(`/admin/templates/${data.plan.id}`);
      }
    } finally {
      setDuplicating(false);
    }
  }

  async function deleteCurrentPlan() {
    setDeleting(true);
    try {
      const res = await fetch(`/api/meal-plans/${planId}`, { method: "DELETE" });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setStatus({ tone: "err", text: data.error || "Não foi possível excluir o plano." });
        setDeleteConfirmOpen(false);
        return;
      }
      if (patientId && !initialPlan.isTemplate) {
        router.push(`/admin/pacientes/${patientId}`);
      } else {
        router.push("/admin/templates");
      }
      router.refresh();
    } finally {
      setDeleting(false);
    }
  }

  function handleAiDraftGenerated(data: AiDraftGeneratedPayload) {
    if (data.title) setTitle(data.title);
    if (data.notes) setNotes(data.notes);
    if (Array.isArray(data.meals)) setMeals(data.meals as BuilderMeal[]);
    setAiRationale(data.clinicalRationale || null);
    setAiSourcesUsed(Array.isArray(data.sourcesUsed) ? data.sourcesUsed : []);
    setAiRationaleOpen(true);
    setDirty(true);
    const sourcesText =
      Array.isArray(data.sourcesUsed) && data.sourcesUsed.length > 0
        ? ` Fontes: ${data.sourcesUsed.map((k) => AI_SOURCE_LABELS[k] || k).join(", ")}.`
        : "";
    setStatus({
      tone: "ok",
      text: `Rascunho gerado com alimentos reais TACO/IBGE!${sourcesText} Revise e salve.`,
    });
  }

  async function generateAiRecipes() {
    setAiBusy(true);
    setStatus({ tone: "info", text: "Criando receitas com os ingredientes do plano…" });
    try {
      await persistPlan();
      const res = await fetch(`/api/meal-plans/${planId}/ai-recipes`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) setStatus({ tone: "err", text: data.error || "Falha ao gerar receitas." });
      else {
        setRecipes(data.recipes || []);
        setTab("recipes");
        setStatus({ tone: "ok", text: "Receitas geradas e vinculadas ao plano!" });
      }
    } finally {
      setAiBusy(false);
    }
  }

  async function publishAndSendWhatsapp() {
    setSaving(true);
    setStatus({ tone: "info", text: "Salvando, ativando, gerando PDF e enviando ao paciente…" });
    try {
      const ok = await persistPlan({ activate: true });
      if (!ok) return;
      const res = await fetch(`/api/meal-plans/${planId}/send-whatsapp`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) setStatus({ tone: "err", text: data.error || "Erro ao enviar." });
      else {
        setIsActive(true);
        setPublishedAt((prev) => prev || new Date().toISOString());
        setStatus({
          tone: "ok",
          text: data.whatsappSent
            ? "Plano ativado, PDF gerado e enviado no WhatsApp do paciente!"
            : "Plano ativado e publicado no PWA (WhatsApp não configurado ou paciente sem telefone).",
        });
      }
    } finally {
      setSaving(false);
    }
  }

  const planStatus = getMealPlanStatus({ isActive, publishedAt });

  const totalKcalActual = Math.max(1, summary.total.energyKcal);

  function updateMacroFromUnit(macro: "protein" | "carbs" | "fat", rawVal: number) {
    if (!Number.isFinite(rawVal) || rawVal < 0) return;
    setDirty(true);
    let grams = rawVal;
    if (macroUnitMode === "gkg" && patientWeightKg) {
      grams = Math.round(rawVal * patientWeightKg);
    } else if (macroUnitMode === "pct") {
      const kcalPerG = macro === "fat" ? 9 : 4;
      grams = Math.round(((rawVal / 100) * Math.max(1, targetKcal)) / kcalPerG);
    } else {
      grams = Math.round(rawVal);
    }
    if (macro === "protein") setTargetProteinG(grams);
    else if (macro === "carbs") setTargetCarbsG(grams);
    else setTargetFatG(grams);
  }

  function displayMacroTarget(macro: "protein" | "carbs" | "fat", grams: number): number {
    if (macroUnitMode === "gkg" && patientWeightKg) return Math.round((grams / patientWeightKg) * 10) / 10;
    if (macroUnitMode === "pct") {
      const kcalPerG = macro === "fat" ? 9 : 4;
      return Math.round(((grams * kcalPerG) / Math.max(1, targetKcal)) * 100);
    }
    return Math.round(grams);
  }

  return (
    <div className="space-y-4">
      {/* Compact Header Toolbar */}
      <div className="card space-y-3 p-4 sm:p-5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-[var(--muted)]">
              <span>{initialPlan.isTemplate ? "Template reutilizável" : `Paciente: ${patientName || "—"}`}</span>
              {!initialPlan.isTemplate && (
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                    planStatus === "active"
                      ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                      : planStatus === "history"
                        ? "bg-slate-100 text-slate-700 border border-slate-200"
                        : "bg-amber-50 text-amber-800 border border-amber-200"
                  }`}
                >
                  {planStatus === "active" && <CheckCircle2 className="h-3 w-3" />}
                  {planStatus === "active"
                    ? "Ativo no app"
                    : planStatus === "history"
                      ? "Histórico (inativo)"
                      : "Rascunho"}
                </span>
              )}
              {dirty && <span className="text-amber-700">· Alterações não salvas</span>}
            </div>
            <input
              aria-label="Título do plano alimentar"
              className="font-heading w-full bg-transparent text-2xl leading-tight text-[var(--ink)] outline-none focus:underline sm:text-3xl"
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                setDirty(true);
              }}
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            <button type="button" className="btn btn-primary btn-sm" disabled={saving} onClick={() => persistPlan()}>
              <Save className="h-3.5 w-3.5" />
              <span>{saving ? "Salvando…" : "Salvar"}</span>
            </button>
            {patientId && !initialPlan.isTemplate && !isActive && (
              <button
                type="button"
                className="btn btn-sm border border-emerald-300 bg-emerald-600 text-white hover:bg-emerald-700"
                disabled={saving}
                onClick={() => persistPlan({ activate: true })}
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>Ativar plano</span>
              </button>
            )}
            {patientId && !initialPlan.isTemplate && isActive && (
              <button
                type="button"
                className="btn btn-outline btn-sm"
                disabled={saving}
                onClick={() => persistPlan({ activate: false })}
                title="Retira este plano de ativo no app do paciente sem excluí-lo"
              >
                <PauseCircle className="h-3.5 w-3.5" />
                <span>Desativar</span>
              </button>
            )}
            {patientId && !initialPlan.isTemplate && (
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                disabled={saving}
                onClick={publishAndSendWhatsapp}
                title="Salva, ativa no app e envia o PDF pelo WhatsApp"
              >
                <Send className="h-3.5 w-3.5" />
                <span>Enviar PDF</span>
              </button>
            )}
            <PdfActionButton
              href={`/api/meal-plans/${planId}/pdf`}
              shareTitle={title}
              className="btn btn-outline btn-sm"
              onStatus={(s) => setStatus({ tone: s.type === "error" ? "err" : "ok", text: s.message })}
            />
          </div>
        </div>

        {/* Routine / Variant configuration bar for patient plans */}
        {patientId && !initialPlan.isTemplate && (
          <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-[color-mix(in_oklab,var(--ink)_8%,transparent)] bg-[var(--paper)]/55 px-3.5 py-2.5 text-xs">
            <div className="flex items-center gap-2">
              <Layers className="h-3.5 w-3.5 shrink-0 text-[var(--brand)]" />
              <input
                aria-label="Rótulo da variação"
                className="w-40 rounded-lg border border-[color-mix(in_oklab,var(--ink)_12%,transparent)] bg-white px-2.5 py-1 text-xs font-medium text-[var(--ink)] outline-none focus:border-[var(--brand)]"
                placeholder="Rótulo (ex.: Dia de Treino)"
                value={variantLabel}
                maxLength={60}
                onChange={(e) => {
                  setVariantLabel(e.target.value);
                  setDirty(true);
                }}
              />
            </div>

            <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Dias da semana da variação">
              {WEEKDAY_OPTIONS.map((wd) => {
                const selected = weekdays.includes(wd.value);
                return (
                  <button
                    key={wd.value}
                    type="button"
                    onClick={() => {
                      setWeekdays((prev) =>
                        prev.includes(wd.value)
                          ? prev.filter((d) => d !== wd.value)
                          : [...prev, wd.value].sort((a, b) => a - b),
                      );
                      setDirty(true);
                    }}
                    className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                      selected
                        ? "bg-[var(--brand)] text-white"
                        : "bg-white text-[var(--muted)] border border-[color-mix(in_oklab,var(--ink)_10%,transparent)] hover:text-[var(--ink)]"
                    }`}
                  >
                    {wd.short}
                  </button>
                );
              })}
              <span className="ml-1 text-[11px] text-[var(--muted)]">
                ({formatWeekdaysLabel(weekdays)})
              </span>
            </div>

            <label className="ml-auto flex items-center gap-1.5 text-[11px] text-[var(--muted)]">
              <span>Ordem:</span>
              <input
                type="number"
                min={0}
                max={99}
                className="w-14 rounded-lg border border-[color-mix(in_oklab,var(--ink)_12%,transparent)] bg-white px-2 py-1 text-xs text-[var(--ink)]"
                value={displayOrder}
                onChange={(e) => {
                  setDisplayOrder(Math.max(0, Math.min(99, Math.trunc(Number(e.target.value) || 0))));
                  setDirty(true);
                }}
              />
            </label>
          </div>
        )}

        {/* Secondary quick-action strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[color-mix(in_oklab,var(--ink)_7%,transparent)] pt-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={() => setPickerMealIdx(0)}
              title="Buscar e adicionar alimento (Ctrl+K)"
            >
              <Search className="h-3.5 w-3.5" />
              <span>Buscar alimento</span>
            </button>
            {templates.length > 0 && (
              <button type="button" className="btn btn-outline btn-sm" onClick={() => setTemplateModalOpen(true)}>
                <BookOpen className="h-3.5 w-3.5" />
                <span>Templates</span>
              </button>
            )}
            <button type="button" className="btn btn-ghost btn-sm" disabled={aiBusy} onClick={() => setAiDialogOpen(true)}>
              <Sparkles className="h-3.5 w-3.5" />
              <span>{aiBusy ? "IA…" : "Rascunho IA"}</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {patientId && !initialPlan.isTemplate && (
              <button
                type="button"
                className="btn btn-outline btn-sm text-[var(--brand)] hover:border-[var(--brand)]"
                disabled={cloningVariant || saving}
                onClick={openCloneVariantModal}
                title="Clona este plano como uma nova variação com dias complementares"
              >
                <Layers className="h-3.5 w-3.5" />
                <span>Clonar como variação</span>
              </button>
            )}
            <button
              type="button"
              className="btn btn-outline btn-sm"
              disabled={duplicating || saving}
              onClick={duplicateCurrentPlan}
              title="Cria uma cópia em rascunho deste plano"
            >
              <Copy className="h-3.5 w-3.5" />
              <span>{duplicating ? "Duplicando…" : "Duplicar"}</span>
            </button>
            <button
              type="button"
              className="btn btn-outline btn-sm text-rose-700 hover:border-rose-200 hover:bg-rose-50"
              disabled={deleting}
              onClick={() => setDeleteConfirmOpen(true)}
              title="Excluir este plano permanentemente"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Excluir</span>
            </button>
          </div>
        </div>
      </div>

      {status && (
        <div
          role="status"
          className={`flex items-center justify-between gap-2 rounded-2xl border px-4 py-2.5 text-xs font-medium ${
            status.tone === "err"
              ? "border-rose-200 bg-rose-50 text-rose-900"
              : status.tone === "info"
                ? "border-sky-200 bg-sky-50 text-sky-900"
                : "border-emerald-200 bg-emerald-50 text-emerald-900"
          }`}
        >
          <span>{status.text}</span>
          <button type="button" onClick={() => setStatus(null)} aria-label="Fechar aviso">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Navigation Tabs + Secondary Actions */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="segmented !w-full sm:!w-auto">
          <button
            type="button"
            data-active={tab === "editor"}
            className="segmented-item"
            onClick={() => setTab("editor")}
          >
            <UtensilsCrossed className="h-3.5 w-3.5" />
            <span>Tabela de refeições</span>
          </button>
          <button
            type="button"
            data-active={tab === "micronutrients"}
            className="segmented-item"
            onClick={() => setTab("micronutrients")}
          >
            <Activity className="h-3.5 w-3.5" />
            <span>Micronutrientes (DRI)</span>
            {driPreview.summary.aboveUlCount > 0 && (
              <span className="ml-1 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white">
                {driPreview.summary.aboveUlCount}
              </span>
            )}
          </button>
          <button
            type="button"
            data-active={tab === "shopping"}
            className="segmented-item"
            onClick={() => setTab("shopping")}
          >
            <ShoppingCart className="h-3.5 w-3.5" />
            <span>Compras ({shopDays}d)</span>
          </button>
          <button
            type="button"
            data-active={tab === "recipes"}
            className="segmented-item"
            onClick={() => setTab("recipes")}
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>Receitas ({recipes.length})</span>
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button type="button" className="btn btn-outline btn-sm" disabled={aiBusy} onClick={generateAiRecipes}>
            <Sparkles className="h-3.5 w-3.5" />
            <span>Gerar receitas IA</span>
          </button>
          {!initialPlan.isTemplate && (
            <button type="button" className="btn btn-outline btn-sm" disabled={saving} onClick={saveAsTemplate}>
              <BookmarkPlus className="h-3.5 w-3.5" />
              <span>Salvar template</span>
            </button>
          )}
        </div>
      </div>

      {/* Main Grid: Table Builder + Sticky Nutrition Summary */}
      <div className="grid gap-5 xl:grid-cols-[1fr_296px]">
        <div className="min-w-0 space-y-3.5">
          {tab === "editor" && (
            <>
              {(aiRationale || aiSourcesUsed.length > 0) && (
                <section className="rounded-2xl border border-sky-200 bg-sky-50/70 p-3.5 text-xs text-sky-950">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      className="flex items-center gap-1.5 font-semibold"
                      onClick={() => setAiRationaleOpen((v) => !v)}
                    >
                      <Sparkles className="h-3.5 w-3.5 text-sky-700" />
                      <span>Justificativa da IA (revisão interna · não vai para o PDF)</span>
                      <ChevronDown
                        className={`h-3.5 w-3.5 transition-transform ${aiRationaleOpen ? "rotate-180" : ""}`}
                      />
                    </button>
                    <button
                      type="button"
                      className="text-sky-800/80 hover:text-sky-950"
                      onClick={() => {
                        setAiRationale(null);
                        setAiSourcesUsed([]);
                      }}
                      aria-label="Dispensar justificativa da IA"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  {aiRationaleOpen && (
                    <div className="mt-2 space-y-2">
                      {aiRationale && <p className="leading-relaxed text-sky-950/90">{aiRationale}</p>}
                      {aiSourcesUsed.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {aiSourcesUsed.map((src) => (
                            <span
                              key={src}
                              className="rounded-full border border-sky-200 bg-white px-2 py-0.5 text-[10px] font-medium text-sky-900"
                            >
                              {AI_SOURCE_LABELS[src] || src}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </section>
              )}

              {meals.map((meal, mealIdx) => {
                const mTotals = summary.byMeal[mealIdx]?.totals;
                const mealPct = mTotals ? Math.round((mTotals.energyKcal / totalKcalActual) * 100) : 0;
                const isCollapsed = Boolean(collapsedMeals[mealIdx]);
                const showMealNote = Boolean(expandedMealNote[mealIdx] || meal.notes);

                return (
                  <section key={mealIdx} className="card overflow-hidden">
                    {/* Meal Group Header */}
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[color-mix(in_oklab,var(--ink)_8%,transparent)] bg-[var(--paper)]/55 px-3.5 py-2.5 sm:px-4">
                      <div className="flex min-w-0 flex-1 items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setCollapsedMeals((p) => ({ ...p, [mealIdx]: !p[mealIdx] }))}
                          className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[var(--muted)] hover:bg-white"
                          aria-label={isCollapsed ? "Expandir refeição" : "Recolher refeição"}
                        >
                          {isCollapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                        </button>
                        <input
                          className="font-heading min-w-0 flex-1 bg-transparent text-lg leading-tight text-[var(--ink)] outline-none focus:underline sm:max-w-[260px]"
                          value={meal.name}
                          onChange={(e) => {
                            setDirty(true);
                            setMeals((prev) =>
                              prev.map((m, i) => (i === mealIdx ? { ...m, name: e.target.value } : m)),
                            );
                          }}
                        />
                        <div className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[color-mix(in_oklab,var(--ink)_10%,transparent)] bg-white px-2.5 py-1">
                          <Clock className="h-3 w-3 shrink-0 text-[var(--accent)]" />
                          <input
                            type="time"
                            aria-label={`Horário de ${meal.name}`}
                            className="w-[88px] bg-transparent text-xs font-semibold tabular-nums text-[var(--ink)] outline-none sm:w-[92px]"
                            value={meal.time || ""}
                            onChange={(e) => {
                              setDirty(true);
                              setMeals((prev) =>
                                prev.map((m, i) => (i === mealIdx ? { ...m, time: e.target.value } : m)),
                              );
                            }}
                          />
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {mTotals && (
                          <div className="flex items-center gap-1.5 text-[11px] tabular-nums">
                            <span className="rounded-full bg-white px-2 py-0.5 font-bold text-[var(--brand)] border border-[color-mix(in_oklab,var(--brand)_20%,transparent)]">
                              {Math.round(mTotals.energyKcal)} kcal
                              {summary.total.energyKcal > 0 ? ` (${mealPct}%)` : ""}
                            </span>
                            <span className="hidden text-[var(--muted)] sm:inline">
                              P{Math.round(mTotals.proteinG)} · C{Math.round(mTotals.carbsG)} · G{Math.round(mTotals.fatG)}
                              {mTotals.fiberG > 0 ? ` · F${Math.round(mTotals.fiberG)}` : ""}
                            </span>
                          </div>
                        )}

                        <div className="flex items-center gap-0.5">
                          <button
                            type="button"
                            onClick={() => moveMeal(mealIdx, -1)}
                            disabled={mealIdx === 0}
                            className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-[var(--muted)] hover:bg-white disabled:opacity-30"
                            title="Subir refeição"
                          >
                            <ArrowUp className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => moveMeal(mealIdx, 1)}
                            disabled={mealIdx === meals.length - 1}
                            className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-[var(--muted)] hover:bg-white disabled:opacity-30"
                            title="Descer refeição"
                          >
                            <ArrowDown className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setExpandedMealNote((p) => ({ ...p, [mealIdx]: !p[mealIdx] }))}
                            className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-[var(--muted)] hover:bg-white"
                            title="Observação da refeição"
                          >
                            <MessageSquareText className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => duplicateMeal(mealIdx)}
                            className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-[var(--muted)] hover:bg-white"
                            title="Duplicar refeição"
                          >
                            <Copy className="h-3.5 w-3.5" />
                          </button>
                          {meals.length > 1 && (
                            <button
                              type="button"
                              onClick={() => {
                                setDirty(true);
                                setMeals((prev) => prev.filter((_, i) => i !== mealIdx));
                              }}
                              className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-[var(--muted)] hover:bg-rose-50 hover:text-rose-700"
                              title="Remover refeição"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>

                    {!isCollapsed && (
                      <>
                        {meal.items.length === 0 ? (
                          <div className="flex flex-col items-center justify-center gap-2.5 px-4 py-6 text-center text-xs text-[var(--muted)]">
                            <p>Nenhum item em <strong>{meal.name}</strong>.</p>
                            <div className="flex flex-wrap items-center justify-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setPickerMealIdx(mealIdx)}
                                className="btn btn-ghost btn-sm"
                              >
                                <Plus className="h-3.5 w-3.5" />
                                Alimento
                              </button>
                              <button
                                type="button"
                                onClick={() => setEquivMealIdx(mealIdx)}
                                className="btn btn-outline btn-sm"
                              >
                                <ListChecks className="h-3.5 w-3.5" />
                                Equivalentes
                              </button>
                              <button
                                type="button"
                                onClick={() => setQualMealIdx(mealIdx)}
                                className="btn btn-outline btn-sm"
                              >
                                <BookOpenText className="h-3.5 w-3.5" />
                                Qualitativo
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="divide-y divide-[color-mix(in_oklab,var(--ink)_7%,transparent)] bg-white">
                            {meal.items.map((item, itemIdx) => {
                              const mode = item.mode || "QUANTITATIVE";
                              const rowNut =
                                mode === "QUANTITATIVE" && item.food
                                  ? nutrientsForGrams(item.food, item.grams)
                                  : null;
                              const noteKey = `${mealIdx}-${itemIdx}`;
                              const noteOpen = expandedItemNote === noteKey;
                              const itemDisplayName =
                                mode === "EQUIVALENT_GROUP"
                                  ? `${formatPortionsLabel(item.quantity)} de ${item.substitutionGroup?.name || "Equivalentes"}`
                                  : mode === "QUALITATIVE"
                                    ? item.qualitativeText || "Orientação qualitativa"
                                    : item.food?.name || "Alimento";
                              return (
                                <MealItemRow
                                  key={noteKey}
                                  item={item}
                                  itemIdx={itemIdx}
                                  mealCount={meals.length}
                                  itemCount={meal.items.length}
                                  rowNut={rowNut}
                                  noteOpen={noteOpen}
                                  onToggleNote={() => setExpandedItemNote(noteOpen ? null : noteKey)}
                                  onUpdate={(patch) => updateItem(mealIdx, itemIdx, patch)}
                                  onMove={(delta) => moveItem(mealIdx, itemIdx, delta)}
                                  onOpenMoveMeal={() =>
                                    setMoveItemCtx({ mealIdx, itemIdx, name: itemDisplayName })
                                  }
                                  onOpenSubs={() => openSubstitutions(mealIdx, itemIdx)}
                                  onRemove={() => removeItem(mealIdx, itemIdx)}
                                  onRemoveSub={(sIdx) =>
                                    updateItem(mealIdx, itemIdx, {
                                      substitutions: item.substitutions.filter((_, i) => i !== sIdx),
                                    })
                                  }
                                />
                              );
                            })}
                          </div>
                        )}

                        {/* Meal Note (expanded only if toggled or non-empty) */}
                        {showMealNote && (
                          <div className="border-t border-[color-mix(in_oklab,var(--ink)_6%,transparent)] bg-[var(--paper)]/30 px-4 py-2">
                            <input
                              className="w-full bg-transparent text-xs text-[var(--ink)] outline-none placeholder:text-[var(--muted)]"
                              placeholder="Observação desta refeição (ex.: preparar com pouco sal, tomar após treino…)"
                              value={meal.notes || ""}
                              onChange={(e) => {
                                setDirty(true);
                                setMeals((prev) =>
                                  prev.map((m, i) => (i === mealIdx ? { ...m, notes: e.target.value } : m)),
                                );
                              }}
                            />
                          </div>
                        )}

                        {/* Inline Contextual Add Bar */}
                        {meal.items.length > 0 && (
                          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[color-mix(in_oklab,var(--ink)_6%,transparent)] bg-[var(--paper)]/35 px-4 py-2">
                            <div className="flex flex-wrap items-center gap-3">
                              <button
                                type="button"
                                onClick={() => setPickerMealIdx(mealIdx)}
                                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--brand)] hover:underline"
                              >
                                <Plus className="h-3.5 w-3.5" />
                                Alimento
                              </button>
                              <button
                                type="button"
                                onClick={() => setEquivMealIdx(mealIdx)}
                                className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--ink)]/80 hover:text-[var(--brand)] hover:underline"
                              >
                                <ListChecks className="h-3.5 w-3.5" />
                                + Equivalentes
                              </button>
                              <button
                                type="button"
                                onClick={() => setQualMealIdx(mealIdx)}
                                className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--ink)]/80 hover:text-[var(--brand)] hover:underline"
                              >
                                <BookOpenText className="h-3.5 w-3.5" />
                                + Qualitativo
                              </button>
                            </div>
                            <span className="text-[11px] tabular-nums text-[var(--muted)]">
                              {meal.items.length} item(ns)
                            </span>
                          </div>
                        )}
                      </>
                    )}
                  </section>
                );
              })}

              {/* Add Meal Preset Strip */}
              <div className="card flex flex-wrap items-center gap-2 p-3.5">
                <button type="button" onClick={() => addMeal()} className="btn btn-primary btn-sm">
                  <Plus className="h-3.5 w-3.5" />
                  <span>Nova refeição</span>
                </button>
                <div className="flex flex-wrap items-center gap-1.5">
                  {MEAL_PRESETS.filter((p) => !meals.some((m) => m.name.toLowerCase() === p.name.toLowerCase())).map(
                    (preset) => (
                      <button
                        key={preset.name}
                        type="button"
                        onClick={() => addMeal(preset)}
                        className="rounded-full border border-[color-mix(in_oklab,var(--ink)_10%,transparent)] bg-[var(--paper)]/60 px-2.5 py-1 text-[11px] font-medium text-[var(--ink)] hover:bg-white"
                      >
                        + {preset.name}
                      </button>
                    ),
                  )}
                </div>
              </div>

              {/* General Notes */}
              <div className="card p-4 sm:p-5">
                <label className="text-xs font-bold uppercase tracking-wider text-[var(--muted)]">
                  Orientações gerais do plano
                </label>
                <textarea
                  className="input mt-2 min-h-20 text-sm"
                  placeholder="Ex.: Priorizar temperos naturais, mastigar bem, ajustar horários conforme treino…"
                  value={notes}
                  onChange={(e) => {
                    setNotes(e.target.value);
                    setDirty(true);
                  }}
                />
              </div>
            </>
          )}

          {tab === "micronutrients" && (
            <DriMicronutrientsPanel
              micronutrients={summary.micronutrients}
              patientSex={patientSex}
              patientAgeYears={patientAgeYears}
              patientName={patientName}
              isTemplate={initialPlan.isTemplate}
            />
          )}

          {tab === "shopping" && (
            <div className="card space-y-4 p-5 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-heading text-2xl">Lista de compras automática</h2>
                <div className="flex gap-1.5">
                  {[7, 14, 30].map((d) => (
                    <button
                      key={d}
                      type="button"
                      className={`btn btn-sm ${shopDays === d ? "btn-primary" : "btn-outline"}`}
                      onClick={() => setShopDays(d)}
                    >
                      {d} dias
                    </button>
                  ))}
                </div>
              </div>
              {shoppingList.map((group) => (
                <div key={group.category}>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--accent)]">{group.category}</h3>
                  <ul className="mt-1 divide-y divide-[color-mix(in_oklab,var(--ink)_6%,transparent)] text-sm">
                    {group.items.map((it) => (
                      <li key={it.foodId} className="flex justify-between py-1.5">
                        <span>{it.name}</span>
                        <span className="font-semibold tabular-nums">{it.displayAmount}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
              {shoppingList.length === 0 && (
                <p className="text-sm text-[var(--muted)]">Adicione alimentos ao plano primeiro.</p>
              )}
            </div>
          )}

          {tab === "recipes" && (
            <div className="space-y-4">
              {recipes.length === 0 && (
                <div className="card p-6 text-sm text-[var(--muted)]">
                  Nenhuma receita gerada ainda. Clique em <strong>Gerar receitas IA</strong> para criar receitas com os ingredientes deste plano.
                </div>
              )}
              {recipes.map((r, i) => (
                <div key={i} className="card p-5">
                  <div className="flex items-baseline justify-between gap-2">
                    <h3 className="font-heading text-xl">{r.title}</h3>
                    <span className="text-xs text-[var(--muted)]">{r.prepTimeMin} min</span>
                  </div>
                  <p className="mt-2 text-xs font-bold uppercase text-[var(--muted)]">Ingredientes</p>
                  <ul className="mt-1 list-disc pl-5 text-sm">
                    {r.ingredients.map((ing, ii) => (
                      <li key={ii}>{ing}</li>
                    ))}
                  </ul>
                  <p className="mt-3 text-xs font-bold uppercase text-[var(--muted)]">Modo de preparo</p>
                  <ol className="mt-1 list-decimal space-y-1 pl-5 text-sm">
                    {r.steps.map((st, si) => (
                      <li key={si}>{st}</li>
                    ))}
                  </ol>
                  {r.tip && <p className="mt-2 text-xs font-medium text-[var(--brand)]">Dica: {r.tip}</p>}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Sticky Sidebar: Real-Time Nutrition Summary & Collapsible Targets */}
        <aside className="space-y-3.5 xl:sticky xl:top-5 xl:self-start">
          <div className="card space-y-4 p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-heading text-lg">Resumo nutricional</h2>
              <span className="text-[11px] font-semibold text-[var(--muted)]">{waterMl} ml água</span>
            </div>

            <div className="space-y-3">
              {[
                { label: "Energia", val: Math.round(summary.total.energyKcal), target: targetKcal, unit: "kcal" },
                {
                  label: `Proteína (${summary.macroPct.protein}%)`,
                  val: Math.round(summary.total.proteinG),
                  target: targetProteinG,
                  unit: "g",
                },
                {
                  label: `Carboidrato (${summary.macroPct.carbs}%)`,
                  val: Math.round(summary.total.carbsG),
                  target: targetCarbsG,
                  unit: "g",
                },
                {
                  label: `Gordura (${summary.macroPct.fat}%)`,
                  val: Math.round(summary.total.fatG),
                  target: targetFatG,
                  unit: "g",
                },
              ].map((row) => {
                const pct = row.target > 0 ? Math.min(130, Math.round((row.val / row.target) * 100)) : 0;
                const over = pct > 108;
                return (
                  <div key={row.label}>
                    <div className="flex justify-between text-xs tabular-nums">
                      <span className="text-[var(--muted)]">{row.label}</span>
                      <span className={`font-semibold ${over ? "text-[var(--accent)]" : "text-[var(--ink)]"}`}>
                        {row.val} / {Math.round(row.target)} {row.unit}
                      </span>
                    </div>
                    <div className="mt-1 h-2 overflow-hidden rounded-full bg-[var(--paper)]">
                      <div
                        className="h-full rounded-full transition-all duration-200"
                        style={{
                          width: `${Math.min(100, pct)}%`,
                          background: over ? "var(--accent)" : "var(--brand)",
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Calorie distribution by meal */}
            {meals.length > 0 && summary.total.energyKcal > 0 && (
              <div className="space-y-1.5 border-t border-[color-mix(in_oklab,var(--ink)_7%,transparent)] pt-3">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--muted)]">
                  Distribuição por refeição
                </p>
                {meals.map((m, idx) => {
                  const kcal = Math.round(summary.byMeal[idx]?.totals.energyKcal || 0);
                  const pct = Math.round((kcal / totalKcalActual) * 100);
                  return (
                    <div key={idx} className="flex items-center justify-between gap-2 text-[11px] tabular-nums">
                      <span className="truncate text-[var(--muted)]">{m.name}</span>
                      <span className="shrink-0 font-medium text-[var(--ink)]">
                        {kcal} kcal ({pct}%)
                      </span>
                    </div>
                  );
                })}
              </div>
            )}

            {summary.perKg && (
              <div className="rounded-xl bg-[var(--paper)] px-3 py-2 text-[11px] tabular-nums">
                <p className="font-semibold text-[var(--ink)]">Por kg ({patientWeightKg} kg)</p>
                <p className="text-[var(--muted)]">
                  P {summary.perKg.protein} · C {summary.perKg.carbs} · G {summary.perKg.fat} g/kg
                </p>
              </div>
            )}

            <div className="space-y-1.5 border-t border-[color-mix(in_oklab,var(--ink)_7%,transparent)] pt-3 text-[11px] tabular-nums text-[var(--muted)]">
              <p>
                Fibras: {Math.round(summary.total.fiberG)} g · Sódio: {Math.round(summary.total.sodiumMg)} mg
              </p>
              <p>
                Cálcio: {Math.round(summary.total.calciumMg)} mg · Ferro: {summary.total.ironMg.toFixed(1)} mg
              </p>
              <p>
                Potássio: {Math.round(summary.total.potassiumMg)} mg · Vit. C: {Math.round(summary.total.vitaminCMg)} mg
              </p>
              {driPreview.summary.aboveUlCount > 0 && (
                <p className="flex items-center gap-1 rounded-lg bg-rose-50 px-2 py-1 text-[11px] font-semibold text-rose-800">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                  <span>{driPreview.summary.aboveUlCount} nutriente(s) acima da UL</span>
                </p>
              )}
              <button
                type="button"
                onClick={() => setTab("micronutrients")}
                className="inline-flex items-center gap-1 pt-0.5 text-[11px] font-semibold text-[var(--brand)] hover:underline"
              >
                <Activity className="h-3 w-3" />
                <span>Abrir painel DRI completo ({driPreview.summary.adequateCount}/{driPreview.summary.totalCount} adequados) →</span>
              </button>
            </div>
          </div>

          {/* Collapsible Targets Editor */}
          <div className="card overflow-hidden">
            <button
              type="button"
              onClick={() => setTargetsOpen((v) => !v)}
              className="flex w-full items-center justify-between px-4 py-3 text-left text-xs font-semibold text-[var(--ink)] hover:bg-[var(--paper)]/45"
            >
              <span>Editar metas do plano</span>
              <ChevronDown className={`h-4 w-4 text-[var(--muted)] transition ${targetsOpen ? "rotate-180" : ""}`} />
            </button>
            {targetsOpen && (
              <div className="space-y-3 border-t border-[color-mix(in_oklab,var(--ink)_7%,transparent)] p-4 text-xs">
                {latestCalculation && (
                  <button
                    type="button"
                    onClick={applyLatestCalc}
                    className="btn btn-ghost btn-sm w-full !text-xs"
                  >
                    Aplicar último cálculo ({Math.round(latestCalculation.targetKcal)} kcal)
                  </button>
                )}

                <div className="flex items-center justify-between gap-1 rounded-lg bg-[var(--paper)] p-1">
                  {(
                    [
                      ["g", "Gramas"],
                      ["pct", "% Kcal"],
                      ...(patientWeightKg ? [["gkg", "g/kg"]] : []),
                    ] as Array<["g" | "gkg" | "pct", string]>
                  ).map(([mode, label]) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => setMacroUnitMode(mode)}
                      className={`flex-1 rounded-md py-1 text-[11px] font-semibold transition ${
                        macroUnitMode === mode ? "bg-white text-[var(--ink)] shadow-xs" : "text-[var(--muted)]"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <label className="space-y-1">
                    <span className="text-[var(--muted)]">Kcal</span>
                    <input
                      type="number"
                      className="input !min-h-[36px] !py-1 text-xs tabular-nums"
                      value={targetKcal}
                      onChange={(e) => {
                        setTargetKcal(Number(e.target.value) || 0);
                        setDirty(true);
                      }}
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[var(--muted)]">Água (ml)</span>
                    <input
                      type="number"
                      className="input !min-h-[36px] !py-1 text-xs tabular-nums"
                      value={waterMl}
                      onChange={(e) => {
                        setWaterMl(Number(e.target.value) || 0);
                        setDirty(true);
                      }}
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[var(--muted)]">Proteína ({macroUnitMode === "pct" ? "%" : macroUnitMode === "gkg" ? "g/kg" : "g"})</span>
                    <input
                      type="number"
                      step={macroUnitMode === "gkg" ? "0.1" : "1"}
                      className="input !min-h-[36px] !py-1 text-xs tabular-nums"
                      value={displayMacroTarget("protein", targetProteinG)}
                      onChange={(e) => updateMacroFromUnit("protein", Number(e.target.value))}
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[var(--muted)]">Carbo ({macroUnitMode === "pct" ? "%" : macroUnitMode === "gkg" ? "g/kg" : "g"})</span>
                    <input
                      type="number"
                      step={macroUnitMode === "gkg" ? "0.1" : "1"}
                      className="input !min-h-[36px] !py-1 text-xs tabular-nums"
                      value={displayMacroTarget("carbs", targetCarbsG)}
                      onChange={(e) => updateMacroFromUnit("carbs", Number(e.target.value))}
                    />
                  </label>
                  <label className="col-span-2 space-y-1">
                    <span className="text-[var(--muted)]">Gordura ({macroUnitMode === "pct" ? "%" : macroUnitMode === "gkg" ? "g/kg" : "g"})</span>
                    <input
                      type="number"
                      step={macroUnitMode === "gkg" ? "0.1" : "1"}
                      className="input !min-h-[36px] !py-1 text-xs tabular-nums"
                      value={displayMacroTarget("fat", targetFatG)}
                      onChange={(e) => updateMacroFromUnit("fat", Number(e.target.value))}
                    />
                  </label>
                </div>
              </div>
            )}
          </div>
        </aside>
      </div>

      {/* Modal: Contextual Food Picker (with photos!) */}
      <ResponsiveDialog
        open={pickerMealIdx !== null}
        onClose={() => setPickerMealIdx(null)}
        variant="modal"
        size="xl"
        title={`Adicionar em ${pickerMealIdx !== null ? meals[pickerMealIdx]?.name || "Refeição" : "Refeição"}`}
        description="Clique no alimento para adicionar imediatamente. Você pode adicionar vários seguidos."
        footer={
          <button type="button" className="btn btn-primary btn-sm" onClick={() => setPickerMealIdx(null)}>
            Concluir
          </button>
        }
      >
        <div className="space-y-3.5">
          {meals.length > 1 && pickerMealIdx !== null && (
            <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5">
              {meals.map((m, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setPickerMealIdx(idx)}
                  className={`shrink-0 rounded-full border px-3 py-1 text-xs font-semibold transition ${
                    pickerMealIdx === idx
                      ? "border-[var(--brand)] bg-[var(--brand)] text-white"
                      : "border-[color-mix(in_oklab,var(--ink)_10%,transparent)] bg-white text-[var(--ink)]"
                  }`}
                >
                  {m.name} ({m.items.length})
                </button>
              ))}
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--muted)]" />
              <input
                ref={searchInputRef}
                className="input !pl-10"
                placeholder="Buscar alimento (arroz, frango, ovo, banana, aipim…)"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>
            <select
              className="input !w-full sm:!w-40"
              value={searchSource}
              onChange={(e) => setSearchSource(e.target.value)}
            >
              <option value="">Todas as fontes</option>
              <option value="TACO">TACO</option>
              <option value="IBGE">IBGE</option>
              <option value="CUSTOM">Próprios</option>
              <option value="OFF">Open Food Facts</option>
              <option value="USDA">USDA</option>
            </select>
          </div>

          {/* Clinical Filters & Patient Allergen Guard */}
          <div className="space-y-2 rounded-2xl border border-[color-mix(in_oklab,var(--ink)_8%,transparent)] bg-[var(--paper)]/55 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--muted)]">
                Filtros clínicos rápidos
              </span>
              {hasPatientRestrictions && (
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800">
                  <input
                    type="checkbox"
                    checked={excludePatientAllergens}
                    onChange={(e) => setExcludePatientAllergens(e.target.checked)}
                    className="h-3.5 w-3.5 accent-[var(--brand)]"
                  />
                  <ShieldCheck className="h-3.5 w-3.5" />
                  <span>
                    Excluir alergênicos do paciente
                    {searchExcludedAllergensCount > 0 ? ` (${searchExcludedAllergensCount} oculto(s))` : ""}
                  </span>
                </label>
              )}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {CLINICAL_FILTER_OPTIONS.map((opt) => {
                const active = searchClinicalFilters.includes(opt.key);
                return (
                  <button
                    key={opt.key}
                    type="button"
                    title={opt.description}
                    onClick={() =>
                      setSearchClinicalFilters((prev) =>
                        prev.includes(opt.key) ? prev.filter((k) => k !== opt.key) : [...prev, opt.key],
                      )
                    }
                    className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold transition ${
                      active
                        ? "border-[var(--brand)] bg-[var(--brand)] text-white"
                        : "border-[color-mix(in_oklab,var(--ink)_12%,transparent)] bg-white text-[var(--ink)] hover:border-[var(--brand)]/50"
                    }`}
                  >
                    {opt.shortLabel}
                  </button>
                );
              })}
              {searchClinicalFilters.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSearchClinicalFilters([])}
                  className="rounded-full px-2 py-1 text-[11px] font-semibold text-[var(--muted)] underline hover:text-[var(--ink)]"
                >
                  Limpar
                </button>
              )}
            </div>
          </div>

          <div className="divide-y divide-[color-mix(in_oklab,var(--ink)_6%,transparent)] overflow-hidden rounded-2xl border border-[color-mix(in_oklab,var(--ink)_10%,transparent)] bg-white">
            {searching && <p className="p-4 text-center text-xs text-[var(--muted)]">Buscando na base nutricional…</p>}
            {!searching && searchResults.length === 0 && (
              <p className="p-6 text-center text-xs text-[var(--muted)]">Nenhum alimento encontrado.</p>
            )}
            {!searching &&
              searchResults.map((f) => {
                const added = recentlyAddedIds.includes(f.id);
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => addFoodToMeal(f)}
                    className="flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left transition hover:bg-[var(--paper)]/65"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <FoodThumbnail
                        src={f.imagePath}
                        alt={f.name}
                        category={f.category}
                        groupSlug={f.substitutionGroup?.slug}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-[var(--ink)]">
                          {f.name}{" "}
                          <span className="ml-1 rounded-full bg-[var(--paper)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--muted)]">
                            {f.source}
                          </span>
                        </p>
                        <p className="truncate text-xs text-[var(--muted)]">
                          {f.measures[0] ? `${f.measures[0].label} (${f.measures[0].grams}g)` : "100g"} ·{" "}
                          {Math.round(f.energyKcal)} kcal · P{Math.round(f.proteinG)} C{Math.round(f.carbsG)} G
                          {Math.round(f.fatG)}
                        </p>
                      </div>
                    </div>
                    <span
                      className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${
                        added
                          ? "bg-emerald-50 text-emerald-700"
                          : "bg-[color-mix(in_oklab,var(--brand)_12%,transparent)] text-[var(--brand)]"
                      }`}
                    >
                      {added ? <Check className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
                    </span>
                  </button>
                );
              })}
          </div>
        </div>
      </ResponsiveDialog>

      {/* Modal: Substitutions (with photos & clinical filters!) */}
      <ResponsiveDialog
        open={Boolean(subModal)}
        onClose={() => setSubModal(null)}
        size="md"
        title="Substituições automáticas"
        description={subModal ? `Equivalentes nutricionais para: ${subModal.sourceName}` : undefined}
      >
        <div className="space-y-3">
          <div className="space-y-1.5 rounded-2xl border border-[color-mix(in_oklab,var(--ink)_8%,transparent)] bg-[var(--paper)]/55 p-2.5">
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--muted)]">
                Filtrar substituições
              </span>
              {hasPatientRestrictions && (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">
                  <ShieldCheck className="h-3 w-3" />
                  Alergênicos excluídos
                  {subModal?.excludedByAllergens ? ` (${subModal.excludedByAllergens})` : ""}
                </span>
              )}
            </div>
            <div className="flex flex-wrap gap-1">
              {CLINICAL_FILTER_OPTIONS.map((opt) => {
                const active = subClinicalFilters.includes(opt.key);
                return (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => toggleSubClinicalFilter(opt.key)}
                    className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold transition ${
                      active
                        ? "border-[var(--brand)] bg-[var(--brand)] text-white"
                        : "border-[color-mix(in_oklab,var(--ink)_12%,transparent)] bg-white text-[var(--ink)]"
                    }`}
                  >
                    {opt.shortLabel}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2">
            {subLoading && (
              <p className="py-4 text-center text-xs text-[var(--muted)]">Atualizando substituições…</p>
            )}
            {!subLoading &&
              subModal?.suggestions.map((s) => (
                <div
                  key={s.foodId}
                  className="flex items-center justify-between gap-3 rounded-2xl border border-[color-mix(in_oklab,var(--ink)_8%,transparent)] bg-white p-3 text-sm"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <FoodThumbnail src={s.imagePath} alt={s.foodName} category={s.category} size="sm" />
                    <div className="min-w-0">
                      <p className="truncate font-medium text-[var(--ink)]">{s.foodName}</p>
                      <p className="text-xs text-[var(--muted)]">
                        {s.measure
                          ? `${s.measure.quantity} × ${s.measure.label} (${Math.round(s.grams)}g)`
                          : `${Math.round(s.grams)}g`}{" "}
                        · diferença {s.deltaPct > 0 ? "+" : ""}
                        {s.deltaPct}%
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm shrink-0"
                    onClick={() => addSubstitution(s)}
                  >
                    + Adicionar
                  </button>
                </div>
              ))}
            {!subLoading && subModal && subModal.suggestions.length === 0 && (
              <p className="py-4 text-center text-sm text-[var(--muted)]">
                Sem equivalentes compatíveis com os filtros ativos.
              </p>
            )}
          </div>
        </div>
      </ResponsiveDialog>

      {/* Modal: Add Equivalent Group Item */}
      <ResponsiveDialog
        open={equivMealIdx !== null}
        onClose={() => setEquivMealIdx(null)}
        size="lg"
        title={`Adicionar Lista de Equivalentes${equivMealIdx !== null ? ` — ${meals[equivMealIdx]?.name || ""}` : ""}`}
        description="Prescreva por porções de um grupo de equivalentes. O paciente verá a lista completa de opções e medidas caseiras no app e no PDF."
        footer={
          <>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEquivMealIdx(null)}>
              Cancelar
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={availableGroups.length === 0}
              onClick={addEquivalentGroupToMeal}
            >
              <ListChecks className="h-3.5 w-3.5" />
              <span>Adicionar porções</span>
            </button>
          </>
        }
      >
        {(() => {
          const activeGroup =
            availableGroups.find((g) => g.id === selectedGroupId) || availableGroups[0] || null;
          const previewEst = activeGroup
            ? scaleEquivalentEstimate(activeGroup.portionEstimate, equivPortions)
            : null;
          return (
            <div className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-[1fr_140px]">
                <label className="space-y-1">
                  <span className="text-xs font-semibold text-[var(--ink)]">Grupo de equivalentes</span>
                  <select
                    className="input"
                    value={activeGroup?.id || ""}
                    onChange={(e) => setSelectedGroupId(e.target.value)}
                  >
                    {availableGroups.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name} (~{Math.round(g.portionEstimate.kcal)} kcal/porção)
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-xs font-semibold text-[var(--ink)]">Porções</span>
                  <input
                    type="number"
                    min={0.25}
                    max={12}
                    step={0.5}
                    className="input tabular-nums"
                    value={equivPortions}
                    onChange={(e) => setEquivPortions(Math.max(0.25, Number(e.target.value) || 0.5))}
                  />
                </label>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {[0.5, 1, 1.5, 2, 2.5, 3].map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setEquivPortions(p)}
                    className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                      equivPortions === p
                        ? "bg-[var(--brand)] text-white"
                        : "bg-[var(--paper)] text-[var(--ink)] hover:bg-[var(--paper)]/80"
                    }`}
                  >
                    {formatPortionsLabel(p)}
                  </button>
                ))}
              </div>

              {previewEst && activeGroup && (
                <div className="space-y-3 rounded-2xl border border-[color-mix(in_oklab,var(--brand)_22%,transparent)] bg-[color-mix(in_oklab,var(--brand)_5%,var(--paper))] p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-bold text-[var(--ink)]">
                      Média estimada ({formatPortionsLabel(equivPortions)} de {activeGroup.name})
                    </span>
                    <span className="rounded-full bg-white px-2.5 py-0.5 font-bold tabular-nums text-[var(--brand)]">
                      ~{Math.round(previewEst.kcal)} kcal · P {previewEst.proteinG}g · C {previewEst.carbsG}g · G {previewEst.fatG}g
                    </span>
                  </div>
                  {activeGroup.examples.length > 0 && (
                    <div className="space-y-1.5">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--muted)]">
                        Exemplos exibidos ao paciente (referência para 1 porção)
                      </p>
                      <div className="grid gap-1.5 sm:grid-cols-2">
                        {activeGroup.examples.slice(0, 6).map((ex) => (
                          <div
                            key={ex.id}
                            className="flex items-center justify-between gap-2 rounded-xl bg-white px-2.5 py-1.5 text-xs"
                          >
                            <span className="truncate font-medium text-[var(--ink)]">{ex.name}</span>
                            <span className="shrink-0 text-[11px] tabular-nums text-[var(--muted)]">
                              {ex.measureLabel} ({ex.grams}g)
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              <label className="block space-y-1">
                <span className="text-xs font-semibold text-[var(--ink)]">Observação opcional</span>
                <input
                  className="input"
                  placeholder="Ex.: dar preferência a opções integrais ou da estação…"
                  value={equivNotes}
                  onChange={(e) => setEquivNotes(e.target.value)}
                />
              </label>
            </div>
          );
        })()}
      </ResponsiveDialog>

      {/* Modal: Add Qualitative Guidance Item */}
      <ResponsiveDialog
        open={qualMealIdx !== null}
        onClose={() => setQualMealIdx(null)}
        size="md"
        title={`Adicionar Orientação Qualitativa${qualMealIdx !== null ? ` — ${meals[qualMealIdx]?.name || ""}` : ""}`}
        description="Adicione uma orientação comportamental ou qualitativa estruturada nesta refeição (sem necessidade de pesagem em gramas)."
        footer={
          <>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setQualMealIdx(null)}>
              Cancelar
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={!qualText.trim()}
              onClick={addQualitativeToMeal}
            >
              <BookOpenText className="h-3.5 w-3.5" />
              <span>Adicionar orientação</span>
            </button>
          </>
        }
      >
        <div className="space-y-3.5">
          <div>
            <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--muted)]">
              Sugestões rápidas
            </p>
            <div className="flex flex-wrap gap-1.5">
              {QUALITATIVE_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setQualText(preset)}
                  className="rounded-xl border border-[color-mix(in_oklab,var(--ink)_10%,transparent)] bg-[var(--paper)]/70 px-2.5 py-1.5 text-left text-[11px] font-medium text-[var(--ink)] hover:bg-white"
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>
          <label className="block space-y-1">
            <span className="text-xs font-semibold text-[var(--ink)]">Orientação qualitativa</span>
            <textarea
              className="input min-h-24 text-sm"
              placeholder="Ex.: Preencher metade do prato com vegetais coloridos crus e cozidos…"
              value={qualText}
              onChange={(e) => setQualText(e.target.value)}
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-semibold text-[var(--ink)]">Nota adicional (opcional)</span>
            <input
              className="input text-xs"
              placeholder="Ex.: temperar com limão e 1 fio de azeite extravirgem"
              value={qualNotes}
              onChange={(e) => setQualNotes(e.target.value)}
            />
          </label>
        </div>
      </ResponsiveDialog>

      {/* Modal: Move Item Between Meals */}
      <ResponsiveDialog
        open={Boolean(moveItemCtx)}
        onClose={() => setMoveItemCtx(null)}
        size="sm"
        title="Mover alimento"
        description={moveItemCtx ? `Escolha a refeição de destino para "${moveItemCtx.name}"` : undefined}
      >
        <div className="space-y-1.5">
          {meals.map((m, idx) => (
            <button
              key={idx}
              type="button"
              disabled={idx === moveItemCtx?.mealIdx}
              onClick={() => moveItemCtx && transferItemToMeal(moveItemCtx.mealIdx, moveItemCtx.itemIdx, idx)}
              className="flex w-full items-center justify-between rounded-xl border border-[color-mix(in_oklab,var(--ink)_8%,transparent)] bg-white px-3.5 py-2.5 text-left text-sm transition hover:bg-[var(--paper)] disabled:opacity-45"
            >
              <span className="font-medium">{m.name}</span>
              <span className="text-xs text-[var(--muted)]">
                {idx === moveItemCtx?.mealIdx ? "Atual" : `${m.items.length} item(ns)`}
              </span>
            </button>
          ))}
        </div>
      </ResponsiveDialog>

      {/* Modal: Apply Template */}
      <ResponsiveDialog
        open={templateModalOpen}
        onClose={() => setTemplateModalOpen(false)}
        size="md"
        title="Aplicar template"
        description="Substitui as refeições atuais pelas refeições do modelo selecionado (você pode revisar antes de salvar)."
      >
        <div className="space-y-2">
          {templates.map((tpl) => (
            <div
              key={tpl.id}
              className="flex items-center justify-between gap-3 rounded-2xl border border-[color-mix(in_oklab,var(--ink)_8%,transparent)] bg-white p-3.5"
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-[var(--ink)]">{tpl.title}</p>
                <p className="text-xs text-[var(--muted)]">
                  {tpl.mealsCount} refeição(ões) · {tpl.targetKcal ? `${Math.round(tpl.targetKcal)} kcal` : "Sem meta"}
                </p>
              </div>
              <button
                type="button"
                disabled={applyingTemplate}
                onClick={() => applyTemplate(tpl.id)}
                className="btn btn-primary btn-sm shrink-0"
              >
                {applyingTemplate ? "Aplicando…" : "Aplicar"}
              </button>
            </div>
          ))}
        </div>
      </ResponsiveDialog>

      {/* Modal: Clone as Variant */}
      <ResponsiveDialog
        open={cloneVariantOpen}
        onClose={() => !cloningVariant && setCloneVariantOpen(false)}
        size="md"
        title="Clonar como nova variação"
        description="Cria uma cópia deste cardápio com dias complementares para montar rotinas como Dia de Treino vs. Dia de Descanso."
        footer={
          <>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              disabled={cloningVariant}
              onClick={() => setCloneVariantOpen(false)}
            >
              Cancelar
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={cloningVariant}
              onClick={submitCloneVariant}
            >
              <Layers className="h-3.5 w-3.5" />
              <span>{cloningVariant ? "Clonando…" : "Criar variação"}</span>
            </button>
          </>
        }
      >
        <div className="space-y-3.5">
          <div>
            <label className="mb-1 block text-xs font-semibold text-[var(--ink)]">Rótulo da variação</label>
            <input
              className="input"
              value={cloneVariantLabel}
              onChange={(e) => setCloneVariantLabel(e.target.value)}
              placeholder="Ex.: Dia de Descanso"
              maxLength={60}
            />
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {VARIANT_LABEL_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setCloneVariantLabel(preset)}
                  className="rounded-full bg-[var(--paper)] px-2.5 py-1 text-[11px] font-semibold text-[var(--muted)] hover:text-[var(--ink)]"
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-[var(--ink)]">Título da nova variação</label>
            <input
              className="input"
              value={cloneVariantTitle}
              onChange={(e) => setCloneVariantTitle(e.target.value)}
              maxLength={140}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-[var(--ink)]">Dias da semana</label>
            <div className="flex flex-wrap gap-1.5">
              {WEEKDAY_OPTIONS.map((wd) => {
                const selected = cloneVariantWeekdays.includes(wd.value);
                return (
                  <button
                    key={wd.value}
                    type="button"
                    onClick={() =>
                      setCloneVariantWeekdays((prev) =>
                        prev.includes(wd.value)
                          ? prev.filter((d) => d !== wd.value)
                          : [...prev, wd.value].sort((a, b) => a - b),
                      )
                    }
                    className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                      selected
                        ? "border-[var(--brand)] bg-[var(--brand)] text-white"
                        : "border-[color-mix(in_oklab,var(--ink)_12%,transparent)] bg-[var(--paper)]/70 text-[var(--ink)]"
                    }`}
                  >
                    {wd.short}
                  </button>
                );
              })}
            </div>
          </div>
          <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-[var(--ink)]">
            <input
              type="checkbox"
              checked={cloneVariantActivate}
              onChange={(e) => setCloneVariantActivate(e.target.checked)}
              className="h-4 w-4 rounded accent-[var(--brand)]"
            />
            <span>Ativar esta variação junto com o plano atual</span>
          </label>
        </div>
      </ResponsiveDialog>

      {/* Modal: Confirm Delete Plan */}
      <ResponsiveDialog
        open={deleteConfirmOpen}
        onClose={() => !deleting && setDeleteConfirmOpen(false)}
        size="sm"
        title={initialPlan.isTemplate ? "Excluir template?" : "Excluir plano alimentar?"}
        description={
          isActive
            ? `Atenção: "${title}" é o plano ATIVO do paciente no app. Ao excluir, o paciente ficará sem plano ativo até você ativar outro.`
            : `Tem certeza que deseja excluir "${title}"? Esta ação não pode ser desfeita.`
        }
        footer={
          <>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              disabled={deleting}
              onClick={() => setDeleteConfirmOpen(false)}
            >
              Cancelar
            </button>
            <button type="button" className="btn btn-danger btn-sm" disabled={deleting} onClick={deleteCurrentPlan}>
              <Trash2 className="h-3.5 w-3.5" />
              <span>{deleting ? "Excluindo…" : "Excluir definitivamente"}</span>
            </button>
          </>
        }
      >
        <p className="text-xs leading-relaxed text-[var(--muted)]">
          Todas as refeições, itens, substituições e receitas vinculadas a este plano serão removidos permanentemente.
        </p>
      </ResponsiveDialog>

      <AiDraftDialog
        open={aiDialogOpen}
        planId={planId}
        initialMealsCount={Math.max(4, meals.length || 5)}
        initialNotes={notes}
        onClose={() => setAiDialogOpen(false)}
        onGenerated={handleAiDraftGenerated}
        onError={(msg) => setStatus({ tone: "err", text: msg })}
      />
    </div>
  );
}

function MealItemRow({
  item,
  itemIdx,
  mealCount,
  itemCount,
  rowNut,
  noteOpen,
  onToggleNote,
  onUpdate,
  onMove,
  onOpenMoveMeal,
  onOpenSubs,
  onRemove,
  onRemoveSub,
}: {
  item: BuilderMealItem;
  itemIdx: number;
  mealCount: number;
  itemCount: number;
  rowNut: ReturnType<typeof nutrientsForGrams> | null;
  noteOpen: boolean;
  onToggleNote: () => void;
  onUpdate: (patch: Partial<BuilderMealItem>) => void;
  onMove: (delta: -1 | 1) => void;
  onOpenMoveMeal: () => void;
  onOpenSubs: () => void;
  onRemove: () => void;
  onRemoveSub: (subIdx: number) => void;
}) {
  const mode = item.mode || "QUANTITATIVE";

  if (mode === "QUALITATIVE") {
    return (
      <div className="group space-y-2 bg-[color-mix(in_oklab,var(--brand)_3%,white)] p-3.5 sm:px-4 sm:py-3">
        <div className="flex items-start justify-between gap-2.5">
          <div className="flex min-w-0 flex-1 items-start gap-2.5">
            <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[color-mix(in_oklab,var(--brand)_12%,transparent)] text-[var(--brand)]">
              <BookOpenText className="h-4 w-4" />
            </span>
            <div className="min-w-0 flex-1 space-y-1.5">
              <span className="inline-block rounded-full bg-[color-mix(in_oklab,var(--brand)_10%,transparent)] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[var(--brand)]">
                Orientação qualitativa
              </span>
              <textarea
                rows={2}
                aria-label="Texto da orientação qualitativa"
                className="w-full rounded-xl border border-[color-mix(in_oklab,var(--ink)_10%,transparent)] bg-white px-2.5 py-1.5 text-sm font-medium text-[var(--ink)] outline-none focus:border-[var(--brand)]"
                value={item.qualitativeText || ""}
                onChange={(e) => onUpdate({ qualitativeText: e.target.value })}
              />
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-0.5">
            <button
              type="button"
              onClick={onToggleNote}
              className={`inline-flex h-8 w-8 items-center justify-center rounded-lg transition ${
                item.notes || noteOpen ? "bg-[var(--paper)] text-[var(--brand)]" : "text-[var(--muted)] hover:bg-[var(--paper)]"
              }`}
              title="Nota adicional"
            >
              <MessageSquareText className="h-3.5 w-3.5" />
            </button>
            {mealCount > 1 && (
              <button
                type="button"
                onClick={onOpenMoveMeal}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--muted)] hover:bg-[var(--paper)]"
                title="Mover para outra refeição"
              >
                <FolderInput className="h-3.5 w-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={() => onMove(-1)}
              disabled={itemIdx === 0}
              className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-[var(--muted)] hover:bg-[var(--paper)] disabled:opacity-25"
              title="Subir item"
            >
              <ArrowUp className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onMove(1)}
              disabled={itemIdx === itemCount - 1}
              className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-[var(--muted)] hover:bg-[var(--paper)] disabled:opacity-25"
              title="Descer item"
            >
              <ArrowDown className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={onRemove}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--muted)] hover:bg-rose-50 hover:text-rose-700"
              title="Remover orientação"
            >
              <Trash2 className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
            </button>
          </div>
        </div>
        {(noteOpen || item.notes) && (
          <div className="sm:pl-[46px]">
            <input
              className="w-full rounded-lg border border-[color-mix(in_oklab,var(--ink)_10%,transparent)] bg-white px-2.5 py-1.5 text-xs text-[var(--ink)] outline-none placeholder:text-[var(--muted)] focus:border-[var(--brand)]"
              placeholder="Nota adicional para esta orientação…"
              value={item.notes || ""}
              onChange={(e) => onUpdate({ notes: e.target.value })}
            />
          </div>
        )}
      </div>
    );
  }

  if (mode === "EQUIVALENT_GROUP") {
    const group = item.substitutionGroup;
    const estKcal = item.estimatedKcal ?? (group ? group.portionEstimate.kcal * item.quantity : 0);
    const estP = item.estimatedProteinG ?? (group ? group.portionEstimate.proteinG * item.quantity : 0);
    const estC = item.estimatedCarbsG ?? (group ? group.portionEstimate.carbsG * item.quantity : 0);
    const estF = item.estimatedFatG ?? (group ? group.portionEstimate.fatG * item.quantity : 0);

    function changePortions(nextPortions: number) {
      const clamped = Math.max(0.25, Math.min(20, Math.round(nextPortions * 4) / 4));
      if (group) {
        const scaled = scaleEquivalentEstimate(group.portionEstimate, clamped);
        onUpdate({
          quantity: clamped,
          estimatedKcal: scaled.kcal,
          estimatedProteinG: scaled.proteinG,
          estimatedCarbsG: scaled.carbsG,
          estimatedFatG: scaled.fatG,
          estimatedFiberG: scaled.fiberG,
        });
      } else {
        onUpdate({ quantity: clamped });
      }
    }

    return (
      <div className="group space-y-2.5 bg-[color-mix(in_oklab,var(--accent)_4%,white)] p-3.5 sm:px-4 sm:py-3">
        <div className="flex items-start justify-between gap-2.5">
          <div className="flex min-w-0 flex-1 items-start gap-2.5">
            <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[color-mix(in_oklab,var(--accent)_14%,transparent)] text-[var(--accent)]">
              <ListChecks className="h-4 w-4" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="rounded-full bg-[color-mix(in_oklab,var(--accent)_14%,transparent)] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[var(--accent)]">
                  Lista de equivalentes
                </span>
                <p className="text-sm font-semibold leading-snug text-[var(--ink)]">
                  {formatPortionsLabel(item.quantity)} de {group?.name || "Grupo de equivalentes"}
                </p>
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] tabular-nums">
                <span className="rounded-md bg-[color-mix(in_oklab,var(--brand)_10%,transparent)] px-1.5 py-0.5 font-bold text-[var(--brand)]">
                  ~{Math.round(estKcal)} kcal
                </span>
                <span className="text-[var(--muted)]">
                  P <strong className="font-semibold text-[var(--ink)]">{estP.toFixed(1)}g</strong>
                </span>
                <span className="text-[var(--muted)]">
                  C <strong className="font-semibold text-[var(--ink)]">{estC.toFixed(1)}g</strong>
                </span>
                <span className="text-[var(--muted)]">
                  G <strong className="font-semibold text-[var(--ink)]">{estF.toFixed(1)}g</strong>
                </span>
              </div>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-0.5">
            <button
              type="button"
              onClick={onToggleNote}
              className={`inline-flex h-8 w-8 items-center justify-center rounded-lg transition ${
                item.notes || noteOpen ? "bg-[var(--paper)] text-[var(--brand)]" : "text-[var(--muted)] hover:bg-[var(--paper)]"
              }`}
              title="Observação"
            >
              <MessageSquareText className="h-3.5 w-3.5" />
            </button>
            {mealCount > 1 && (
              <button
                type="button"
                onClick={onOpenMoveMeal}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--muted)] hover:bg-[var(--paper)]"
                title="Mover para outra refeição"
              >
                <FolderInput className="h-3.5 w-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={() => onMove(-1)}
              disabled={itemIdx === 0}
              className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-[var(--muted)] hover:bg-[var(--paper)] disabled:opacity-25"
              title="Subir item"
            >
              <ArrowUp className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onMove(1)}
              disabled={itemIdx === itemCount - 1}
              className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-[var(--muted)] hover:bg-[var(--paper)] disabled:opacity-25"
              title="Descer item"
            >
              <ArrowDown className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={onRemove}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--muted)] hover:bg-rose-50 hover:text-rose-700"
              title="Remover item"
            >
              <Trash2 className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
            </button>
          </div>
        </div>

        {/* Portion stepper */}
        <div className="flex flex-wrap items-center gap-2 sm:pl-[46px]">
          <div className="inline-flex items-center rounded-xl border border-[color-mix(in_oklab,var(--ink)_12%,transparent)] bg-white">
            <button
              type="button"
              onClick={() => changePortions(item.quantity - 0.5)}
              className="px-2.5 py-1 text-xs font-bold text-[var(--ink)] hover:bg-[var(--paper)]"
              aria-label="Diminuir porções"
            >
              −
            </button>
            <span className="px-2.5 text-xs font-bold tabular-nums text-[var(--ink)]">
              {formatPortionsLabel(item.quantity)}
            </span>
            <button
              type="button"
              onClick={() => changePortions(item.quantity + 0.5)}
              className="px-2.5 py-1 text-xs font-bold text-[var(--ink)] hover:bg-[var(--paper)]"
              aria-label="Aumentar porções"
            >
              +
            </button>
          </div>
          {group && group.examples.length > 0 && (
            <p className="min-w-0 flex-1 truncate text-[11px] text-[var(--muted)]">
              Ex.: {group.examples.slice(0, 4).map((e) => `${e.name} (${e.measureLabel})`).join(" · ")}
            </p>
          )}
        </div>

        {(noteOpen || item.notes) && (
          <div className="sm:pl-[46px]">
            <input
              className="w-full rounded-lg border border-[color-mix(in_oklab,var(--ink)_10%,transparent)] bg-white px-2.5 py-1.5 text-xs text-[var(--ink)] outline-none placeholder:text-[var(--muted)] focus:border-[var(--brand)]"
              placeholder="Observação para este grupo de equivalentes…"
              value={item.notes || ""}
              onChange={(e) => onUpdate({ notes: e.target.value })}
            />
          </div>
        )}
      </div>
    );
  }

  if (!item.food || !rowNut) return null;
  const food = item.food;
  const hasSubsOrNote = item.substitutions.length > 0 || Boolean(item.notes) || noteOpen;

  return (
    <div className="group space-y-2.5 p-3.5 transition hover:bg-[var(--paper)]/25 sm:px-4 sm:py-3">
      {/* Row 1: Food identity + nutrition summary + desktop actions */}
      <div className="flex items-start justify-between gap-2.5">
        <div className="flex min-w-0 flex-1 items-start gap-2.5">
          <FoodThumbnail
            src={food.imagePath}
            alt={food.name}
            category={food.category}
            groupSlug={food.substitutionGroup?.slug}
            size="sm"
            className="mt-0.5 shrink-0"
          />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold leading-snug text-[var(--ink)]">{food.name}</p>
            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] tabular-nums">
              <span className="rounded-md bg-[color-mix(in_oklab,var(--brand)_10%,transparent)] px-1.5 py-0.5 font-bold text-[var(--brand)]">
                {Math.round(rowNut.energyKcal)} kcal
              </span>
              <span className="text-[var(--muted)]">
                P <strong className="font-semibold text-[var(--ink)]">{rowNut.proteinG.toFixed(1)}g</strong>
              </span>
              <span className="text-[var(--muted)]">
                C <strong className="font-semibold text-[var(--ink)]">{rowNut.carbsG.toFixed(1)}g</strong>
              </span>
              <span className="text-[var(--muted)]">
                G <strong className="font-semibold text-[var(--ink)]">{rowNut.fatG.toFixed(1)}g</strong>
              </span>
              {rowNut.fiberG > 0 && (
                <span className="text-[var(--muted)]">
                  F <strong className="font-semibold text-[var(--ink)]">{rowNut.fiberG.toFixed(1)}g</strong>
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Desktop inline actions + Mobile delete button */}
        <div className="flex shrink-0 items-center gap-0.5">
          <div className="hidden items-center gap-0.5 sm:flex">
            <button
              type="button"
              onClick={onOpenSubs}
              className={`inline-flex h-8 items-center gap-1 rounded-lg px-2 text-xs font-semibold transition ${
                item.substitutions.length > 0
                  ? "bg-[color-mix(in_oklab,var(--brand)_10%,transparent)] text-[var(--brand)]"
                  : "text-[var(--muted)] hover:bg-[var(--paper)] hover:text-[var(--ink)]"
              }`}
              title="Gerenciar substituições"
            >
              <ArrowRightLeft className="h-3.5 w-3.5" />
              <span>{item.substitutions.length > 0 ? item.substitutions.length : "Trocas"}</span>
            </button>
            <button
              type="button"
              onClick={onToggleNote}
              className={`inline-flex h-8 w-8 items-center justify-center rounded-lg transition ${
                item.notes || noteOpen
                  ? "bg-[var(--paper)] text-[var(--brand)]"
                  : "text-[var(--muted)] hover:bg-[var(--paper)] hover:text-[var(--ink)]"
              }`}
              title="Observação do alimento"
            >
              <MessageSquareText className="h-3.5 w-3.5" />
            </button>
            {mealCount > 1 && (
              <button
                type="button"
                onClick={onOpenMoveMeal}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--muted)] hover:bg-[var(--paper)] hover:text-[var(--ink)]"
                title="Mover para outra refeição"
              >
                <FolderInput className="h-3.5 w-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={() => onMove(-1)}
              disabled={itemIdx === 0}
              className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-[var(--muted)] hover:bg-[var(--paper)] disabled:opacity-25"
              title="Subir item"
            >
              <ArrowUp className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onMove(1)}
              disabled={itemIdx === itemCount - 1}
              className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-[var(--muted)] hover:bg-[var(--paper)] disabled:opacity-25"
              title="Descer item"
            >
              <ArrowDown className="h-3.5 w-3.5" />
            </button>
          </div>
          <button
            type="button"
            onClick={onRemove}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--muted)] hover:bg-rose-50 hover:text-rose-700"
            title="Remover item"
            aria-label={`Remover ${food.name}`}
          >
            <Trash2 className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
          </button>
        </div>
      </div>

      {/* Row 2: Quantity stepper + user-friendly measure picker + direct grams pill */}
      <div className="sm:pl-[50px]">
        <MealPortionControls
          foodName={food.name}
          measures={food.measures}
          measureId={item.measureId}
          measure={item.measure}
          quantity={item.quantity}
          grams={item.grams}
          onChange={(patch) => onUpdate(patch)}
        />
      </div>

      {/* Mobile touch action strip */}
      <div className="flex flex-wrap items-center justify-between gap-1.5 pt-0.5 sm:hidden">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={onOpenSubs}
            className={`inline-flex min-h-[32px] items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold ${
              item.substitutions.length > 0
                ? "bg-[color-mix(in_oklab,var(--brand)_12%,transparent)] text-[var(--brand)]"
                : "bg-[var(--paper)] text-[var(--ink)]"
            }`}
          >
            <ArrowLeftRight className="h-3 w-3" />
            Trocas ({item.substitutions.length})
          </button>
          <button
            type="button"
            onClick={onToggleNote}
            className={`inline-flex min-h-[32px] items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium ${
              item.notes || noteOpen ? "bg-[color-mix(in_oklab,var(--brand)_12%,transparent)] text-[var(--brand)]" : "bg-[var(--paper)] text-[var(--muted)]"
            }`}
          >
            <MessageSquareText className="h-3 w-3" />
            Nota
          </button>
          {mealCount > 1 && (
            <button
              type="button"
              onClick={onOpenMoveMeal}
              className="inline-flex min-h-[32px] items-center gap-1 rounded-full bg-[var(--paper)] px-2.5 py-1 text-[11px] font-medium text-[var(--muted)]"
            >
              <FolderInput className="h-3 w-3" />
              Mover
            </button>
          )}
        </div>
        {itemCount > 1 && (
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => onMove(-1)}
              disabled={itemIdx === 0}
              className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-[var(--paper)] text-[var(--muted)] disabled:opacity-30"
              aria-label="Subir item"
            >
              <ArrowUp className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onMove(1)}
              disabled={itemIdx === itemCount - 1}
              className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-[var(--paper)] text-[var(--muted)] disabled:opacity-30"
              aria-label="Descer item"
            >
              <ArrowDown className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Row 3: Substitutions & optional inline note */}
      {hasSubsOrNote && (
        <div className="space-y-2 rounded-xl bg-[var(--paper)]/45 p-2.5 sm:ml-[50px]">
          {item.substitutions.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              {item.substitutions.map((s, sIdx) => (
                <span
                  key={sIdx}
                  className="inline-flex items-center gap-1 rounded-full border border-[color-mix(in_oklab,var(--ink)_8%,transparent)] bg-white px-2.5 py-0.5 text-[11px]"
                >
                  <FoodThumbnail
                    src={s.food.imagePath}
                    alt={s.food.name}
                    category={s.food.category}
                    size="xs"
                    className="!h-4 !w-4 !rounded-full !border-0"
                  />
                  <span>
                    ↔ {s.food.name}:{" "}
                    <strong>
                      {s.measure ? `${formatQuantityPtBr(s.quantity)}× ${s.measure.label}` : `${Math.round(s.grams)}g`}
                    </strong>
                  </span>
                  <button
                    type="button"
                    className="ml-0.5 text-rose-700 hover:text-rose-900"
                    onClick={() => onRemoveSub(sIdx)}
                    aria-label="Remover substituição"
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
          )}
          {(noteOpen || item.notes) && (
            <input
              className="w-full rounded-lg border border-[color-mix(in_oklab,var(--ink)_10%,transparent)] bg-white px-2.5 py-1.5 text-xs text-[var(--ink)] outline-none placeholder:text-[var(--muted)] focus:border-[var(--brand)]"
              placeholder="Observação deste alimento (ex.: grelhado sem óleo, bem maduro…)"
              value={item.notes || ""}
              onChange={(e) => onUpdate({ notes: e.target.value })}
            />
          )}
        </div>
      )}
    </div>
  );
}
