import { describe, expect, it } from "vitest";
import { normalizeSearch, parseCsvRows } from "../importers/import-foods";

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
});
