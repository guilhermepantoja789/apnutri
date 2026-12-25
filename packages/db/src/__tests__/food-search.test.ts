import { describe, expect, it } from "vitest";
import { normalizeSearch, parseCsvRows } from "../importers/import-foods";
import { scoreFoodMatchRelevance, tokenizeFoodQuery } from "../food-search";

describe("Food Importer Utilities", () => {
  it("normalizes accents and punctuation for trigram search", () => {
    expect(normalizeSearch("Feijão, carioca, cozido")).toBe("feijao carioca cozido");
    expect(normalizeSearch("Pão, trigo, francês!")).toBe("pao trigo frances");
  });

  it("parses RFC-4180 CSV with quoted commas", () => {
    const csv = 'id,descricao,kcal\n1,"Arroz, integral, cozido",123.5\n2,"Feijão, preto",77.0\n';
    const rows = parseCsvRows(csv);
    expect(rows).toHaveLength(2);
    expect(rows[0].descricao).toBe("Arroz, integral, cozido");
    expect(rows[1].kcal).toBe("77.0");
  });

  it("tokenizes Portuguese food queries stripping stopwords and scores match relevance without false positives (APN-16)", () => {
    expect(tokenizeFoodQuery("Peito de frango grelhado caseiro")).toEqual(["peito", "frango", "grelhado"]);

    // Reordered TACO name should match with high relevance
    const strongScore = scoreFoodMatchRelevance(
      "peito de frango grelhado",
      "Frango, peito, sem pele, grelhado",
    );
    expect(strongScore).toBeGreaterThanOrEqual(0.75);

    // False positive: "bolo de cenoura com cobertura" must NOT strongly match "Cenoura, crua"
    const falsePositiveScore = scoreFoodMatchRelevance(
      "bolo de cenoura com cobertura",
      "Cenoura, crua",
    );
    expect(falsePositiveScore).toBeLessThan(0.55);

    // Alias exact match yields 1.0
    expect(scoreFoodMatchRelevance("frango na airfryer", "Frango, peito, grelhado", ["frango na airfryer"])).toBe(1);
  });
});
