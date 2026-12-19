import React from "react";
import { Document, Page, Text, View, StyleSheet, renderToBuffer } from "@react-pdf/renderer";
import { buildShoppingList, summarizeMealPlan } from "@apnutri/nutrition";

export interface PdfMealPlanData {
  clinicName: string;
  tagline: string;
  primaryColor: string;
  accentColor: string;
  patientName: string;
  title: string;
  notes?: string | null;
  createdAt: Date;
  waterMl?: number | null;
  targetKcal?: number | null;
  targetProteinG?: number | null;
  targetCarbsG?: number | null;
  targetFatG?: number | null;
  recipes?: Array<{ title: string; prepTimeMin: number; ingredients: string[]; steps: string[]; tip?: string }>;
  meals: Array<{
    name: string;
    time?: string | null;
    notes?: string | null;
    items: Array<{
      grams: number;
      quantity: number;
      notes?: string | null;
      measure?: { label: string } | null;
      food: {
        id: string;
        name: string;
        category: string;
        energyKcal: number;
        proteinG: number;
        carbsG: number;
        fatG: number;
        fiberG: number;
      };
      substitutions: Array<{
        grams: number;
        quantity: number;
        measure?: { label: string } | null;
        food: { name: string };
      }>;
    }>;
  }>;
}

export async function renderMealPlanPdfBuffer(data: PdfMealPlanData): Promise<Buffer> {
  const brand = data.primaryColor || "#3F6B4B";
  const accent = data.accentColor || "#C4785A";

  const styles = StyleSheet.create({
    page: { padding: 28, fontSize: 10, fontFamily: "Helvetica", color: "#1C2B24" },
    header: { borderBottom: `2 solid ${brand}`, paddingBottom: 10, marginBottom: 14 },
    clinic: { fontSize: 18, fontWeight: "bold", color: brand },
    tagline: { fontSize: 9, color: "#5C6B63", marginTop: 2 },
    title: { fontSize: 14, fontWeight: "bold", marginTop: 10 },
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
    mealBox: { marginBottom: 12, border: "1 solid #E5DFD3", borderRadius: 6, padding: 10 },
    mealHeader: { flexDirection: "row", justifyContent: "space-between", borderBottom: "1 solid #EEE8DC", paddingBottom: 4, marginBottom: 6 },
    mealName: { fontSize: 11, fontWeight: "bold", color: brand },
    mealTime: { fontSize: 9, color: accent, fontWeight: "bold" },
    itemRow: { marginBottom: 5 },
    itemMain: { fontSize: 10 },
    itemSub: { fontSize: 8.5, color: "#5C6B63", marginLeft: 10, marginTop: 2 },
    sectionTitle: { fontSize: 12, fontWeight: "bold", color: brand, marginTop: 12, marginBottom: 6, borderBottom: `1 solid ${brand}`, paddingBottom: 3 },
    shopCat: { fontSize: 9.5, fontWeight: "bold", marginTop: 6, color: accent },
    shopItem: { fontSize: 9, marginLeft: 8, marginTop: 2 },
    footer: { position: "absolute", bottom: 18, left: 28, right: 28, fontSize: 8, color: "#5C6B63", textAlign: "center" },
  });

  const calcMeals = data.meals.map((m) => ({
    name: m.name,
    items: m.items.map((it) => ({ food: it.food, grams: it.grams })),
  }));
  const summary = summarizeMealPlan(calcMeals);
  const shopping = buildShoppingList(calcMeals, 7);

  const doc = (
    <Document>
      <Page size="A4" style={styles.page}>
        <View style={styles.header}>
          <Text style={styles.clinic}>{data.clinicName}</Text>
          <Text style={styles.tagline}>{data.tagline}</Text>
          <Text style={styles.title}>{data.title}</Text>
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

        {data.meals.map((meal, idx) => (
          <View key={idx} style={styles.mealBox} wrap={false}>
            <View style={styles.mealHeader}>
              <Text style={styles.mealName}>{meal.name}</Text>
              {meal.time ? <Text style={styles.mealTime}>{meal.time}</Text> : null}
            </View>
            {meal.items.map((it, iIdx) => {
              const qtyText = it.measure
                ? `${it.quantity} × ${it.measure.label} (${Math.round(it.grams)}g)`
                : `${Math.round(it.grams)}g`;
              return (
                <View key={iIdx} style={styles.itemRow}>
                  <Text style={styles.itemMain}>
                    • {it.food.name} — {qtyText}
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
        ))}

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

        <Text style={styles.footer}>{data.clinicName} · Plano alimentar individualizado</Text>
      </Page>
    </Document>
  );

  return Buffer.from(await renderToBuffer(doc));
}
