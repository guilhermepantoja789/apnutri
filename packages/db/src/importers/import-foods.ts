import { readFileSync, existsSync } from "fs";
import path from "path";
import { FoodSource, PrismaClient } from "@prisma/client";

export function normalizeSearch(value: string): string {
  return value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function parseCsvRows(content: string): Record<string, string>[] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;

  for (let i = 0; i < content.length; i++) {
    const ch = content[i];
    if (ch === '"') {
      if (inQuotes && content[i + 1] === '"') {
        cell += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      row.push(cell);
      cell = "";
    } else if ((ch === "\n" || ch === "\r") && !inQuotes) {
      if (ch === "\r" && content[i + 1] === "\n") i++;
      row.push(cell);
      cell = "";
      if (row.some((c) => c.trim().length > 0)) rows.push(row);
      row = [];
    } else {
      cell += ch;
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    if (row.some((c) => c.trim().length > 0)) rows.push(row);
  }

  if (rows.length < 2) return [];
  const headers = rows[0].map((h) => h.trim());
  return rows.slice(1).map((cols) => {
    const obj: Record<string, string> = {};
    for (let i = 0; i < headers.length; i++) {
      obj[headers[i]] = (cols[i] ?? "").trim();
    }
    return obj;
  });
}

function num(val: string | undefined): number {
  if (!val) return 0;
  const n = Number(val.replace(",", "."));
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : 0;
}

function optNum(val: string | undefined): number | undefined {
  if (!val) return undefined;
  const n = Number(val.replace(",", "."));
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : undefined;
}

const SUBSTITUTION_GROUPS = [
  { slug: "cereais-tuberculos", name: "Cereais, pães e tubérculos", primaryMacro: "carbs", sortOrder: 1 },
  { slug: "leguminosas", name: "Feijões e leguminosas", primaryMacro: "carbs", sortOrder: 2 },
  { slug: "proteinas-magras", name: "Carnes, aves e peixes", primaryMacro: "protein", sortOrder: 3 },
  { slug: "ovos-laticinios", name: "Ovos, leites e queijos", primaryMacro: "protein", sortOrder: 4 },
  { slug: "frutas", name: "Frutas", primaryMacro: "carbs", sortOrder: 5 },
  { slug: "hortalicas", name: "Verduras e legumes", primaryMacro: "kcal", sortOrder: 6 },
  { slug: "gorduras-oleaginosas", name: "Azeites, gorduras e oleaginosas", primaryMacro: "fat", sortOrder: 7 },
  { slug: "outros", name: "Outros e preparações", primaryMacro: "kcal", sortOrder: 8 },
] as const;

function classifySubstitutionGroup(category: string, name: string): string {
  const c = normalizeSearch(category);
  const n = normalizeSearch(name);

  if (c.includes("leguminosa") || n.startsWith("feijao") || n.startsWith("lentilha") || n.startsWith("grao de bico") || n.startsWith("ervilha")) {
    return "leguminosas";
  }
  if (
    c.includes("cereal") ||
    c.includes("cereais") ||
    n.includes("batata") ||
    n.includes("mandioca") ||
    n.includes("inhame") ||
    /\bcara\b/.test(n) ||
    n.includes("aveia") ||
    n.includes("pao") ||
    n.includes("macarrao") ||
    n.includes("tapioca") ||
    n.includes("cuscuz")
  ) {
    return "cereais-tuberculos";
  }
  if (c.includes("carne") || c.includes("pescado") || c.includes("fruto do mar")) {
    return "proteinas-magras";
  }
  if (c.includes("ovo") || c.includes("leite") || n.includes("whey") || n.includes("iogurte") || n.includes("queijo")) {
    return "ovos-laticinios";
  }
  if (c.includes("fruta")) {
    return "frutas";
  }
  if (c.includes("verdura") || c.includes("hortalica")) {
    return "hortalicas";
  }
  if (c.includes("gordura") || c.includes("oleo") || c.includes("noz") || c.includes("semente") || n.includes("azeite") || n.includes("castanha") || n.includes("amendoim")) {
    return "gorduras-oleaginosas";
  }
  return "outros";
}

const PREFERRED_MEASURE_KEYWORDS = [
  "COLHER DE SOPA",
  "COLHER DE ARROZ",
  "COLHER DE CHA",
  "COLHER DE SOBREMESA",
  "XICARA",
  "COPO",
  "UNIDADE",
  "FATIA",
  "CONCHA",
  "ESCUMADEIRA",
  "FILE",
  "PEDACO",
  "POSTA",
  "RAMO",
  "FOLHA",
  "POTE",
  "PRATO",
];

function formatMeasureLabel(raw: string): string {
  const lower = raw.toLowerCase().trim();
  if (!lower) return "Porção";
  return lower.charAt(0).toUpperCase() + lower.slice(1);
}

function buildPofMeasureIndex(pofPath: string): Map<string, Array<{ label: string; grams: number; priority: number }>> {
  const index = new Map<string, Array<{ label: string; grams: number; priority: number }>>();
  if (!existsSync(pofPath)) return index;

  const rows = parseCsvRows(readFileSync(pofPath, "utf8"));
  for (const r of rows) {
    const desc = normalizeSearch(r.descricao_alimento || "");
    const measureRaw = (r.descricao_medida || "").trim();
    const grams = num(r.quantidade_g);
    if (!desc || !measureRaw || grams <= 0 || grams > 1000) continue;

    const measureUpper = measureRaw.toUpperCase();
    const prioIdx = PREFERRED_MEASURE_KEYWORDS.findIndex((k) => measureUpper.includes(k));
    if (prioIdx === -1) continue;

    const label = formatMeasureLabel(measureRaw);
    const keys = new Set<string>([desc]);
    const firstWord = desc.split(" ")[0];
    const firstTwo = desc.split(" ").slice(0, 2).join(" ");
    if (firstWord && firstWord.length >= 4) keys.add(firstWord);
    if (firstTwo && firstTwo.length >= 6) keys.add(firstTwo);

    for (const key of keys) {
      const list = index.get(key) || [];
      if (!list.some((m) => m.label === label)) {
        list.push({ label, grams: Math.round(grams * 10) / 10, priority: prioIdx });
        index.set(key, list);
      }
    }
  }

  for (const [k, list] of index.entries()) {
    list.sort((a, b) => a.priority - b.priority || a.grams - b.grams);
    index.set(k, list.slice(0, 8));
  }
  return index;
}

function fallbackMeasuresForCategory(groupSlug: string): Array<{ label: string; grams: number }> {
  switch (groupSlug) {
    case "cereais-tuberculos":
      return [
        { label: "Colher de sopa cheia", grams: 25 },
        { label: "Escumadeira rasa", grams: 80 },
        { label: "Porção média", grams: 100 },
      ];
    case "leguminosas":
      return [
        { label: "Concha média", grams: 86 },
        { label: "Colher de sopa cheia", grams: 20 },
      ];
    case "proteinas-magras":
      return [
        { label: "Filé pequeno", grams: 100 },
        { label: "Filé médio", grams: 120 },
        { label: "Colher de sopa (desfiado/picado)", grams: 25 },
      ];
    case "ovos-laticinios":
      return [
        { label: "Unidade / Fatia média", grams: 50 },
        { label: "Copo americano", grams: 200 },
        { label: "Colher de sopa", grams: 20 },
      ];
    case "frutas":
      return [
        { label: "Unidade média", grams: 100 },
        { label: "Fatia média", grams: 80 },
        { label: "Xícara de chá picada", grams: 130 },
      ];
    case "hortalicas":
      return [
        { label: "Colher de sopa cheia", grams: 25 },
        { label: "Prato de sobremesa", grams: 80 },
      ];
    case "gorduras-oleaginosas":
      return [
        { label: "Colher de sopa", grams: 12 },
        { label: "Colher de chá", grams: 4 },
        { label: "Punhado pequeno", grams: 20 },
      ];
    default:
      return [
        { label: "Porção padrão", grams: 100 },
        { label: "Colher de sopa", grams: 20 },
      ];
  }
}

const MODERN_CLINICAL_STAPLES = [
  {
    externalId: "ibge-staple-tapioca",
    name: "Tapioca, goma hidratada, pronta para frigideira",
    category: "Cereais e derivados",
    group: "cereais-tuberculos",
    energyKcal: 240,
    proteinG: 0,
    carbsG: 60,
    fatG: 0,
    fiberG: 0.4,
    sodiumMg: 5,
    measures: [
      { label: "Colher de sopa cheia", grams: 20, isDefault: true },
      { label: "Unidade média (3 colheres)", grams: 60, isDefault: false },
    ],
    aliases: ["goma de tapioca", "beiju"],
  },
  {
    externalId: "ibge-staple-cuscuz",
    name: "Cuscuz de milho, cozido com sal",
    category: "Cereais e derivados",
    group: "cereais-tuberculos",
    energyKcal: 113,
    proteinG: 2.2,
    carbsG: 25.3,
    fatG: 0.7,
    fiberG: 2.1,
    sodiumMg: 215,
    measures: [
      { label: "Fatia média", grams: 100, isDefault: true },
      { label: "Colher de sopa cheia", grams: 25, isDefault: false },
    ],
    aliases: ["flocao de milho cozido", "cuscuz nordestino"],
  },
  {
    externalId: "ibge-staple-whey",
    name: "Whey protein concentrado (pó)",
    category: "Leite e derivados",
    group: "ovos-laticinios",
    energyKcal: 400,
    proteinG: 80,
    carbsG: 10,
    fatG: 5,
    fiberG: 0,
    sodiumMg: 220,
    measures: [
      { label: "Scoop / Dosador padrão", grams: 30, isDefault: true },
      { label: "Colher de sopa cheia", grams: 15, isDefault: false },
    ],
    aliases: ["proteina do soro do leite", "whey"],
  },
  {
    externalId: "ibge-staple-iogurte-natural",
    name: "Iogurte natural integral (2 ingredientes)",
    category: "Leite e derivados",
    group: "ovos-laticinios",
    energyKcal: 61,
    proteinG: 3.5,
    carbsG: 4.7,
    fatG: 3.2,
    fiberG: 0,
    sodiumMg: 46,
    measures: [
      { label: "Pote individual", grams: 170, isDefault: true },
      { label: "Colher de sopa", grams: 25, isDefault: false },
    ],
    aliases: ["iogurte natural"],
  },
  {
    externalId: "ibge-staple-pasta-amendoim",
    name: "Pasta de amendoim integral sem açúcar",
    category: "Nozes e sementes",
    group: "gorduras-oleaginosas",
    energyKcal: 588,
    proteinG: 25,
    carbsG: 20,
    fatG: 50,
    fiberG: 6,
    sodiumMg: 15,
    measures: [
      { label: "Colher de sopa rasa", grams: 15, isDefault: true },
      { label: "Colher de chá cheia", grams: 7, isDefault: false },
    ],
    aliases: ["manteiga de amendoim"],
  },
  {
    externalId: "ibge-staple-chia",
    name: "Chia, semente",
    category: "Nozes e sementes",
    group: "gorduras-oleaginosas",
    energyKcal: 486,
    proteinG: 16.5,
    carbsG: 42.1,
    fatG: 30.7,
    fiberG: 34.4,
    sodiumMg: 16,
    measures: [
      { label: "Colher de sopa", grams: 15, isDefault: true },
      { label: "Colher de chá", grams: 5, isDefault: false },
    ],
    aliases: ["semente de chia"],
  },
  {
    externalId: "ibge-staple-tilapia",
    name: "Tilápia, filé, grelhado",
    category: "Pescados e frutos do mar",
    group: "proteinas-magras",
    energyKcal: 128,
    proteinG: 26.2,
    carbsG: 0,
    fatG: 2.7,
    fiberG: 0,
    sodiumMg: 56,
    measures: [
      { label: "Filé médio", grams: 120, isDefault: true },
      { label: "Filé pequeno", grams: 90, isDefault: false },
    ],
    aliases: ["peixe tilapia", "file de tilapia"],
  },
  {
    externalId: "ibge-staple-cottage",
    name: "Queijo cottage",
    category: "Leite e derivados",
    group: "ovos-laticinios",
    energyKcal: 98,
    proteinG: 11.1,
    carbsG: 3.4,
    fatG: 4.3,
    fiberG: 0,
    sodiumMg: 364,
    measures: [
      { label: "Colher de sopa cheia", grams: 30, isDefault: true },
    ],
    aliases: ["cottage"],
  },
  {
    externalId: "ibge-staple-pao-integral",
    name: "Pão de forma integral 100%",
    category: "Cereais e derivados",
    group: "cereais-tuberculos",
    energyKcal: 253,
    proteinG: 9.4,
    carbsG: 45.2,
    fatG: 3.7,
    fiberG: 6.9,
    sodiumMg: 420,
    measures: [
      { label: "Fatia padrão", grams: 25, isDefault: true },
      { label: "2 fatias (porção)", grams: 50, isDefault: false },
    ],
    aliases: ["pao integral"],
  },
  {
    externalId: "ibge-staple-crepioca",
    name: "Crepioca simples (1 ovo + 2 col. sopa goma de tapioca)",
    category: "Alimentos preparados",
    group: "cereais-tuberculos",
    energyKcal: 190,
    proteinG: 7.4,
    carbsG: 27,
    fatG: 5.5,
    fiberG: 0.2,
    sodiumMg: 85,
    measures: [{ label: "Unidade média", grams: 90, isDefault: true }],
    aliases: ["crepioca"],
  },
  {
    externalId: "ibge-staple-acai-puro",
    name: "Açaí, polpa pura congelada (sem açúcar)",
    category: "Frutas e derivados",
    group: "frutas",
    energyKcal: 58,
    proteinG: 0.8,
    carbsG: 6.2,
    fatG: 3.9,
    fiberG: 2.6,
    sodiumMg: 6,
    measures: [
      { label: "Polpa (1 sachê)", grams: 100, isDefault: true },
      { label: "Tigela pequena", grams: 200, isDefault: false },
    ],
    aliases: ["polpa de acai", "acai zero"],
  },
];

const REGIONAL_SYNONYMS: Array<{ match: string; aliases: string[] }> = [
  { match: "mandioca", aliases: ["aipim", "macaxeira"] },
  { match: "abobora", aliases: ["jerimum"] },
  { match: "tangerina", aliases: ["mexerica", "bergamota", "ponkan"] },
  { match: "pao frances", aliases: ["pao de sal", "cacetinho", "paozinho", "pao careca", "pao massa grossa"] },
  { match: "frango peito", aliases: ["peito de frango", "frango desfiado", "file de frango"] },
  { match: "ovo de galinha", aliases: ["ovo", "ovo cozido", "ovo mexido"] },
  { match: "batata doce", aliases: ["batata-doce"] },
  { match: "aveia flocos", aliases: ["aveia em flocos", "mingau de aveia"] },
  { match: "azeite de oliva", aliases: ["azeite", "azeite extra virgem"] },
  { match: "feijao carioca", aliases: ["feijao", "feijao de caldo"] },
  { match: "feijao fradinho", aliases: ["feijao de corda", "feijao macassar"] },
  { match: "arroz tipo 1 cozido", aliases: ["arroz branco", "arroz cozido"] },
  { match: "banana prata", aliases: ["banana"] },
  { match: "castanha do brasil", aliases: ["castanha do para"] },
  { match: "caja", aliases: ["tapereba"] },
  { match: "pinha", aliases: ["ata", "fruta do conde"] },
];

export async function importFoodsDatabase(prisma: PrismaClient, dataDir?: string) {
  const dir = dataDir || path.resolve(__dirname, "../../data");
  const tacoPath = path.join(dir, "taco_composicao.csv");
  const fatPath = path.join(dir, "taco_acidos_graxos.csv");
  const pofPath = path.join(dir, "pof_medidas_caseiras.csv");

  // 1. Upsert substitution groups
  const groupMap = new Map<string, string>();
  for (const g of SUBSTITUTION_GROUPS) {
    const rec = await prisma.substitutionGroup.upsert({
      where: { slug: g.slug },
      update: { name: g.name, primaryMacro: g.primaryMacro, sortOrder: g.sortOrder },
      create: g,
    });
    groupMap.set(g.slug, rec.id);
  }

  // 2. Load fatty acids lookup
  const satFatMap = new Map<string, number>();
  if (existsSync(fatPath)) {
    for (const r of parseCsvRows(readFileSync(fatPath, "utf8"))) {
      const id = r.numero_alimento;
      const sat = optNum(r.saturados_g);
      if (id && sat !== undefined) satFatMap.set(id, sat);
    }
  }

  // 3. Build IBGE POF household measures index
  const pofIndex = buildPofMeasureIndex(pofPath);

  // 4. Import TACO 4th ed.
  let tacoCount = 0;
  let measuresCount = 0;
  if (existsSync(tacoPath)) {
    const rows = parseCsvRows(readFileSync(tacoPath, "utf8"));
    for (const r of rows) {
      const extId = r.numero_alimento;
      const name = r.descricao;
      if (!extId || !name) continue;
      const category = r.categoria || "Outros";
      const searchName = normalizeSearch(name);
      const groupSlug = classifySubstitutionGroup(category, name);
      const substitutionGroupId = groupMap.get(groupSlug) || null;
      const micronutrients: Record<string, number> = {};
      const microPairs: Array<[string, string]> = [
        ["calciumMg", "calcio_mg"],
        ["magnesiumMg", "magnesio_mg"],
        ["ironMg", "ferro_mg"],
        ["potassiumMg", "potassio_mg"],
        ["zincMg", "zinco_mg"],
        ["vitaminCMg", "vitamina_c_mg"],
        ["vitaminAUg", "RAE_mcg"],
        ["thiamineMg", "tiamina_mg"],
        ["riboflavinMg", "riboflavina_mg"],
        ["niacinMg", "niacina_mg"],
        ["vitaminB6Mg", "piridoxina_mg"],
        ["cholesterolMg", "colesterol_mg"],
      ];
      for (const [k, col] of microPairs) {
        const v = optNum(r[col]);
        if (v !== undefined) micronutrients[k] = v;
      }

      const food = await prisma.food.upsert({
        where: { source_externalId: { source: FoodSource.TACO, externalId: extId } },
        update: {
          name,
          searchName,
          category,
          substitutionGroupId,
          priority: 100,
          energyKcal: num(r.energia_kcal),
          proteinG: num(r.proteina_g),
          carbsG: num(r.carboidrato_g),
          fatG: num(r.lipideos_g),
          fiberG: num(r.fibra_g),
          sodiumMg: optNum(r.sodio_mg) ?? null,
          saturatedFatG: satFatMap.get(extId) ?? null,
          micronutrients: Object.keys(micronutrients).length ? micronutrients : undefined,
        },
        create: {
          source: FoodSource.TACO,
          externalId: extId,
          name,
          searchName,
          category,
          substitutionGroupId,
          priority: 100,
          energyKcal: num(r.energia_kcal),
          proteinG: num(r.proteina_g),
          carbsG: num(r.carboidrato_g),
          fatG: num(r.lipideos_g),
          fiberG: num(r.fibra_g),
          sodiumMg: optNum(r.sodio_mg) ?? null,
          saturatedFatG: satFatMap.get(extId) ?? null,
          micronutrients: Object.keys(micronutrients).length ? micronutrients : undefined,
          verified: true,
        },
      });
      tacoCount++;

      // Attach IBGE POF measures if food doesn't have measures yet
      const existingMeasures = await prisma.householdMeasure.count({ where: { foodId: food.id } });
      if (existingMeasures === 0) {
        const baseNorm = normalizeSearch(r.base || "");
        const firstTwo = searchName.split(" ").slice(0, 2).join(" ");
        const firstOne = searchName.split(" ")[0];
        const matched =
          pofIndex.get(searchName) ||
          pofIndex.get(firstTwo) ||
          (baseNorm ? pofIndex.get(baseNorm) : undefined) ||
          (firstOne ? pofIndex.get(firstOne) : undefined);

        const toCreate =
          matched && matched.length > 0
            ? matched.slice(0, 5).map((m, idx) => ({
                foodId: food.id,
                label: m.label,
                grams: m.grams,
                isDefault: idx === 0,
                source: "IBGE",
              }))
            : fallbackMeasuresForCategory(groupSlug).map((m, idx) => ({
                foodId: food.id,
                label: m.label,
                grams: m.grams,
                isDefault: idx === 0,
                source: "CURATED",
              }));

        await prisma.householdMeasure.createMany({ data: toCreate });
        measuresCount += toCreate.length;
      }

      // Attach regional synonyms
      const existingAliases = await prisma.foodAlias.count({ where: { foodId: food.id } });
      if (existingAliases === 0) {
        const aliasTerms: string[] = [];
        for (const syn of REGIONAL_SYNONYMS) {
          if (searchName.includes(syn.match)) {
            aliasTerms.push(...syn.aliases);
          }
        }
        if (aliasTerms.length > 0) {
          await prisma.foodAlias.createMany({
            data: [...new Set(aliasTerms)].map((term) => ({ foodId: food.id, term: normalizeSearch(term) })),
          });
        }
      }
    }
  }

  // 5. Import modern Brazilian clinical staples (IBGE/curated)
  let staplesCount = 0;
  for (const s of MODERN_CLINICAL_STAPLES) {
    const searchName = normalizeSearch(s.name);
    const food = await prisma.food.upsert({
      where: { source_externalId: { source: FoodSource.IBGE, externalId: s.externalId } },
      update: {
        name: s.name,
        searchName,
        category: s.category,
        substitutionGroupId: groupMap.get(s.group) || null,
        priority: 105,
        energyKcal: s.energyKcal,
        proteinG: s.proteinG,
        carbsG: s.carbsG,
        fatG: s.fatG,
        fiberG: s.fiberG,
        sodiumMg: s.sodiumMg,
      },
      create: {
        source: FoodSource.IBGE,
        externalId: s.externalId,
        name: s.name,
        searchName,
        category: s.category,
        substitutionGroupId: groupMap.get(s.group) || null,
        priority: 105,
        energyKcal: s.energyKcal,
        proteinG: s.proteinG,
        carbsG: s.carbsG,
        fatG: s.fatG,
        fiberG: s.fiberG,
        sodiumMg: s.sodiumMg,
        verified: true,
      },
    });
    staplesCount++;

    const existingMeasures = await prisma.householdMeasure.count({ where: { foodId: food.id } });
    if (existingMeasures === 0 && s.measures.length > 0) {
      await prisma.householdMeasure.createMany({
        data: s.measures.map((m) => ({ foodId: food.id, label: m.label, grams: m.grams, isDefault: m.isDefault, source: "IBGE" })),
      });
      measuresCount += s.measures.length;
    }

    const existingAliases = await prisma.foodAlias.count({ where: { foodId: food.id } });
    if (existingAliases === 0 && s.aliases.length > 0) {
      await prisma.foodAlias.createMany({
        data: s.aliases.map((term) => ({ foodId: food.id, term: normalizeSearch(term) })),
      });
    }
  }

  return { tacoCount, staplesCount, measuresCount };
}

if (require.main === module) {
  const prisma = new PrismaClient();
  importFoodsDatabase(prisma)
    .then((res) => {
      console.log(`Base nutricional importada: ${res.tacoCount} TACO + ${res.staplesCount} IBGE/clínicos, ${res.measuresCount} medidas caseiras.`);
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    })
    .finally(() => prisma.$disconnect());
}
