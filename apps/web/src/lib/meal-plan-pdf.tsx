import React from "react";
import { Document, Page, Text, View, StyleSheet, renderToBuffer } from "@react-pdf/renderer";
import { buildShoppingList, buildWeightedShoppingList, summarizeMealPlan } from "@apnutri/nutrition";
import {
  computeSubstitutionGroupPortionEstimate,
  formatPortionsLabel,
  toMealItemCalcInput,
} from "@/lib/equivalent-groups";
import {
  formatShoppingBreakdown,
  formatWeekdaysLabel,
  getPlanVariantDisplayName,
} from "@/lib/meal-plan-utils";

export interface PdfMealPlanMeal {
  name: string;
  time?: string | null;
  notes?: string | null;
  items: Array<{
    mode?: "QUANTITATIVE" | "EQUIVALENT_GROUP" | "QUALITATIVE" | string | null;
    grams: number;
    quantity: number;
    notes?: string | null;
    qualitativeText?: string | null;
    estimatedKcal?: number | null;
    estimatedProteinG?: number | null;
    estimatedCarbsG?: number | null;
    estimatedFatG?: number | null;
    estimatedFiberG?: number | null;
    measure?: { label: string } | null;
    food?: {
      id: string;
      name: string;
      category: string;
      energyKcal: number;
      proteinG: number;
      carbsG: number;
      fatG: number;
      fiberG: number;
    } | null;
    substitutionGroup?: {
      id: string;
      slug: string;
      name: string;
      primaryMacro: string;
      foods?: Array<{
        id: string;
        name: string;
        category?: string | null;
        energyKcal: number;
        proteinG: number;
        carbsG: number;
        fatG: number;
        fiberG: number;
        measures?: Array<{ label: string; grams: number; isDefault?: boolean }>;
      }>;
    } | null;
    substitutions: Array<{
      grams: number;
      quantity: number;
      measure?: { label: string } | null;
      food: { name: string };
    }>;
  }>;
}

export interface PdfMealPlanRecipe {
  title: string;
  prepTimeMin: number;
  ingredients: string[];
  steps: string[];
  tip?: string;
}

export interface PdfMealPlanData {
  clinicName: string;
  tagline: string;
  primaryColor: string;
  accentColor: string;
  patientName: string;
  title: string;
  variantLabel?: string | null;
  weekdays?: number[];
  notes?: string | null;
  createdAt: Date;
  waterMl?: number | null;
  targetKcal?: number | null;
  targetProteinG?: number | null;
  targetCarbsG?: number | null;
  targetFatG?: number | null;
  recipes?: PdfMealPlanRecipe[];
  meals: PdfMealPlanMeal[];
}

export interface PdfConsolidatedVariant {
  id: string;
  title: string;
  variantLabel?: string | null;
  weekdays?: number[];
  days: number;
  notes?: string | null;
  waterMl?: number | null;
  targetKcal?: number | null;
  targetProteinG?: number | null;
  targetCarbsG?: number | null;
  targetFatG?: number | null;
  recipes?: PdfMealPlanRecipe[];
  meals: PdfMealPlanMeal[];
}

export interface PdfConsolidatedMealPlanData {
  clinicName: string;
  tagline: string;
  primaryColor: string;
  accentColor: string;
  patientName: string;
  createdAt: Date;
  variants: PdfConsolidatedVariant[];
}

function createPdfStyles(brand: string, accent: string) {
  return StyleSheet.create({
    page: { padding: 28, paddingBottom: 38, fontSize: 10, fontFamily: "Helvetica", color: "#1C2B24" },
    header: { borderBottom: `2 solid ${brand}`, paddingBottom: 10, marginBottom: 14 },
    clinic: { fontSize: 18, fontWeight: "bold", color: brand },
    tagline: { fontSize: 9, color: "#5C6B63", marginTop: 2 },
    title: { fontSize: 14, fontWeight: "bold", marginTop: 10 },
    variantMeta: { fontSize: 9.5, fontWeight: "bold", color: accent, marginTop: 3 },
    metaRow: { flexDirection: "row", justifyContent: "space-between", marginTop: 4, fontSize: 9, color: "#5C6B63" },
    summaryBox: {
      flexDirection: "row",
      justifyContent: "space-between",
      backgroundColor: "#F6F1E7",
      padding: 10,
      borderRadius: 6,
      marginBottom: 14,
    },
    statItem: { alignItems: "center" },
    statLabel: { fontSize: 8, color: "#5C6B63" },
    statVal: { fontSize: 12, fontWeight: "bold", color: brand, marginTop: 2 },
    overviewRow: {
      flexDirection: "row",
      justifyContent: "space-between",
      borderBottom: "1 solid #EEE8DC",
      paddingVertical: 5,
      fontSize: 9,
    },
    overviewHeader: {
      flexDirection: "row",
      justifyContent: "space-between",
      borderBottom: `1 solid ${brand}`,
      paddingBottom: 4,
      marginBottom: 4,
      fontSize: 8.5,
      fontWeight: "bold",
      color: brand,
    },
    mealBox: { marginBottom: 12, border: "1 solid #E5DFD3", borderRadius: 6, padding: 10 },
    mealHeader: {
      flexDirection: "row",
      justifyContent: "space-between",
      borderBottom: "1 solid #EEE8DC",
      paddingBottom: 4,
      marginBottom: 6,
    },
    mealName: { fontSize: 11, fontWeight: "bold", color: brand },
    mealTime: { fontSize: 9, color: accent, fontWeight: "bold" },
    itemRow: { marginBottom: 5 },
    itemMain: { fontSize: 10 },
    itemSub: { fontSize: 8.5, color: "#5C6B63", marginLeft: 10, marginTop: 2 },
    sectionTitle: {
      fontSize: 12,
      fontWeight: "bold",
      color: brand,
      marginTop: 12,
      marginBottom: 6,
      borderBottom: `1 solid ${brand}`,
      paddingBottom: 3,
    },
    sectionSub: { fontSize: 9, color: "#5C6B63", marginBottom: 6 },
    shopCat: { fontSize: 9.5, fontWeight: "bold", marginTop: 6, color: accent },
    shopItem: { fontSize: 9, marginLeft: 8, marginTop: 2 },
    footer: {
      position: "absolute",
      bottom: 18,
      left: 28,
      right: 28,
      fontSize: 8,
      color: "#5C6B63",
      textAlign: "center",
    },
  });
}

function renderMealsSection(meals: PdfMealPlanMeal[], styles: ReturnType<typeof createPdfStyles>) {
  return meals.map((meal, idx) => (
    <View key={idx} style={styles.mealBox} wrap={false}>
      <View style={styles.mealHeader}>
        <Text style={styles.mealName}>{meal.name}</Text>
        {meal.time ? <Text style={styles.mealTime}>{meal.time}</Text> : null}
      </View>
      {meal.items.map((it, iIdx) => {
        const mode = it.mode || "QUANTITATIVE";
        if (mode === "QUALITATIVE") {
          return (
            <View key={iIdx} style={styles.itemRow}>
              <Text style={styles.itemMain}>
                • [Orientação] {it.qualitativeText || "Seguir orientação qualitativa"}
                {it.notes ? ` (${it.notes})` : ""}
              </Text>
            </View>
          );
        }
        if (mode === "EQUIVALENT_GROUP") {
          const groupOpt = it.substitutionGroup
            ? computeSubstitutionGroupPortionEstimate(it.substitutionGroup)
            : null;
          const groupName = it.substitutionGroup?.name || "Grupo de equivalentes";
          const estKcal =
            it.estimatedKcal !== null && it.estimatedKcal !== undefined
              ? Math.round(it.estimatedKcal)
              : groupOpt
                ? Math.round(groupOpt.portionEstimate.kcal * (it.quantity || 1))
                : null;
          return (
            <View key={iIdx} style={styles.itemRow}>
              <Text style={styles.itemMain}>
                • {formatPortionsLabel(it.quantity || 1)} de {groupName}
                {estKcal ? ` (~${estKcal} kcal)` : ""}
                {it.notes ? ` (${it.notes})` : ""}
              </Text>
              {groupOpt && groupOpt.examples.length > 0 ? (
                <Text style={styles.itemSub}>
                  Opções equivalentes (por porção):{" "}
                  {groupOpt.examples
                    .slice(0, 6)
                    .map((ex) => `${ex.name} (${ex.measureLabel} / ${ex.grams}g)`)
                    .join(" | ")}
                </Text>
              ) : null}
            </View>
          );
        }
        const qtyText = it.measure
          ? `${it.quantity} × ${it.measure.label} (${Math.round(it.grams)}g)`
          : `${Math.round(it.grams)}g`;
        return (
          <View key={iIdx} style={styles.itemRow}>
            <Text style={styles.itemMain}>
              • {it.food?.name || "Alimento"} — {qtyText}
              {it.notes ? ` (${it.notes})` : ""}
            </Text>
            {it.substitutions.length > 0 ? (
              <Text style={styles.itemSub}>
                Opções de troca:{" "}
                {it.substitutions
                  .map((s) =>
                    s.measure
                      ? `${s.food.name} (${s.quantity} × ${s.measure.label} / ${Math.round(s.grams)}g)`
                      : `${s.food.name} (${Math.round(s.grams)}g)`,
                  )
                  .join(" | ")}
              </Text>
            ) : null}
          </View>
        );
      })}
      {meal.notes ? <Text style={{ fontSize: 8.5, color: "#5C6B63", marginTop: 4 }}>{meal.notes}</Text> : null}
    </View>
  ));
}

export async function renderMealPlanPdfBuffer(data: PdfMealPlanData): Promise<Buffer> {
  const brand = data.primaryColor || "#3F6B4B";
  const accent = data.accentColor || "#C4785A";
  const styles = createPdfStyles(brand, accent);

  const calcMeals = data.meals.map((m) => ({
    name: m.name,
    items: m.items.map((it) => toMealItemCalcInput(it)),
  }));
  const summary = summarizeMealPlan(calcMeals);
  const shopping = buildShoppingList(calcMeals, 7);
  const hasVariantInfo = Boolean(data.variantLabel?.trim() || (data.weekdays && data.weekdays.length > 0));
  const variantMetaText = [
    data.variantLabel?.trim() || null,
    data.weekdays && data.weekdays.length > 0 ? formatWeekdaysLabel(data.weekdays) : null,
  ]
    .filter(Boolean)
    .join(" · ");

  const doc = (
    <Document>
      <Page size="A4" style={styles.page}>
        <View style={styles.header}>
          <Text style={styles.clinic}>{data.clinicName}</Text>
          <Text style={styles.tagline}>{data.tagline}</Text>
          <Text style={styles.title}>{data.title}</Text>
          {hasVariantInfo && variantMetaText ? <Text style={styles.variantMeta}>{variantMetaText}</Text> : null}
          <View style={styles.metaRow}>
            <Text>Paciente: {data.patientName}</Text>
            <Text>Emitido em: {data.createdAt.toLocaleDateString("pt-BR")}</Text>
          </View>
        </View>

        <View style={styles.summaryBox}>
          <View style={styles.statItem}>
            <Text style={styles.statLabel}>Energia</Text>
            <Text style={styles.statVal}>{Math.round(summary.total.energyKcal)} kcal</Text>
          </View>
          <View style={styles.statItem}>
            <Text style={styles.statLabel}>Proteína</Text>
            <Text style={styles.statVal}>{Math.round(summary.total.proteinG)} g</Text>
          </View>
          <View style={styles.statItem}>
            <Text style={styles.statLabel}>Carboidrato</Text>
            <Text style={styles.statVal}>{Math.round(summary.total.carbsG)} g</Text>
          </View>
          <View style={styles.statItem}>
            <Text style={styles.statLabel}>Gordura</Text>
            <Text style={styles.statVal}>{Math.round(summary.total.fatG)} g</Text>
          </View>
          <View style={styles.statItem}>
            <Text style={styles.statLabel}>Fibras</Text>
            <Text style={styles.statVal}>{Math.round(summary.total.fiberG)} g</Text>
          </View>
          {data.waterMl ? (
            <View style={styles.statItem}>
              <Text style={styles.statLabel}>Água</Text>
              <Text style={styles.statVal}>{(data.waterMl / 1000).toFixed(1)} L</Text>
            </View>
          ) : null}
        </View>

        {data.notes ? (
          <View style={{ marginBottom: 10 }}>
            <Text style={{ fontSize: 9, color: "#5C6B63" }}>Orientações: {data.notes}</Text>
          </View>
        ) : null}

        {renderMealsSection(data.meals, styles)}

        {shopping.length > 0 ? (
          <View break>
            <Text style={styles.sectionTitle}>Lista de Compras (7 dias)</Text>
            {shopping.map((group) => (
              <View key={group.category}>
                <Text style={styles.shopCat}>{group.category}</Text>
                {group.items.map((item) => (
                  <Text key={item.foodId} style={styles.shopItem}>
                    ☐ {item.name} — {item.displayAmount}
                  </Text>
                ))}
              </View>
            ))}
          </View>
        ) : null}

        {data.recipes && data.recipes.length > 0 ? (
          <View break>
            <Text style={styles.sectionTitle}>Receitas do Plano</Text>
            {data.recipes.map((r, i) => (
              <View key={i} style={styles.mealBox} wrap={false}>
                <Text style={styles.mealName}>
                  {r.title} ({r.prepTimeMin} min)
                </Text>
                <Text style={{ fontSize: 9, marginTop: 4 }}>Ingredientes: {r.ingredients.join(", ")}</Text>
                {r.steps.map((s, si) => (
                  <Text key={si} style={{ fontSize: 9, marginTop: 2 }}>
                    {si + 1}. {s}
                  </Text>
                ))}
              </View>
            ))}
          </View>
        ) : null}

        <Text style={styles.footer} fixed>
          {data.clinicName} · Plano alimentar individualizado
        </Text>
      </Page>
    </Document>
  );

  return Buffer.from(await renderToBuffer(doc));
}

export async function renderConsolidatedMealPlanPdfBuffer(data: PdfConsolidatedMealPlanData): Promise<Buffer> {
  const brand = data.primaryColor || "#3F6B4B";
  const accent = data.accentColor || "#C4785A";
  const styles = createPdfStyles(brand, accent);

  const variantContexts = data.variants.map((v) => {
    const calcMeals = v.meals.map((m) => ({
      name: m.name,
      items: m.items.map((it) => toMealItemCalcInput(it)),
    }));
    const summary = summarizeMealPlan(calcMeals);
    const displayName = getPlanVariantDisplayName(v);
    const weekdayText = formatWeekdaysLabel(v.weekdays);
    return { variant: v, calcMeals, summary, displayName, weekdayText };
  });

  const weightedShopping = buildWeightedShoppingList(
    variantContexts.map((vc) => ({ meals: vc.calcMeals, days: vc.variant.days })),
  );
  const breakdownLabel = formatShoppingBreakdown(
    variantContexts.map((vc) => ({ label: vc.displayName, days: vc.variant.days })),
  );

  const allRecipes: Array<{ variantLabel: string; recipe: PdfMealPlanRecipe }> = [];
  const seenRecipeTitles = new Set<string>();
  for (const vc of variantContexts) {
    for (const r of vc.variant.recipes || []) {
      const key = r.title.trim().toLowerCase();
      if (!seenRecipeTitles.has(key)) {
        seenRecipeTitles.add(key);
        allRecipes.push({ variantLabel: vc.displayName, recipe: r });
      }
    }
  }

  const doc = (
    <Document>
      <Page size="A4" style={styles.page}>
        <View style={styles.header}>
          <Text style={styles.clinic}>{data.clinicName}</Text>
          <Text style={styles.tagline}>{data.tagline}</Text>
          <Text style={styles.title}>Planejamento Alimentar Semanal ({variantContexts.length} variações)</Text>
          {breakdownLabel ? <Text style={styles.variantMeta}>Rotina semanal: {breakdownLabel}</Text> : null}
          <View style={styles.metaRow}>
            <Text>Paciente: {data.patientName}</Text>
            <Text>Emitido em: {data.createdAt.toLocaleDateString("pt-BR")}</Text>
          </View>
        </View>

        <View style={{ marginBottom: 14 }}>
          <Text style={styles.sectionTitle}>Resumo das Variações Ativas</Text>
          <View style={styles.overviewHeader}>
            <Text style={{ width: "30%" }}>Variação</Text>
            <Text style={{ width: "24%" }}>Dias</Text>
            <Text style={{ width: "16%" }}>Energia</Text>
            <Text style={{ width: "20%" }}>P / C / G</Text>
            <Text style={{ width: "10%", textAlign: "right" }}>Água</Text>
          </View>
          {variantContexts.map((vc) => (
            <View key={vc.variant.id} style={styles.overviewRow}>
              <Text style={{ width: "30%", fontWeight: "bold" }}>{vc.displayName}</Text>
              <Text style={{ width: "24%", color: "#5C6B63" }}>
                {vc.weekdayText} ({vc.variant.days}d)
              </Text>
              <Text style={{ width: "16%" }}>{Math.round(vc.summary.total.energyKcal)} kcal</Text>
              <Text style={{ width: "20%", color: "#5C6B63" }}>
                {Math.round(vc.summary.total.proteinG)}g / {Math.round(vc.summary.total.carbsG)}g /{" "}
                {Math.round(vc.summary.total.fatG)}g
              </Text>
              <Text style={{ width: "10%", textAlign: "right" }}>
                {vc.variant.waterMl ? `${(vc.variant.waterMl / 1000).toFixed(1)}L` : "—"}
              </Text>
            </View>
          ))}
        </View>

        {variantContexts.map((vc, idx) => (
          <View key={vc.variant.id} break={idx > 0}>
            <Text style={styles.sectionTitle}>
              {vc.displayName} — {vc.variant.title}
            </Text>
            <Text style={styles.sectionSub}>
              Aplicação: {vc.weekdayText} ({vc.variant.days} dia(s)/semana)
            </Text>

            <View style={styles.summaryBox}>
              <View style={styles.statItem}>
                <Text style={styles.statLabel}>Energia</Text>
                <Text style={styles.statVal}>{Math.round(vc.summary.total.energyKcal)} kcal</Text>
              </View>
              <View style={styles.statItem}>
                <Text style={styles.statLabel}>Proteína</Text>
                <Text style={styles.statVal}>{Math.round(vc.summary.total.proteinG)} g</Text>
              </View>
              <View style={styles.statItem}>
                <Text style={styles.statLabel}>Carboidrato</Text>
                <Text style={styles.statVal}>{Math.round(vc.summary.total.carbsG)} g</Text>
              </View>
              <View style={styles.statItem}>
                <Text style={styles.statLabel}>Gordura</Text>
                <Text style={styles.statVal}>{Math.round(vc.summary.total.fatG)} g</Text>
              </View>
              <View style={styles.statItem}>
                <Text style={styles.statLabel}>Fibras</Text>
                <Text style={styles.statVal}>{Math.round(vc.summary.total.fiberG)} g</Text>
              </View>
              {vc.variant.waterMl ? (
                <View style={styles.statItem}>
                  <Text style={styles.statLabel}>Água</Text>
                  <Text style={styles.statVal}>{(vc.variant.waterMl / 1000).toFixed(1)} L</Text>
                </View>
              ) : null}
            </View>

            {vc.variant.notes ? (
              <View style={{ marginBottom: 10 }}>
                <Text style={{ fontSize: 9, color: "#5C6B63" }}>Orientações: {vc.variant.notes}</Text>
              </View>
            ) : null}

            {renderMealsSection(vc.variant.meals, styles)}
          </View>
        ))}

        {weightedShopping.length > 0 ? (
          <View break>
            <Text style={styles.sectionTitle}>Lista de Compras Consolidada (7 dias)</Text>
            {breakdownLabel ? (
              <Text style={styles.sectionSub}>Cálculo ponderado: {breakdownLabel}</Text>
            ) : null}
            {weightedShopping.map((group) => (
              <View key={group.category}>
                <Text style={styles.shopCat}>{group.category}</Text>
                {group.items.map((item) => (
                  <Text key={item.foodId} style={styles.shopItem}>
                    ☐ {item.name} — {item.displayAmount}
                  </Text>
                ))}
              </View>
            ))}
          </View>
        ) : null}

        {allRecipes.length > 0 ? (
          <View break>
            <Text style={styles.sectionTitle}>Receitas do Planejamento</Text>
            {allRecipes.map(({ variantLabel, recipe }, i) => (
              <View key={i} style={styles.mealBox} wrap={false}>
                <Text style={styles.mealName}>
                  {recipe.title} ({recipe.prepTimeMin} min) · {variantLabel}
                </Text>
                <Text style={{ fontSize: 9, marginTop: 4 }}>Ingredientes: {recipe.ingredients.join(", ")}</Text>
                {recipe.steps.map((s, si) => (
                  <Text key={si} style={{ fontSize: 9, marginTop: 2 }}>
                    {si + 1}. {s}
                  </Text>
                ))}
              </View>
            ))}
          </View>
        ) : null}

        <Text style={styles.footer} fixed>
          {data.clinicName} · Planejamento alimentar consolidado
        </Text>
      </Page>
    </Document>
  );

  return Buffer.from(await renderToBuffer(doc));
}
