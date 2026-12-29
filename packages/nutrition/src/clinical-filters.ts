import type { Micronutrients } from "./macros";

export type ClinicalFilterKey =
  | "gluten_free"
  | "lactose_free"
  | "vegetarian"
  | "vegan"
  | "iron_rich"
  | "calcium_rich"
  | "fiber_rich"
  | "low_sodium"
  | "low_fodmap";

export interface ClinicalFilterOption {
  key: ClinicalFilterKey;
  label: string;
  shortLabel: string;
  description: string;
  group: "restriction" | "nutrient";
}

export const CLINICAL_FILTER_OPTIONS: readonly ClinicalFilterOption[] = [
  {
    key: "gluten_free",
    label: "Sem glúten",
    shortLabel: "Sem glúten",
    description: "Exclui trigo, centeio, cevada, aveia comum e derivados com glúten",
    group: "restriction",
  },
  {
    key: "lactose_free",
    label: "Sem lactose",
    shortLabel: "Sem lactose",
    description: "Exclui leites, queijos, iogurtes e laticínios com lactose",
    group: "restriction",
  },
  {
    key: "vegetarian",
    label: "Vegetariano",
    shortLabel: "Vegetariano",
    description: "Exclui carnes bovina, suína, aves, peixes e frutos do mar",
    group: "restriction",
  },
  {
    key: "vegan",
    label: "Vegano",
    shortLabel: "Vegano",
    description: "Exclui carnes, peixes, ovos, laticínios e mel",
    group: "restriction",
  },
  {
    key: "low_fodmap",
    label: "Baixo FODMAP",
    shortLabel: "Baixo FODMAP",
    description: "Evita fermentáveis altos (cebola, alho, leguminosas, trigo, lactose, frutas ricas em polióis/frutose)",
    group: "restriction",
  },
  {
    key: "iron_rich",
    label: "Rico em ferro",
    shortLabel: "Rico em ferro",
    description: "Alimentos com ≥ 2,1 mg de ferro por 100g",
    group: "nutrient",
  },
  {
    key: "calcium_rich",
    label: "Rico em cálcio",
    shortLabel: "Rico em cálcio",
    description: "Alimentos com ≥ 150 mg de cálcio por 100g",
    group: "nutrient",
  },
  {
    key: "fiber_rich",
    label: "Rico em fibras",
    shortLabel: "Rico em fibras",
    description: "Alimentos com ≥ 3 g de fibras por 100g",
    group: "nutrient",
  },
  {
    key: "low_sodium",
    label: "Baixo sódio",
    shortLabel: "Baixo sódio",
    description: "Alimentos com ≤ 120 mg de sódio por 100g",
    group: "nutrient",
  },
] as const;

export const VALID_CLINICAL_FILTER_KEYS = new Set<string>(
  CLINICAL_FILTER_OPTIONS.map((opt) => opt.key),
);

export interface ClinicalFoodCandidate {
  name: string;
  category?: string | null;
  brand?: string | null;
  substitutionGroupSlug?: string | null;
  energyKcal?: number | null;
  proteinG?: number | null;
  carbsG?: number | null;
  fatG?: number | null;
  fiberG?: number | null;
  sodiumMg?: number | null;
  micronutrients?: Micronutrients | unknown | null;
}

function norm(text: string | null | undefined): string {
  if (!text) return "";
  return text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function hasAnyWordOrPhrase(haystack: string, needles: readonly string[]): boolean {
  if (!haystack) return false;
  const padded = ` ${haystack} `;
  for (const needle of needles) {
    if (padded.includes(` ${needle} `)) return true;
  }
  return false;
}

function hasAnySubstring(haystack: string, needles: readonly string[]): boolean {
  if (!haystack) return false;
  for (const needle of needles) {
    if (haystack.includes(needle)) return true;
  }
  return false;
}

const GLUTEN_FREE_EXPLICIT = ["sem gluten", "zero gluten", "gluten free", "gluteo livre"];
const GLUTEN_FREE_GRAIN_OVERRIDE = [
  "arroz",
  "milho",
  "mandioca",
  "tapioca",
  "polvilho",
  "amendoa",
  "coco",
  "grao de bico",
  "quinoa",
  "trigo sarraceno",
  "linhaça",
  "linhaca",
  "batata",
];

const GLUTEN_TOKENS = [
  "trigo",
  "centeio",
  "cevada",
  "malte",
  "aveia",
  "seitan",
  "cuscuz marroquino",
  "semolina",
  "macarrao",
  "espaguete",
  "lasanha",
  "nhoque",
  "pao",
  "paes",
  "bisnaguinha",
  "torrada",
  "biscoito",
  "bolacha",
  "bolo",
  "pizza",
  "pastel",
  "coxinha",
  "empada",
  "esfiha",
  "croissant",
  "panetone",
  "wafer",
  "granola",
  "cerveja",
  "shoyu",
  "farinha de rosca",
  "kibe",
  "quibe",
];

const LACTOSE_FREE_EXPLICIT = [
  "sem lactose",
  "zero lactose",
  "lacfree",
  "lac free",
  "leite de coco",
  "leite de amendoa",
  "leite de amendoas",
  "leite de soja",
  "leite de aveia",
  "leite de arroz",
  "leite vegetal",
  "bebida vegetal",
  "extrato de soja",
  "tofu",
  "queijo vegano",
  "iogurte de coco",
  "iogurte vegetal",
  "proteina vegetal",
  "whey isolado zero lactose",
];

const DAIRY_TOKENS = [
  "leite",
  "queijo",
  "iogurte",
  "requeijao",
  "ricota",
  "cottage",
  "mussarela",
  "mucarela",
  "parmesao",
  "prato",
  "minas",
  "cheddar",
  "cream cheese",
  "nata",
  "creme de leite",
  "leite condensado",
  "doce de leite",
  "manteiga",
  "coalhada",
  "kefir",
  "yakult",
  "bebida lactea",
  "soro de leite",
  "whey",
  "caseina",
  "chantilly",
  "sorvete de creme",
  "achocolatado",
  "petit suisse",
  "danoninho",
  "catupiry",
  "gorgonzola",
  "brie",
  "provolone",
  "emmental",
];

const ANIMAL_FLESH_TOKENS = [
  "carne",
  "boi",
  "bovina",
  "bovino",
  "patinho",
  "alcatra",
  "file mignon",
  "contrafile",
  "acem",
  "musculo",
  "maminha",
  "picanha",
  "costela",
  "cupim",
  "coxao",
  "lagarto",
  "figado",
  "coracao de",
  "frango",
  "galinha",
  "chester",
  "peru",
  "pato",
  "codorna",
  "suino",
  "suina",
  "porco",
  "lombo",
  "pernil",
  "bisteca",
  "bacon",
  "toucinho",
  "linguica",
  "salsicha",
  "presunto",
  "apresuntado",
  "mortadela",
  "salame",
  "copa",
  "peito de peru",
  "blanquet",
  "hamburguer bovino",
  "hamburguer de frango",
  "peixe",
  "atum",
  "salmao",
  "sardinha",
  "tilapia",
  "merluza",
  "pescada",
  "bacalhau",
  "robalo",
  "dourado",
  "pintado",
  "tambaqui",
  "pirarucu",
  "truta",
  "cacao",
  "camarao",
  "lula",
  "polvo",
  "marisco",
  "mexilhao",
  "ostra",
  "caranguejo",
  "siri",
  "lagosta",
  "anchova",
  "cordeiro",
  "carneiro",
  "cabrito",
  "charque",
  "carne seca",
  "carne de sol",
  "banha",
  "gelatina",
  "caldo de carne",
  "caldo de galinha",
];

const EGG_AND_HONEY_TOKENS = [
  "ovo",
  "ovos",
  "clara de ovo",
  "gema",
  "omelete",
  "albumina",
  "maionese",
  "mel",
  "mel de abelha",
  "colageno",
];

const HIGH_FODMAP_TOKENS = [
  "cebola",
  "alho",
  "alho poro",
  "feijao",
  "lentilha",
  "grao de bico",
  "ervilha",
  "soja",
  "edamame",
  "maca",
  "pera",
  "manga",
  "melancia",
  "ameixa",
  "pessego",
  "nectarina",
  "damasco",
  "cereja",
  "caqui",
  "amora",
  "mel",
  "couve flor",
  "cogumelo",
  "champignon",
  "aspargo",
  "alcachofra",
  "beterraba",
  "castanha de caju",
  "pistache",
  "sorbitol",
  "manitol",
  "xilitol",
  "maltitol",
  "inulina",
  "chicoria",
];

function extractMicro(food: ClinicalFoodCandidate): Micronutrients {
  if (food.micronutrients && typeof food.micronutrients === "object") {
    return food.micronutrients as Micronutrients;
  }
  return {};
}

function isGlutenContaining(nameNorm: string, catNorm: string): boolean {
  if (hasAnySubstring(nameNorm, GLUTEN_FREE_EXPLICIT)) return false;
  if (nameNorm.includes("trigo sarraceno")) return false;
  // Pure rice/corn/tapioca/cassava pasta or bread explicitly marked as alternative grain without wheat
  if (
    (nameNorm.includes("macarrao de arroz") ||
      nameNorm.includes("pao de queijo") ||
      nameNorm.includes("biscoito de polvilho") ||
      nameNorm.includes("biscoito de arroz") ||
      nameNorm.includes("bolacha de arroz") ||
      nameNorm.includes("cuscuz de milho") ||
      nameNorm.includes("cuscuz nordestino") ||
      nameNorm.includes("cuscuz paulista") ||
      nameNorm.includes("farinha de mandioca") ||
      nameNorm.includes("farinha de milho") ||
      nameNorm.includes("farinha de arroz") ||
      nameNorm.includes("farinha de amendoa")) &&
    !nameNorm.includes("trigo")
  ) {
    return false;
  }
  if (hasAnyWordOrPhrase(nameNorm, GLUTEN_TOKENS)) return true;
  if (catNorm.includes("panificacao") && !hasAnyWordOrPhrase(nameNorm, GLUTEN_FREE_GRAIN_OVERRIDE)) {
    return true;
  }
  return false;
}

function isDairyContaining(nameNorm: string, catNorm: string): boolean {
  if (hasAnySubstring(nameNorm, LACTOSE_FREE_EXPLICIT)) return false;
  if (nameNorm.includes("manteiga de amendoim") || nameNorm.includes("pasta de amendoim")) return false;
  if (nameNorm.includes("manteiga de cacau") || nameNorm.includes("queijo de soja")) return false;
  if (catNorm.includes("leite e derivados") || catNorm.includes("laticinio")) return true;
  return hasAnyWordOrPhrase(nameNorm, DAIRY_TOKENS);
}

function isAnimalFlesh(nameNorm: string, catNorm: string): boolean {
  if (
    nameNorm.includes("carne de soja") ||
    nameNorm.includes("proteina de soja") ||
    nameNorm.includes("hamburguer vegano") ||
    nameNorm.includes("hamburguer vegetal") ||
    nameNorm.includes("leite de coco")
  ) {
    return false;
  }
  const cleanedName = hasAnyWordOrPhrase(nameNorm, ["ovo", "ovos", "clara", "gema"])
    ? nameNorm.replace(/\b(de\s+)?(galinha|codorna|pata|pato)\b/g, " ").replace(/\s+/g, " ").trim()
    : nameNorm;
  if (
    catNorm.includes("carne") ||
    catNorm.includes("pescado") ||
    catNorm.includes("peixe") ||
    catNorm.includes("ave") ||
    catNorm.includes("fruto do mar") ||
    catNorm.includes("embutido")
  ) {
    return true;
  }
  return hasAnyWordOrPhrase(cleanedName, ANIMAL_FLESH_TOKENS);
}

export function matchesClinicalFilter(
  food: ClinicalFoodCandidate,
  filter: ClinicalFilterKey,
): boolean {
  const nameNorm = norm(`${food.name} ${food.brand || ""}`);
  const catNorm = norm(food.category);
  const micro = extractMicro(food);

  switch (filter) {
    case "gluten_free":
      return !isGlutenContaining(nameNorm, catNorm);
    case "lactose_free":
      return !isDairyContaining(nameNorm, catNorm);
    case "vegetarian":
      return !isAnimalFlesh(nameNorm, catNorm);
    case "vegan": {
      if (isAnimalFlesh(nameNorm, catNorm)) return false;
      if (isDairyContaining(nameNorm, catNorm)) return false;
      if (catNorm.includes("ovo") && !nameNorm.includes("vegano")) return false;
      if (hasAnyWordOrPhrase(nameNorm, EGG_AND_HONEY_TOKENS)) return false;
      return true;
    }
    case "iron_rich":
      return (micro.ironMg ?? 0) >= 2.1;
    case "calcium_rich":
      return (micro.calciumMg ?? 0) >= 150;
    case "fiber_rich":
      return (food.fiberG ?? 0) >= 3;
    case "low_sodium":
      return food.sodiumMg !== null && food.sodiumMg !== undefined && food.sodiumMg <= 120;
    case "low_fodmap": {
      if (isGlutenContaining(nameNorm, catNorm)) return false;
      if (isDairyContaining(nameNorm, catNorm)) return false;
      if (catNorm.includes("leguminosa")) return false;
      if (hasAnyWordOrPhrase(nameNorm, HIGH_FODMAP_TOKENS)) return false;
      return true;
    }
  }
}

export function parseClinicalFiltersParam(raw: string | null | undefined): ClinicalFilterKey[] {
  if (!raw) return [];
  const parts = raw
    .split(",")
    .map((s) => s.trim())
    .filter((s) => VALID_CLINICAL_FILTER_KEYS.has(s)) as ClinicalFilterKey[];
  return Array.from(new Set(parts));
}

interface AllergenGroupRule {
  triggers: readonly string[];
  matcher: (food: ClinicalFoodCandidate, nameNorm: string, catNorm: string) => boolean;
}

const CANONICAL_ALLERGEN_RULES: readonly AllergenGroupRule[] = [
  {
    triggers: ["lactose", "leite", "laticinio", "laticinios", "aplv", "caseina", "derivados do leite", "intolerancia a lactose"],
    matcher: (_food, nameNorm, catNorm) => isDairyContaining(nameNorm, catNorm),
  },
  {
    triggers: ["gluten", "celiaco", "celiaca", "doenca celiaca", "trigo"],
    matcher: (_food, nameNorm, catNorm) => isGlutenContaining(nameNorm, catNorm),
  },
  {
    triggers: ["vegetariano", "vegetariana", "sem carne"],
    matcher: (_food, nameNorm, catNorm) => isAnimalFlesh(nameNorm, catNorm),
  },
  {
    triggers: ["vegano", "vegana"],
    matcher: (food) => !matchesClinicalFilter(food, "vegan"),
  },
  {
    triggers: ["amendoim", "pasta de amendoim"],
    matcher: (_food, nameNorm) => hasAnyWordOrPhrase(nameNorm, ["amendoim", "pacoca", "pe de moleque"]),
  },
  {
    triggers: ["castanha", "castanhas", "oleaginosas", "nozes", "amendoa", "amendoas", "avela", "pistache", "macadamia"],
    matcher: (_food, nameNorm, catNorm) =>
      catNorm.includes("noz") ||
      hasAnyWordOrPhrase(nameNorm, [
        "castanha",
        "noz",
        "nozes",
        "amendoa",
        "amendoas",
        "avela",
        "pistache",
        "macadamia",
        "peca",
        "baru",
      ]),
  },
  {
    triggers: ["ovo", "ovos", "albumina"],
    matcher: (_food, nameNorm, catNorm) =>
      catNorm.includes("ovo") || hasAnyWordOrPhrase(nameNorm, ["ovo", "ovos", "clara de ovo", "gema", "omelete", "albumina", "maionese"]),
  },
  {
    triggers: ["peixe", "peixes", "pescado", "pescados"],
    matcher: (_food, nameNorm, catNorm) =>
      catNorm.includes("pescado") ||
      catNorm.includes("peixe") ||
      hasAnyWordOrPhrase(nameNorm, [
        "peixe",
        "atum",
        "salmao",
        "sardinha",
        "tilapia",
        "merluza",
        "pescada",
        "bacalhau",
        "robalo",
        "truta",
        "tambaqui",
        "pintado",
        "anchova",
      ]),
  },
  {
    triggers: ["camarao", "frutos do mar", "crustaceo", "crustaceos", "marisco", "mariscos", "molusco"],
    matcher: (_food, nameNorm, catNorm) =>
      catNorm.includes("fruto do mar") ||
      hasAnyWordOrPhrase(nameNorm, ["camarao", "lula", "polvo", "marisco", "mexilhao", "ostra", "caranguejo", "siri", "lagosta"]),
  },
  {
    triggers: ["soja", "tofu", "shoyu"],
    matcher: (_food, nameNorm) => hasAnyWordOrPhrase(nameNorm, ["soja", "tofu", "shoyu", "edamame", "misso", "missoshiru"]),
  },
  {
    triggers: ["gergelim", "tahine"],
    matcher: (_food, nameNorm) => hasAnyWordOrPhrase(nameNorm, ["gergelim", "tahine"]),
  },
  {
    triggers: ["carne vermelha", "carne bovina", "boi"],
    matcher: (_food, nameNorm) =>
      hasAnyWordOrPhrase(nameNorm, [
        "boi",
        "bovina",
        "bovino",
        "patinho",
        "alcatra",
        "file mignon",
        "contrafile",
        "acem",
        "musculo",
        "maminha",
        "picanha",
        "costela",
        "cupim",
        "coxao",
        "lagarto",
        "carne seca",
        "carne de sol",
        "charque",
      ]),
  },
  {
    triggers: ["porco", "suino", "suina"],
    matcher: (_food, nameNorm) =>
      hasAnyWordOrPhrase(nameNorm, ["porco", "suino", "suina", "lombo", "pernil", "bacon", "presunto", "linguica", "salame", "mortadela"]),
  },
];

const IGNORE_RESTRICTION_WORDS = new Set([
  "nenhuma",
  "nenhum",
  "nao",
  "sem",
  "alergia",
  "alergico",
  "alergica",
  "intolerancia",
  "intolerante",
  "restricao",
  "evitar",
  "evita",
  "nao come",
  "nao gosta",
  "a",
  "ao",
  "de",
  "do",
  "da",
  "dos",
  "das",
  "e",
  "ou",
]);

export function parseAllergenTokens(
  allergiesText?: string | null,
  restrictionsText?: string | null,
): string[] {
  const combined = [allergiesText, restrictionsText].filter(Boolean).join(",");
  if (!combined.trim()) return [];

  const rawParts = combined
    .split(/[,;\n/|]+|\s+e\s+/i)
    .map((p) => norm(p))
    .map((p) =>
      p
        .replace(/^(alergia a|alergico a|alergica a|intolerancia a|intolerante a|sem|evitar|restricao a|nao come)\s+/i, "")
        .trim(),
    )
    .filter((p) => p.length >= 3 && !IGNORE_RESTRICTION_WORDS.has(p));

  return Array.from(new Set(rawParts));
}

/**
 * Returns true if the food matches any documented patient allergy or dietary restriction.
 */
export function matchesPatientAllergens(
  food: ClinicalFoodCandidate,
  allergiesText?: string | null,
  restrictionsText?: string | null,
): boolean {
  const tokens = parseAllergenTokens(allergiesText, restrictionsText);
  if (tokens.length === 0) return false;

  const nameNorm = norm(`${food.name} ${food.brand || ""}`);
  const catNorm = norm(food.category);

  for (const token of tokens) {
    let matchedRule = false;
    for (const rule of CANONICAL_ALLERGEN_RULES) {
      const triggered = rule.triggers.some(
        (tr) => token === tr || token.includes(tr) || tr.includes(token),
      );
      if (triggered) {
        matchedRule = true;
        if (rule.matcher(food, nameNorm, catNorm)) {
          return true;
        }
      }
    }
    // Custom free-text allergen fallback (e.g. "morango", "kiwi", "abacaxi", "corante")
    if (!matchedRule && (hasAnyWordOrPhrase(nameNorm, [token]) || nameNorm.includes(token))) {
      return true;
    }
  }

  return false;
}

export function filterFoodsByClinicalCriteria<T extends ClinicalFoodCandidate>(
  foods: readonly T[],
  options: {
    clinicalFilters?: readonly ClinicalFilterKey[];
    allergies?: string | null;
    restrictions?: string | null;
    excludeAllergens?: boolean;
  },
): {
  items: T[];
  excludedByAllergens: number;
  excludedByFilters: number;
} {
  const filters = options.clinicalFilters ?? [];
  const shouldCheckAllergens =
    options.excludeAllergens !== false &&
    Boolean((options.allergies && options.allergies.trim()) || (options.restrictions && options.restrictions.trim()));

  const items: T[] = [];
  let excludedByAllergens = 0;
  let excludedByFilters = 0;

  for (const food of foods) {
    if (shouldCheckAllergens && matchesPatientAllergens(food, options.allergies, options.restrictions)) {
      excludedByAllergens++;
      continue;
    }
    if (filters.length > 0 && !filters.every((f) => matchesClinicalFilter(food, f))) {
      excludedByFilters++;
      continue;
    }
    items.push(food);
  }

  return { items, excludedByAllergens, excludedByFilters };
}
