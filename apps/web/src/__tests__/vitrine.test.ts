import { afterEach, describe, expect, it } from "vitest";
import fs, { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import sharp from "sharp";
import {
  adminRecommendationSchema,
  filterVitrineItems,
  getEffectiveCautionNote,
  isSafeHttpsUrl,
  quickPatchRecommendationSchema,
  sortVitrineItems,
  type VitrineFilterableItem,
} from "../lib/vitrine";
import {
  buildOptimizedImageUrl,
  getCacheControlForFolder,
  isOptimizableImagePath,
} from "../lib/image-delivery";
import { saveUpload } from "../lib/uploads";

const REPO_ROOT = path.resolve(__dirname, "../../../..");

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(REPO_ROOT, relPath), "utf8");
}

describe("Vitrine de Suplementos & Indicações — Domain & Validation (APN-11)", () => {
  it("validates, trims, uppercases coupon codes, and deduplicates tags on valid input", () => {
    const parsed = adminRecommendationSchema.safeParse({
      title: "  Creatina Monohidratada Creapure  ",
      brand: "  Essential Nutrition  ",
      category: "SUPPLEMENT",
      subtitle: "  Força e recuperação diária  ",
      description: "Suplemento com selo Creapure de alta pureza para desempenho e saúde muscular.",
      dosageNote: "3g ao dia diluídos em água",
      timingLabel: "Pós-treino",
      cautionNote: "   ",
      coverPath: "/api/files/vitrine/0123456789abcdef01234567.webp",
      externalUrl: "https://loja.exemplo.com.br/creatina",
      externalLabel: "Ver na loja parceira",
      couponCode: " apnutri10 ",
      priceHint: "R$ 99 – R$ 129",
      tags: ["Hipertrofia", "Hipertrofia", "Vegano"],
      featured: true,
      published: true,
      archived: false,
      sortOrder: "2",
    });

    expect(parsed.success).toBe(true);
    if (!parsed.success) return;

    expect(parsed.data.title).toBe("Creatina Monohidratada Creapure");
    expect(parsed.data.brand).toBe("Essential Nutrition");
    expect(parsed.data.cautionNote).toBeNull();
    expect(parsed.data.couponCode).toBe("APNUTRI10");
    expect(parsed.data.tags).toEqual(["Hipertrofia", "Vegano"]);
    expect(parsed.data.sortOrder).toBe(2);
  });

  it("rejects non-HTTPS URLs and invalid cover paths outside /api/files/vitrine", () => {
    expect(isSafeHttpsUrl("https://farmacia.com.br/produto")).toBe(true);
    expect(isSafeHttpsUrl("http://insecure.example.com")).toBe(false);
    expect(isSafeHttpsUrl("javascript:alert(1)")).toBe(false);
    expect(isSafeHttpsUrl("data:text/html,<h1>x</h1>")).toBe(false);

    const badUrl = adminRecommendationSchema.safeParse({
      title: "Ômega 3",
      category: "SUPPLEMENT",
      description: "Ômega 3 concentrado EPA e DHA.",
      externalUrl: "javascript:alert(1)",
    });
    expect(badUrl.success).toBe(false);

    const wrongFolder = adminRecommendationSchema.safeParse({
      title: "Ômega 3",
      category: "SUPPLEMENT",
      description: "Ômega 3 concentrado EPA e DHA.",
      coverPath: "/api/files/plans/0123456789abcdef01234567.webp",
    });
    expect(wrongFolder.success).toBe(false);

    const pathTraversal = adminRecommendationSchema.safeParse({
      title: "Ômega 3",
      category: "SUPPLEMENT",
      description: "Ômega 3 concentrado EPA e DHA.",
      coverPath: "/api/files/vitrine/../../etc/passwd.webp",
    });
    expect(pathTraversal.success).toBe(false);

    const quick = quickPatchRecommendationSchema.safeParse({
      featured: true,
      archived: false,
      sortOrder: 5,
    });
    expect(quick.success).toBe(true);
  });

  it("sorts featured items first, then sortOrder ascending, then newest createdAt", () => {
    const items: VitrineFilterableItem[] = [
      {
        id: "c",
        title: "Regular recente",
        category: "SUPPLEMENT",
        description: "desc",
        tags: [],
        featured: false,
        sortOrder: 0,
        createdAt: "2026-12-25T10:00:00.000Z",
      },
      {
        id: "a",
        title: "Destaque ordem 2",
        category: "SUPPLEMENT",
        description: "desc",
        tags: [],
        featured: true,
        sortOrder: 2,
        createdAt: "2026-12-25T11:00:00.000Z",
      },
      {
        id: "b",
        title: "Destaque ordem 1",
        category: "MEDICATION",
        description: "desc",
        tags: [],
        featured: true,
        sortOrder: 1,
        createdAt: "2026-12-20T09:00:00.000Z",
      },
      {
        id: "d",
        title: "Regular antigo",
        category: "ACCESSORY",
        description: "desc",
        tags: [],
        featured: false,
        sortOrder: 0,
        createdAt: "2026-12-18T09:00:00.000Z",
      },
    ];

    const sorted = sortVitrineItems(items);
    expect(sorted.map((i) => i.id)).toEqual(["b", "a", "c", "d"]);
  });

  it("filters by category, saved status, and accent-insensitive search query", () => {
    const items: VitrineFilterableItem[] = [
      {
        id: "1",
        title: "Ômega 3 Ultra EPA/DHA",
        brand: "Vitafor",
        category: "SUPPLEMENT",
        subtitle: "Saúde cardiovascular",
        description: "Óleo de peixe purificado",
        couponCode: "NUTRI15",
        tags: ["Imunidade", "Coração"],
        featured: true,
        sortOrder: 0,
        saved: true,
      },
      {
        id: "2",
        title: "Vitamina D3 2000 UI",
        brand: "Addera",
        category: "MEDICATION",
        subtitle: "Manutenção sérica",
        description: "Uso conforme prescrição",
        tags: ["Imunidade"],
        featured: false,
        sortOrder: 0,
        saved: false,
      },
      {
        id: "3",
        title: "Balança Digital de Precisão",
        brand: "Tramontina",
        category: "ACCESSORY",
        subtitle: "Pesagem de porções",
        description: "Ajuda na precisão do plano",
        tags: ["Cozinha"],
        featured: false,
        sortOrder: 0,
        saved: true,
      },
    ];

    expect(filterVitrineItems(items, { category: "MEDICATION" }).map((i) => i.id)).toEqual(["2"]);
    expect(filterVitrineItems(items, { category: "SAVED" }).map((i) => i.id)).toEqual(["1", "3"]);
    expect(filterVitrineItems(items, { query: "omega" }).map((i) => i.id)).toEqual(["1"]);
    expect(filterVitrineItems(items, { query: "nutri15" }).map((i) => i.id)).toEqual(["1"]);
    expect(filterVitrineItems(items, { query: "balanca" }).map((i) => i.id)).toEqual(["3"]);
    expect(filterVitrineItems(items, { category: "SAVED", query: "imunidade" }).map((i) => i.id)).toEqual(["1"]);
  });

  it("provides automatic clinical caution disclaimers for medications and phytotherapics", () => {
    expect(getEffectiveCautionNote({ category: "MEDICATION", cautionNote: null })).toContain(
      "prescrição profissional",
    );
    expect(getEffectiveCautionNote({ category: "PHYTOTHERAPIC", cautionNote: "" })).toContain(
      "Fitoterápicos e manipulados",
    );
    expect(getEffectiveCautionNote({ category: "SUPPLEMENT", cautionNote: null })).toBeNull();
    expect(
      getEffectiveCautionNote({
        category: "MEDICATION",
        cautionNote: "Tomar somente após exame de sangue.",
      }),
    ).toBe("Tomar somente após exame de sangue.");
  });
});

describe("Vitrine Image Pipeline, Security & Mobile PWA Contracts (APN-11)", () => {
  const prevUploadDir = process.env.UPLOAD_DIR;
  let tempDir: string | null = null;

  afterEach(() => {
    process.env.UPLOAD_DIR = prevUploadDir;
    if (tempDir) {
      rmSync(tempDir, { recursive: true, force: true });
      tempDir = null;
    }
  });

  it("optimizes vitrine uploads to WebP with pre-generated variants and immutable private caching", async () => {
    const samplePath = "/api/files/vitrine/0123456789abcdef01234567.webp";
    expect(isOptimizableImagePath(samplePath)).toBe(true);
    expect(buildOptimizedImageUrl(samplePath, { width: 400, fit: "cover" })).toBe(
      `${samplePath}?w=400&fit=cover`,
    );
    expect(getCacheControlForFolder("vitrine")).toBe("private, max-age=604800, immutable");

    tempDir = mkdtempSync(path.join(tmpdir(), "apnutri-vitrine-upload-"));
    process.env.UPLOAD_DIR = tempDir;

    const rawJpg = await sharp({
      create: { width: 1400, height: 1050, channels: 3, background: { r: 63, g: 107, b: 75 } },
    })
      .jpeg({ quality: 90 })
      .toBuffer();

    const file = new File([new Uint8Array(rawJpg)], "creatina.jpg", { type: "image/jpeg" });
    const uploadedPath = await saveUpload(file, "vitrine");
    expect(uploadedPath).toMatch(/^\/api\/files\/vitrine\/[a-f0-9]{24}\.webp$/);

    const filename = path.basename(uploadedPath);
    expect(existsSync(path.join(tempDir, "vitrine", filename))).toBe(true);
    expect(existsSync(path.join(tempDir, ".cache", "vitrine", `${filename}.w400-inside-webp.webp`))).toBe(
      true,
    );
    expect(existsSync(path.join(tempDir, ".cache", "vitrine", `${filename}.w800-inside-webp.webp`))).toBe(
      true,
    );
  });

  it("enforces file authorization, PWA caching, idempotent migration, and mobile overflow safeguards", () => {
    const filesRoute = readRepoFile("apps/web/src/app/api/files/[folder]/[filename]/route.ts");
    expect(filesRoute).toContain('"vitrine"');
    expect(filesRoute).toContain("prisma.recommendationItem.findFirst");
    expect(filesRoute).toContain("published: true, archived: false");

    const sw = readRepoFile("apps/web/src/app/sw.ts");
    expect(sw).toContain("/api/files/vitrine/");
    expect(sw).toContain("/conta/vitrine");

    const migration = readRepoFile(
      "packages/db/prisma/migrations/20261225120000_vitrine_recommendations/migration.sql",
    );
    expect(migration).toContain("RecommendationCategory");
    expect(migration).toContain('CREATE TABLE IF NOT EXISTS "RecommendationItem"');
    expect(migration).toContain('CREATE TABLE IF NOT EXISTS "RecommendationBookmark"');

    const patientUi = readRepoFile("apps/web/src/app/conta/vitrine/ui.tsx");
    expect(patientUi).toContain("whitespace-pre-wrap break-words [overflow-wrap:anywhere]");
    expect(patientUi).toContain('rel="noopener noreferrer"');
    expect(patientUi).toContain("zoomable");

    const adminUi = readRepoFile("apps/web/src/app/admin/vitrine/ui.tsx");
    expect(adminUi).toContain("whitespace-pre-wrap break-words [overflow-wrap:anywhere]");
    expect(adminUi).toContain("/api/admin/vitrine/upload");
  });
});
