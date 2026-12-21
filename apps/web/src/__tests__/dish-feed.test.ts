import { describe, expect, it } from "vitest";
import {
  adminFeedPostSchema,
  buildDailyRecommendationMenu,
  computeNutritionFromIngredients,
  getCurrentMealSlot,
  getLocalDateKey,
  MEAL_SLOTS,
  type DailyMenuDishCandidate,
} from "../lib/dish-feed";

describe("dish-feed domain helpers (APN-2)", () => {
  describe("getCurrentMealSlot & getLocalDateKey", () => {
    it("maps Sao Paulo wall-clock hours to the right meal slots", () => {
      // UTC-3 (America/Sao_Paulo has no DST since 2019)
      expect(getCurrentMealSlot(new Date("2026-06-15T10:30:00Z"))).toBe("BREAKFAST"); // 07:30 BRT
      expect(getCurrentMealSlot(new Date("2026-06-15T13:15:00Z"))).toBe("MORNING_SNACK"); // 10:15 BRT
      expect(getCurrentMealSlot(new Date("2026-06-15T15:30:00Z"))).toBe("LUNCH"); // 12:30 BRT
      expect(getCurrentMealSlot(new Date("2026-06-15T19:00:00Z"))).toBe("AFTERNOON_SNACK"); // 16:00 BRT
      expect(getCurrentMealSlot(new Date("2026-06-15T22:30:00Z"))).toBe("DINNER"); // 19:30 BRT
      expect(getCurrentMealSlot(new Date("2026-06-16T01:00:00Z"))).toBe("SUPPER"); // 22:00 BRT
    });

    it("formats local YYYY-MM-DD date keys respecting timezone boundary", () => {
      // 01:30 UTC on June 16 is still 22:30 on June 15 in America/Sao_Paulo
      expect(getLocalDateKey(new Date("2026-06-16T01:30:00Z"), "America/Sao_Paulo")).toBe("2026-06-15");
    });
  });

  describe("computeNutritionFromIngredients", () => {
    it("aggregates macros, calories, and optional micronutrients cleanly", () => {
      const result = computeNutritionFromIngredients(
        [
          {
            grams: 150,
            energyKcal: 247.5,
            proteinG: 46.5,
            carbsG: 0,
            fatG: 5.4,
            fiberG: 0,
            sodiumMg: 110,
            saturatedFatG: 1.5,
          },
          {
            grams: 120,
            energyKcal: 148.8,
            proteinG: 3.1,
            carbsG: 31.0,
            fatG: 1.2,
            fiberG: 3.2,
            sodiumMg: 5,
            sugarG: 0.4,
          },
        ],
        1,
      );

      expect(result.totalGrams).toBe(270);
      expect(result.energyKcal).toBe(396);
      expect(result.proteinG).toBe(49.6);
      expect(result.carbsG).toBe(31);
      expect(result.fatG).toBe(6.6);
      expect(result.fiberG).toBe(3.2);
      expect(result.sodiumMg).toBe(115);
      expect(result.sugarG).toBe(0.4);
      expect(result.saturatedFatG).toBe(1.5);
    });

    it("divides totals per serving when servings > 1", () => {
      const result = computeNutritionFromIngredients(
        [
          {
            grams: 400,
            energyKcal: 600,
            proteinG: 40,
            carbsG: 60,
            fatG: 20,
            fiberG: 10,
            sodiumMg: 400,
          },
        ],
        2,
      );

      expect(result.totalGrams).toBe(200);
      expect(result.energyKcal).toBe(300);
      expect(result.proteinG).toBe(20);
      expect(result.carbsG).toBe(30);
      expect(result.fatG).toBe(10);
      expect(result.fiberG).toBe(5);
      expect(result.sodiumMg).toBe(200);
      expect(result.sugarG).toBeNull();
    });
  });

  describe("buildDailyRecommendationMenu", () => {
    const sampleArchive: DailyMenuDishCandidate[] = [
      { id: "lunch-1", kind: "DISH", mealSlot: "LUNCH", pinned: false, published: true, archived: false },
      { id: "lunch-2", kind: "DISH", mealSlot: "LUNCH", pinned: false, published: true, archived: false },
      { id: "lunch-3", kind: "DISH", mealSlot: "LUNCH", pinned: false, published: true, archived: false },
      { id: "lunch-archived", kind: "DISH", mealSlot: "LUNCH", pinned: true, published: true, archived: true },
      { id: "lunch-draft", kind: "DISH", mealSlot: "LUNCH", pinned: true, published: false, archived: false },
      { id: "bf-1", kind: "DISH", mealSlot: "BREAKFAST", pinned: false, published: true, archived: false },
      { id: "bf-pinned", kind: "DISH", mealSlot: "BREAKFAST", pinned: true, published: true, archived: false },
      { id: "tip-1", kind: "TIP", mealSlot: "LUNCH", pinned: true, published: true, archived: false },
    ];

    it("returns all 6 meal slots and excludes archived, draft, and non-DISH posts", () => {
      const menu = buildDailyRecommendationMenu(sampleArchive, "2026-12-20");
      expect(menu).toHaveLength(MEAL_SLOTS.length);

      const lunch = menu.find((m) => m.slot === "LUNCH")!;
      expect(lunch.totalActive).toBe(3);
      expect(lunch.featured).not.toBeNull();
      expect(lunch.alternatives).toHaveLength(2);
      const allLunchIds = [lunch.featured!.id, ...lunch.alternatives.map((a) => a.id)];
      expect(allLunchIds).not.toContain("lunch-archived");
      expect(allLunchIds).not.toContain("lunch-draft");
      expect(allLunchIds).not.toContain("tip-1");
    });

    it("prioritizes pinned dishes for a slot as featured recommendation", () => {
      const menu = buildDailyRecommendationMenu(sampleArchive, "2026-12-20");
      const breakfast = menu.find((m) => m.slot === "BREAKFAST")!;
      expect(breakfast.featured?.id).toBe("bf-pinned");
      expect(breakfast.alternatives.map((a) => a.id)).toEqual(["bf-1"]);
    });

    it("is deterministic for the same date and rotates across different dates", () => {
      const a = buildDailyRecommendationMenu(sampleArchive, "2026-12-20").find((m) => m.slot === "LUNCH")!.featured!.id;
      const b = buildDailyRecommendationMenu(sampleArchive, "2026-12-20").find((m) => m.slot === "LUNCH")!.featured!.id;
      expect(a).toBe(b);

      const picks = new Set<string>();
      for (let day = 1; day <= 15; day += 1) {
        const key = `2026-12-${String(day).padStart(2, "0")}`;
        picks.add(buildDailyRecommendationMenu(sampleArchive, key).find((m) => m.slot === "LUNCH")!.featured!.id);
      }
      expect(picks.size).toBeGreaterThan(1);
    });
  });

  describe("adminFeedPostSchema validation", () => {
    it("accepts a valid dish post with coverPath, nutrition, and ingredients", () => {
      const parsed = adminFeedPostSchema.safeParse({
        kind: "DISH",
        mealSlot: "LUNCH",
        title: "Bowl de frango grelhado com quinoa",
        bodyMd: "Tempere o frango com limão e ervas, grelhe e sirva com quinoa.",
        coverPath: "/api/files/feed/0123456789abcdef01234567.webp",
        energyKcal: 430,
        proteinG: 38.5,
        carbsG: 40,
        fatG: 12,
        fiberG: 7.5,
        sodiumMg: 290,
        tags: ["Rico em proteína", "Rápido"],
        ingredients: [
          {
            label: "Peito de frango grelhado",
            grams: 140,
            quantity: 1,
            energyKcal: 230,
            proteinG: 35,
            carbsG: 0,
            fatG: 4,
            fiberG: 0,
          },
        ],
      });
      expect(parsed.success).toBe(true);
    });

    it("rejects a DISH without mealSlot, non-HTTPS videoUrl, or invalid coverPath", () => {
      expect(
        adminFeedPostSchema.safeParse({
          kind: "DISH",
          title: "Prato sem turno",
          bodyMd: "Descrição válida",
        }).success,
      ).toBe(false);

      expect(
        adminFeedPostSchema.safeParse({
          kind: "TIP",
          title: "Dica com link http",
          bodyMd: "Descrição válida",
          videoUrl: "http://insecure.example.com/v",
        }).success,
      ).toBe(false);

      expect(
        adminFeedPostSchema.safeParse({
          kind: "DISH",
          mealSlot: "DINNER",
          title: "Path traversal attempt",
          bodyMd: "Descrição válida",
          coverPath: "/api/files/plans/0123456789abcdef01234567.webp",
        }).success,
      ).toBe(false);
    });
  });
});
