export type BrazilRegion =
  | "NORTE"
  | "NORDESTE"
  | "CENTRO_OESTE"
  | "SUDESTE"
  | "SUL";

export type FoodRegionalScope =
  | BrazilRegion
  | "NORTE_NORDESTE"
  | "NACIONAL";

export type RegionResolutionSource =
  | "override"
  | "patient_profile"
  | "clinic"
  | "default";

export type FoodSuitabilityTier =
  | "national_staple"
  | "regional_staple"
  | "common_ok"
  | "regional_other"
  | "atypical_or_avoid";

/**
 * Default regional focus for Apnutri: everyday Brazilian foods with subtle
 * preference for North & Northeast staples (initial primary user base).
 */
export const DEFAULT_BRAZIL_FOOD_REGION: FoodRegionalScope = "NORTE_NORDESTE";

export const VALID_BRAZIL_REGIONS: readonly BrazilRegion[] = [
  "NORTE",
  "NORDESTE",
  "CENTRO_OESTE",
  "SUDESTE",
  "SUL",
] as const;

export const VALID_FOOD_REGIONAL_SCOPES: readonly FoodRegionalScope[] = [
  "NORTE_NORDESTE",
  "NORTE",
  "NORDESTE",
  "CENTRO_OESTE",
  "SUDESTE",
  "SUL",
  "NACIONAL",
] as const;

export const BRAZIL_REGION_LABELS: Record<FoodRegionalScope, string> = {
  NORTE_NORDESTE: "Brasil — Norte e Nordeste (padrão)",
  NORTE: "Norte (AC, AM, AP, PA, RO, RR, TO)",
  NORDESTE: "Nordeste (AL, BA, CE, MA, PB, PE, PI, RN, SE)",
  CENTRO_OESTE: "Centro-Oeste (DF, GO, MS, MT)",
  SUDESTE: "Sudeste (ES, MG, RJ, SP)",
  SUL: "Sul (PR, RS, SC)",
  NACIONAL: "Brasil — Geral nacional",
};

export const PATIENT_REGION_OPTIONS: ReadonlyArray<{ value: BrazilRegion; label: string }> = [
  { value: "NORTE", label: "Norte (AC, AM, AP, PA, RO, RR, TO)" },
  { value: "NORDESTE", label: "Nordeste (AL, BA, CE, MA, PB, PE, PI, RN, SE)" },
  { value: "CENTRO_OESTE", label: "Centro-Oeste (DF, GO, MS, MT)" },
  { value: "SUDESTE", label: "Sudeste (ES, MG, RJ, SP)" },
  { value: "SUL", label: "Sul (PR, RS, SC)" },
];

export const AI_DRAFT_REGION_OPTIONS: ReadonlyArray<{ value: FoodRegionalScope; label: string }> = [
  { value: "NORTE_NORDESTE", label: BRAZIL_REGION_LABELS.NORTE_NORDESTE },
  { value: "NORTE", label: BRAZIL_REGION_LABELS.NORTE },
  { value: "NORDESTE", label: BRAZIL_REGION_LABELS.NORDESTE },
  { value: "CENTRO_OESTE", label: BRAZIL_REGION_LABELS.CENTRO_OESTE },
  { value: "SUDESTE", label: BRAZIL_REGION_LABELS.SUDESTE },
  { value: "SUL", label: BRAZIL_REGION_LABELS.SUL },
  { value: "NACIONAL", label: BRAZIL_REGION_LABELS.NACIONAL },
];

export function normalizeFoodToken(value: string): string {
  return value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function isValidBrazilRegion(value: string | null | undefined): value is BrazilRegion {
  return Boolean(value && (VALID_BRAZIL_REGIONS as readonly string[]).includes(value));
}

export function isValidFoodRegionalScope(value: string | null | undefined): value is FoodRegionalScope {
  return Boolean(value && (VALID_FOOD_REGIONAL_SCOPES as readonly string[]).includes(value));
}

export function normalizeBrazilRegion(value: string | null | undefined): BrazilRegion | null {
  if (!value) return null;
  const upper = value.trim().toUpperCase().replace(/[\s-]+/g, "_");
  if (isValidBrazilRegion(upper)) return upper;
  return inferRegionFromLocation(value);
}

export function normalizeFoodRegionalScope(value: string | null | undefined): FoodRegionalScope | null {
  if (!value) return null;
  const upper = value.trim().toUpperCase().replace(/[\s-]+/g, "_");
  if (isValidFoodRegionalScope(upper)) return upper;
  return inferRegionFromLocation(value);
}

const UF_TO_REGION: Record<string, BrazilRegion> = {
  AC: "NORTE",
  AM: "NORTE",
  AP: "NORTE",
  PA: "NORTE",
  RO: "NORTE",
  RR: "NORTE",
  TO: "NORTE",
  AL: "NORDESTE",
  BA: "NORDESTE",
  CE: "NORDESTE",
  MA: "NORDESTE",
  PB: "NORDESTE",
  PE: "NORDESTE",
  PI: "NORDESTE",
  RN: "NORDESTE",
  SE: "NORDESTE",
  DF: "CENTRO_OESTE",
  GO: "CENTRO_OESTE",
  MS: "CENTRO_OESTE",
  MT: "CENTRO_OESTE",
  ES: "SUDESTE",
  MG: "SUDESTE",
  RJ: "SUDESTE",
  SP: "SUDESTE",
  PR: "SUL",
  RS: "SUL",
  SC: "SUL",
};

const LOCATION_KEYWORDS: Array<{ region: BrazilRegion; terms: string[] }> = [
  {
    region: "NORTE",
    terms: [
      "regiao norte",
      "norte",
      "amazonas",
      "para",
      "acre",
      "amapa",
      "rondonia",
      "roraima",
      "tocantins",
      "belem",
      "manaus",
      "palmas",
      "porto velho",
      "macapa",
      "boa vista",
      "rio branco",
      "santarem",
      "maraba",
      "ananindeua",
      "parauapebas",
      "castanhal",
      "araguaina",
    ],
  },
  {
    region: "NORDESTE",
    terms: [
      "regiao nordeste",
      "nordeste",
      "bahia",
      "ceara",
      "pernambuco",
      "maranhao",
      "paraiba",
      "piaui",
      "rio grande do norte",
      "alagoas",
      "sergipe",
      "fortaleza",
      "recife",
      "salvador",
      "sao luis",
      "natal",
      "joao pessoa",
      "teresina",
      "maceio",
      "aracaju",
      "campina grande",
      "petrolina",
      "caruaru",
      "juazeiro",
      "feira de santana",
      "imperatriz",
      "olinda",
      "jaboatao",
      "mossoro",
      "sobral",
      "vitoria da conquista",
    ],
  },
  {
    region: "CENTRO_OESTE",
    terms: [
      "centro oeste",
      "distrito federal",
      "goias",
      "mato grosso do sul",
      "mato grosso",
      "brasilia",
      "goiania",
      "cuiaba",
      "campo grande",
      "anapolis",
      "dourados",
      "rondonopolis",
    ],
  },
  {
    region: "SUDESTE",
    terms: [
      "sudeste",
      "sao paulo",
      "rio de janeiro",
      "minas gerais",
      "espirito santo",
      "belo horizonte",
      "vitoria",
      "campinas",
      "guarulhos",
      "niteroi",
      "uberlandia",
      "ribeirao preto",
      "sorocaba",
      "santos",
      "juiz de fora",
      "vila velha",
    ],
  },
  {
    region: "SUL",
    terms: [
      "regiao sul",
      "parana",
      "santa catarina",
      "rio grande do sul",
      "curitiba",
      "florianopolis",
      "porto alegre",
      "londrina",
      "maringa",
      "joinville",
      "blumenau",
      "caxias do sul",
      "pelotas",
      "chapeco",
    ],
  },
];

/**
 * Infers a Brazilian macro-region from a city/state string (e.g., "Belém - PA", "Fortaleza/CE", "Recife, PE").
 */
export function inferRegionFromLocation(location?: string | null): BrazilRegion | null {
  if (!location || !location.trim()) return null;

  // 1. Check explicit UF suffix/delimiter (e.g., "- PA", "/CE", ", PE", "(BA)", or standalone "PA")
  const rawUpper = location.trim().toUpperCase();
  if (UF_TO_REGION[rawUpper]) return UF_TO_REGION[rawUpper];

  const ufMatch = rawUpper.match(/(?:[-/,(\s]|^)([A-Z]{2})(?:\s*\)|$)/);
  if (ufMatch && UF_TO_REGION[ufMatch[1]]) {
    return UF_TO_REGION[ufMatch[1]];
  }

  // 2. Check normalized state, capital, city or region names with word boundaries
  const norm = normalizeFoodToken(location);
  if (!norm) return null;

  for (const group of LOCATION_KEYWORDS) {
    for (const term of group.terms) {
      const re = new RegExp(`(?:^|\\s)${term.replace(/\s+/g, "\\s+")}(?:\\s|$)`);
      if (re.test(norm)) return group.region;
    }
  }

  return null;
}

export interface EffectiveRegionResolution {
  region: FoodRegionalScope;
  source: RegionResolutionSource;
  label: string;
}

export function resolveEffectiveFoodRegion(opts: {
  explicitRegion?: string | null;
  patientRegion?: string | null;
  clinicCity?: string | null;
}): EffectiveRegionResolution {
  const explicit = normalizeFoodRegionalScope(opts.explicitRegion);
  if (explicit) {
    return { region: explicit, source: "override", label: BRAZIL_REGION_LABELS[explicit] };
  }

  const fromPatient = normalizeFoodRegionalScope(opts.patientRegion);
  if (fromPatient) {
    return { region: fromPatient, source: "patient_profile", label: BRAZIL_REGION_LABELS[fromPatient] };
  }

  const fromClinic = inferRegionFromLocation(opts.clinicCity);
  if (fromClinic) {
    return { region: fromClinic, source: "clinic", label: BRAZIL_REGION_LABELS[fromClinic] };
  }

  return {
    region: DEFAULT_BRAZIL_FOOD_REGION,
    source: "default",
    label: BRAZIL_REGION_LABELS[DEFAULT_BRAZIL_FOOD_REGION],
  };
}

function getActiveRegions(scope: FoodRegionalScope): BrazilRegion[] {
  if (scope === "NORTE_NORDESTE") return ["NORTE", "NORDESTE"];
  if (scope === "NACIONAL") return [];
  return [scope];
}

// ---------- Food Suitability & Regionalization Classification Rules ----------

/**
 * Foods that are atypical, obscure, ultra-processed, raw-only dry grains,
 * heavy festival dishes, or impractical for routine clinical meal plans.
 */
const ATYPICAL_OR_AVOID_PATTERNS: RegExp[] = [
  // Atypical / obscure / rare produce & ingredients in everyday Brazilian diet
  /\babadejo\b/,
  /\babiu\b/,
  /\batemoia\b/,
  /\baipo\b/,
  /\balmeirao\b/,
  /\bcatalonha\b/,
  /\bserralha\b/,
  /\btaioba\b/,
  /\bjurubeba\b/,
  /\bnabo\b/,
  /\brabanete\b/,
  /\bmacauba\b/,
  /\bnespera\b/,
  /\bcarambola\b/,
  /\bjamelao\b/,
  /\bjambo\b/,
  /\bfruta pao\b/,
  /\btremoco\b/,
  /\bguandu\b/,
  /\bbabacu\b/,
  /\bole[oa] de pequi\b/,
  /\bleite de cabra\b/,
  /\bcorimba\b/,
  /\bcorimbata\b/,
  /\blambari\b/,
  /\bmanjuba\b/,
  /\bporquinho\b/,
  /\bcaranguejo\b/,
  /\bcacao\b/,
  /\bbacalhau\b/,
  /\bcamarao a baiana\b/,
  /\bcamarao sete barbas\b/,
  /\bcamarao\b.*\bfrito\b/,
  /\bbucho\b/,
  /\blingua\b/,
  /\borelha\b/,
  /\brabo\b/,
  /\btoucinho\b/,
  /\bpao de soja\b/,
  /\bpao gluten\b/,
  /\bfeijao broto\b/,
  /\bfeijao jalo\b/,
  /\bfeijao rajado\b/,
  /\bfeijao rosinha\b/,
  /\bfeijao roxo\b/,
  /\bfarinha de centeio\b/,
  /\bfarinha de puba\b/,
  /\bfecula de mandioca\b/,
  /\bpolvilho\b/,
  /\bamido\b/,
  /\bfuba\b/,
  /\bfarinha de trigo\b/,
  /\bfarinha de rosca\b/,
  /\bfarinha de arroz\b/,
  /\bfarinha de milho\b/,
  /\bsoja farinha\b/,
  /\bmistura para\b/,
  /\bcreme de arroz\b/,
  /\bcreme de milho\b/,
  /\bmingau\b.*\b(infantil|tradicional)\b/,
  /\bseleta de legumes\b/,
  /\bpalmito jucara\b/,
  /\bcoentro folhas desidratadas\b/,

  // Ultra-processed / candy / sugary / fried / alcoholic / seasonings / condiments
  /\bcaldo de (carne|galinha)\b/,
  /\btempero a base de sal\b/,
  /\bsal (grosso|dietetico)\b/,
  /\bfermento\b/,
  /\bshoyu\b/,
  /\bapresuntado\b/,
  /\bmortadela\b/,
  /\bsalame\b/,
  /\blinguica\b/,
  /\bpresunto\b/,
  /\bhamburguer\b/,
  /\balmondegas\b/,
  /\bcoxinha\b/,
  /\bcroquete\b/,
  /\bempada\b/,
  /\bpastel\b/,
  /\bquibe\b/,
  /\bmilanesa\b/,
  /\bfrita\b/,
  /\bfrito\b/,
  /\bbiscoito doce\b/,
  /\bbiscoito\b.*\b(recheado|wafer)\b/,
  /\bbolo pronto\b/,
  /\bcereal matinal\b/,
  /\bmacarrao instantaneo\b/,
  /\bmaionese\b/,
  /\bmargarina\b/,
  /\bchantilly\b/,
  /\bcreme de leite\b/,
  /\bleite condensado\b/,
  /\bachocolatado\b/,
  /\bacucar (cristal|refinado|mascavo)\b/,
  /\bglicose de milho\b/,
  /\bgelatina\b/,
  /\bmaria mole\b/,
  /\bquindim\b/,
  /\bgeleia mocoto\b/,
  /\bcocada\b/,
  /\bmarmelada\b/,
  /\brapadura\b/,
  /\bpacoca\b/,
  /\bpe de moleque\b/,
  /\bchocolate ao leite\b/,
  /\bdoce (em barra|em pasta|casc[aã]o|de leite|de abobora|em calda)\b/,
  /\bem calda\b/,
  /\bcalda enlatada\b/,
  /\bsuco concentrado\b/,
  /\bxarope de guarana\b/,
  /\bbebida lactea\b/,
  /\bpetit suisse\b/,
  /\bleite fermentado\b/,
  /\bqueijo pasteurizado\b/,
  /\biogurte sabor\b/,
  /\brefrigerante\b/,
  /\bcerveja\b/,
  /\baguardente\b/,
  /\bbebida isotonica\b/,
  /\bcaldo de cana\b/,
  /\bcana caldo\b/,
  /\bole[oa] de (soja|canola|milho|girassol)\b/,
  /\bazeite de dende\b/,
  /\bcafe po\b/,
  /\bcapuccino\b/,
  /\bmelado\b/,

  // Heavy / celebratory / ultra-specific dishes (not routine daily clinical items)
  /\bfeijoada\b/,
  /\bdobradinha\b/,
  /\bsarapatel\b/,
  /\bbarreado\b/,
  /\bacaraje\b/,
  /\bvatapa\b/,
  /\bmanicoba\b/,
  /\btacaca\b/,
  /\btucupi\b/,
  /\bcuxa\b/,
  /\bvirado a paulista\b/,
  /\barroz carreteiro\b/,
  /\bfeijao tropeiro\b/,
  /\bvaca atolada\b/,
  /\bbife a cavalo\b/,
  /\bsalpicao\b/,
  /\byakisoba\b/,
  /\bcharuto de repolho\b/,
  /\bbolinho de arroz\b/,
  /\blasanha\b/,
  /\bnhoque\b/,
  /\bestrogonofe\b/,
  /\btabule\b/,
  /\bfrango com acafrao\b/,
  /\bsalada de legumes com maionese\b/,
  /\bleite de coco\b/,
  /\bazeitona\b/,
  /\bquibebe\b/,
  /\bcuscuz paulista\b/,
  /\bcanjica\b/,
  /\bcurau\b/,
  /\bpamonha\b/,
  /\bfarofa\b/,
  /\bcaruru\b/,
  /\bfigado\b/,
  /\bcoracao\b/,
  /\bcupim\b/,
  /\bcostela\b/,
  /\bpicanha com gordura\b/,
  /\bcontra file com gordura\b/,
  /\bcapa de contra file\b/,
  /\bcom pele\b/,
  /\bcom gordura\b/,
];

/**
 * Raw foods that must be cooked before consumption and should NOT appear raw
 * in meal plans (especially when cooked counterparts exist in TACO/IBGE).
 */
const RAW_UNCOOKED_PATTERNS: RegExp[] = [
  /\barroz\b.*\bcru\b/,
  /\bfeijao\b.*\bcru\b/,
  /\blentilha\b.*\bcrua\b/,
  /\bgrao de bico\b.*\bcru\b/,
  /\bmacarrao\b.*\bcru\b/,
  /\bcarne\b.*\bcru[ao]?\b/,
  /\bfrango\b.*\bcru[ao]?\b/,
  /\bporco\b.*\bcru[ao]?\b/,
  /\bperu\b.*\bcru[ao]?\b/,
  /\bovo\b.*\bcru[ao]?\b/,
  /\b(atum|corvina|merluza|pescada|pescadinha|pintado|salmao|sardinha|tucunare|camarao|dourada)\b.*\b(cru[ao]?|fresca)\b/,
  /\bbatata\b.*\bcrua?\b/,
  /\bmandioca\b.*\bcrua?\b/,
  /\bcara\b.*\bcru\b/,
  /\babobora\b.*\bcrua\b/,
  /\babobrinha\b.*\bcrua\b/,
  /\bberinjela\b.*\bcrua\b/,
  /\bbrocolis\b.*\bcru\b/,
  /\bcouve flor\b.*\bcrua\b/,
  /\bchuchu\b.*\bcru\b/,
  /\bpao de queijo\b.*\bcru\b/,
  /\bamendoim grao cru\b/,
  /\bfarinha de mandioca crua\b/,
  /\bmilho verde cru\b/,
];

/**
 * Everyday Brazilian foods widely available in supermarkets and street markets
 * across all regions of Brazil.
 */
const NATIONAL_STAPLE_PATTERNS: RegExp[] = [
  // Cereals, breads & tubers
  /\barroz tipo 1 cozido\b/,
  /\barroz integral cozido\b/,
  /\baveia flocos\b/,
  /\bpao trigo frances\b/,
  /\bpao trigo forma integral\b/,
  /\bpao de forma integral\b/,
  /\bpao aveia forma\b/,
  /\btorrada pao frances\b/,
  /\bbatata doce cozida\b/,
  /\bbatata inglesa cozida\b/,
  /\bmandioca cozida\b/,
  /\btapioca goma hidratada\b/,
  /\bcrepioca\b/,
  /\bcuscuz de milho cozido\b/,

  // Legumes
  /\bfeijao carioca cozido\b/,
  /\bfeijao preto cozido\b/,
  /\blentilha cozida\b/,

  // Lean meats, poultry & common fish
  /\bfrango peito sem pele grelhado\b/,
  /\bfrango peito sem pele cozido\b/,
  /\bfrango coxa sem pele cozida\b/,
  /\bfrango sobrecoxa sem pele assada\b/,
  /\bcarne bovina patinho sem gordura grelhado\b/,
  /\bcarne bovina acem moido cozido\b/,
  /\bcarne bovina acem sem gordura cozido\b/,
  /\bcarne bovina coxao mole sem gordura cozido\b/,
  /\bcarne bovina contra file sem gordura grelhado\b/,
  /\bcarne bovina miolo de alcatra sem gordura grelhado\b/,
  /\bcarne bovina musculo sem gordura cozido\b/,
  /\bcarne bovina file mingnon sem gordura grelhado\b/,
  /\bcarne bovina lagarto cozido\b/,
  /\bporco lombo assado\b/,
  /\btilapia file grelhado\b/,
  /\bmerluza file assado\b/,
  /\bsardinha assada\b/,
  /\batum conserva em oleo\b/,

  // Eggs & dairy
  /\bovo de galinha inteiro cozido\b/,
  /\bovo de galinha clara cozida\b/,
  /\bomelete de queijo\b/,
  /\biogurte natural\b/,
  /\bleite de vaca desnatado uht\b/,
  /\bleite de vaca integral\b/,
  /\bqueijo minas frescal\b/,
  /\bqueijo ricota\b/,
  /\bqueijo cottage\b/,
  /\bqueijo mozarela\b/,
  /\bqueijo requeijao cremoso\b/,
  /\bwhey protein\b/,

  // Everyday fruits available nationwide
  /\bbanana prata crua\b/,
  /\bbanana nanica crua\b/,
  /\bbanana maca crua\b/,
  /\bmaca fuji\b/,
  /\bmaca argentina\b/,
  /\bmamao formosa cru\b/,
  /\bmamao papaia cru\b/,
  /\blaranja pera crua\b/,
  /\blaranja lima crua\b/,
  /\bmanga palmer crua\b/,
  /\bmanga tommy atkins crua\b/,
  /\bmelancia crua\b/,
  /\bmelao cru\b/,
  /\babacaxi cru\b/,
  /\babacate cru\b/,
  /\bmorango cru\b/,
  /\buva italia crua\b/,
  /\buva rubi crua\b/,
  /\bgoiaba vermelha\b/,
  /\bpera williams crua\b/,
  /\btangerina ponca crua\b/,
  /\bmexerica\b.*\bcrua\b/,
  /\blimao tahiti cru\b/,
  /\bmaracuja cru\b/,
  /\bameixa crua\b/,

  // Everyday vegetables available nationwide
  /\balface crespa crua\b/,
  /\balface americana crua\b/,
  /\balface lisa crua\b/,
  /\balface roxa crua\b/,
  /\btomate salada\b/,
  /\btomate com semente cru\b/,
  /\bcenoura crua\b/,
  /\bcenoura cozida\b/,
  /\bbrocolis cozido\b/,
  /\bcouve flor cozida\b/,
  /\bcouve manteiga refogada\b/,
  /\bcouve manteiga crua\b/,
  /\babobrinha italiana cozida\b/,
  /\babobrinha italiana refogada\b/,
  /\babobora cabotian cozida\b/,
  /\babobora moranga refogada\b/,
  /\bbeterraba cozida\b/,
  /\bbeterraba crua\b/,
  /\bpepino cru\b/,
  /\bchuchu cozido\b/,
  /\bespinafre\b.*\brefogado\b/,
  /\brucula crua\b/,
  /\bagriao cru\b/,
  /\brepolho branco cru\b/,
  /\brepolho roxo cru\b/,
  /\bberinjela cozida\b/,
  /\bvagem crua\b/,
  /\bcebola crua\b/,
  /\bpimentao\b.*\bcru\b/,

  // Healthy fats, nuts & everyday beverages
  /\bazeite de oliva extra virgem\b/,
  /\bmanteiga sem sal\b/,
  /\bmanteiga com sal\b/,
  /\bpasta de amendoim\b/,
  /\bchia semente\b/,
  /\blinhaca semente\b/,
  /\bgergelim semente\b/,
  /\bcastanha de caju\b/,
  /\bcastanha do brasil\b/,
  /\bamendoim torrado\b/,
  /\bamendoa torrada\b/,
  /\bnoz crua\b/,
  /\bcoco agua de\b/,
  /\bcafe infusao\b/,
  /\bcha (mate|preto|erva doce) infusao\b/,
];

/**
 * Core everyday staples that Brazilian nutritionists rely on in almost every
 * meal plan — boosted slightly above secondary national items so they are
 * never crowded out by multiple variants of the same food (e.g. 10 beef cuts).
 */
const CORE_EVERYDAY_STAPLE_PATTERNS: RegExp[] = [
  /\bfrango peito sem pele grelhado\b/,
  /\bfrango peito sem pele cozido\b/,
  /\bcarne bovina patinho sem gordura grelhado\b/,
  /\bcarne bovina acem moido cozido\b/,
  /\btilapia file grelhado\b/,
  /\bsardinha assada\b/,
  /\barroz tipo 1 cozido\b/,
  /\barroz integral cozido\b/,
  /\baveia flocos\b/,
  /\bpao trigo frances\b/,
  /\bpao trigo forma integral\b/,
  /\bpao de forma integral\b/,
  /\bbatata doce cozida\b/,
  /\bbatata inglesa cozida\b/,
  /\bmandioca cozida\b/,
  /\btapioca goma hidratada\b/,
  /\bcuscuz de milho cozido\b/,
  /\bcrepioca\b/,
  /\bfeijao carioca cozido\b/,
  /\bfeijao preto cozido\b/,
  /\blentilha cozida\b/,
  /\bovo de galinha inteiro cozido\b/,
  /\bomelete de queijo\b/,
  /\biogurte natural\b/,
  /\bleite de vaca desnatado uht\b/,
  /\bleite de vaca integral\b/,
  /\bqueijo minas frescal\b/,
  /\bqueijo ricota\b/,
  /\bqueijo cottage\b/,
  /\bqueijo mozarela\b/,
  /\bwhey protein\b/,
  /\bbanana prata crua\b/,
  /\bmamao formosa cru\b/,
  /\bmamao papaia cru\b/,
  /\bmaca fuji\b/,
  /\blaranja pera crua\b/,
  /\bmanga palmer crua\b/,
  /\bmelancia crua\b/,
  /\bmelao cru\b/,
  /\babacaxi cru\b/,
  /\babacate cru\b/,
  /\bmorango cru\b/,
  /\buva italia crua\b/,
  /\bgoiaba vermelha\b/,
  /\balface crespa crua\b/,
  /\btomate salada\b/,
  /\bcenoura crua\b/,
  /\bbrocolis cozido\b/,
  /\bcouve manteiga refogada\b/,
  /\babobrinha italiana cozida\b/,
  /\babobora cabotian cozida\b/,
  /\bpepino cru\b/,
  /\bbeterraba cozida\b/,
  /\bchuchu cozido\b/,
  /\brucula crua\b/,
  /\bazeite de oliva extra virgem\b/,
  /\bpasta de amendoim\b/,
  /\bchia semente\b/,
  /\bcastanha de caju\b/,
  /\bcastanha do brasil\b/,
];

interface RegionalFoodRule {
  pattern: RegExp;
  regions: BrazilRegion[];
  /**
   * True when the food is mainly eaten in those regions and can feel out of place
   * or be hard to find in unrelated regions (e.g. Pinhão outside Sul, Tucumã/Pupunha outside Norte).
   */
  regionExclusive?: boolean;
  /** Bonus weight when matching the patient's region (default 14). */
  boost?: number;
}

const REGIONAL_FOOD_RULES: RegionalFoodRule[] = [
  // Norte & Nordeste shared everyday staples (also accessible, subtle regional identity)
  { pattern: /\btapioca goma hidratada\b/, regions: ["NORTE", "NORDESTE"], boost: 16 },
  { pattern: /\bcrepioca\b/, regions: ["NORTE", "NORDESTE"], boost: 12 },
  { pattern: /\bcuscuz de milho cozido\b/, regions: ["NORDESTE", "NORTE"], boost: 16 },
  { pattern: /\bmandioca cozida\b/, regions: ["NORTE", "NORDESTE", "CENTRO_OESTE"], boost: 14 },
  { pattern: /\bbanana da terra crua\b/, regions: ["NORTE", "NORDESTE", "CENTRO_OESTE"], boost: 15 },
  { pattern: /\bcara cozido\b/, regions: ["NORDESTE", "NORTE"], boost: 14 },
  { pattern: /\binhame cru\b/, regions: ["NORDESTE", "NORTE", "SUDESTE"], boost: 12 },
  { pattern: /\babobora (cabotian cozida|moranga refogada)\b/, regions: ["NORDESTE", "NORTE", "CENTRO_OESTE"], boost: 10 },
  { pattern: /\bquiabo cru\b/, regions: ["NORDESTE", "NORTE", "CENTRO_OESTE", "SUDESTE"], boost: 12 },
  { pattern: /\bmaxixe cru\b/, regions: ["NORDESTE", "NORTE"], regionExclusive: true, boost: 14 },
  { pattern: /\bacerola (crua|polpa congelada)\b/, regions: ["NORDESTE", "NORTE", "CENTRO_OESTE"], boost: 14 },
  { pattern: /\bgoiaba (vermelha|branca)\b/, regions: ["NORDESTE", "NORTE", "CENTRO_OESTE", "SUDESTE"], boost: 10 },
  { pattern: /\bgraviola (crua|polpa congelada)\b/, regions: ["NORTE", "NORDESTE"], regionExclusive: true, boost: 14 },
  { pattern: /\bcaja (polpa congelada|manga cru)\b/, regions: ["NORTE", "NORDESTE", "CENTRO_OESTE"], regionExclusive: true, boost: 14 },
  { pattern: /\bcaju (cru|polpa congelada)\b/, regions: ["NORDESTE", "NORTE"], regionExclusive: true, boost: 15 },
  { pattern: /\bmaracuja (cru|polpa congelada)\b/, regions: ["NORTE", "NORDESTE", "CENTRO_OESTE"], boost: 10 },
  { pattern: /\bcoco (agua de|cru|verde cru)\b/, regions: ["NORDESTE", "NORTE"], boost: 12 },
  { pattern: /\bcorvina grande (assada|cozida)\b/, regions: ["NORTE", "NORDESTE", "SUDESTE"], boost: 12 },
  { pattern: /\btilapia file grelhado\b/, regions: ["NORDESTE", "NORTE", "CENTRO_OESTE", "SUDESTE", "SUL"], boost: 10 },
  { pattern: /\bsardinha assada\b/, regions: ["NORDESTE", "NORTE", "SUDESTE"], boost: 10 },
  { pattern: /\bfarinha de mandioca torrada\b/, regions: ["NORTE", "NORDESTE"], regionExclusive: true, boost: 10 },

  // Norte-specific everyday/traditional accessible foods
  { pattern: /\bacai polpa (pura congelada|congelada)\b/, regions: ["NORTE", "NORDESTE"], regionExclusive: true, boost: 16 },
  { pattern: /\bcupuacu (cru|polpa congelada)\b/, regions: ["NORTE"], regionExclusive: true, boost: 16 },
  { pattern: /\bcastanha do brasil crua\b/, regions: ["NORTE", "CENTRO_OESTE"], boost: 15 },
  { pattern: /\bpupunha cozida\b/, regions: ["NORTE"], regionExclusive: true, boost: 14 },
  { pattern: /\btucuma cru\b/, regions: ["NORTE"], regionExclusive: true, boost: 12 },
  { pattern: /\bbanana pacova crua\b/, regions: ["NORTE"], regionExclusive: true, boost: 14 },

  // Nordeste-specific everyday foods
  { pattern: /\bfeijao fradinho cozido\b/, regions: ["NORDESTE", "NORTE"], regionExclusive: true, boost: 16 },
  { pattern: /\bcastanha de caju\b/, regions: ["NORDESTE", "NORTE"], boost: 15 },
  { pattern: /\bciriguela crua\b/, regions: ["NORDESTE"], regionExclusive: true, boost: 13 },
  { pattern: /\bpinha crua\b/, regions: ["NORDESTE", "NORTE"], regionExclusive: true, boost: 13 },
  { pattern: /\bumbu (cru|polpa congelada)\b/, regions: ["NORDESTE"], regionExclusive: true, boost: 13 },
  { pattern: /\bbaiao de dois\b/, regions: ["NORDESTE"], regionExclusive: true, boost: 10 },
  { pattern: /\bcarne bovina (seca cozida|charque cozido)\b/, regions: ["NORDESTE"], regionExclusive: true, boost: 8 },

  // Centro-Oeste
  { pattern: /\bpintado (assado|grelhado)\b/, regions: ["CENTRO_OESTE"], regionExclusive: true, boost: 16 },
  { pattern: /\bpequi cru\b/, regions: ["CENTRO_OESTE"], regionExclusive: true, boost: 10 },

  // Sudeste
  { pattern: /\bqueijo minas (frescal|meia cura)\b/, regions: ["SUDESTE", "CENTRO_OESTE"], boost: 12 },
  { pattern: /\bbatata baroa cozida\b/, regions: ["SUDESTE", "SUL", "CENTRO_OESTE"], boost: 13 },
  { pattern: /\bpao de queijo assado\b/, regions: ["SUDESTE", "CENTRO_OESTE"], boost: 8 },
  { pattern: /\bjilo cru\b/, regions: ["SUDESTE", "CENTRO_OESTE"], regionExclusive: true, boost: 8 },
  { pattern: /\bjabuticaba crua\b/, regions: ["SUDESTE", "CENTRO_OESTE", "SUL"], regionExclusive: true, boost: 10 },
  { pattern: /\bcaqui chocolate cru\b/, regions: ["SUDESTE", "SUL"], regionExclusive: true, boost: 11 },

  // Sul
  { pattern: /\bpinhao cozido\b/, regions: ["SUL"], regionExclusive: true, boost: 15 },
  { pattern: /\bpolenta pre cozida\b/, regions: ["SUL", "SUDESTE"], regionExclusive: true, boost: 12 },
  { pattern: /\bpessego aurora cru\b/, regions: ["SUL", "SUDESTE"], regionExclusive: true, boost: 12 },
  { pattern: /\bcha mate infusao\b/, regions: ["SUL", "SUDESTE", "CENTRO_OESTE"], boost: 10 },
  { pattern: /\bmaca fuji\b/, regions: ["SUL", "SUDESTE"], boost: 10 },
  { pattern: /\bsalmao sem pele fresco grelhado\b/, regions: ["SUL", "SUDESTE"], boost: 10 },
];

export interface FoodRegionalEvaluation {
  tier: FoodSuitabilityTier;
  score: number;
  isRegionalMatch: boolean;
  isAvoided: boolean;
  matchedRegions: BrazilRegion[];
}

export function evaluateFoodForRegion(
  food: { name: string; category?: string | null; source?: string | null; priority?: number | null },
  scope: FoodRegionalScope = DEFAULT_BRAZIL_FOOD_REGION,
): FoodRegionalEvaluation {
  const normName = normalizeFoodToken(food.name);
  const activeRegions = getActiveRegions(scope);

  // 1. Exclude raw-uncooked or atypical/ultra-processed foods first
  const isRawUncooked = RAW_UNCOOKED_PATTERNS.some((re) => re.test(normName));
  const isAtypical = ATYPICAL_OR_AVOID_PATTERNS.some((re) => re.test(normName));
  if (isRawUncooked || isAtypical) {
    return {
      tier: "atypical_or_avoid",
      score: isRawUncooked ? -100 : -80,
      isRegionalMatch: false,
      isAvoided: true,
      matchedRegions: [],
    };
  }

  const isNationalStaple = NATIONAL_STAPLE_PATTERNS.some((re) => re.test(normName));
  const regionalRule = REGIONAL_FOOD_RULES.find((r) => r.pattern.test(normName));
  const matchedRegions = regionalRule ? regionalRule.regions : [];
  const matchesActiveRegion =
    activeRegions.length > 0 && matchedRegions.some((r) => activeRegions.includes(r));

  // Custom nutritionist-created foods get a helpful baseline bonus
  const customBonus = food.source === "CUSTOM" ? 12 : 0;

  // 2. National staple (potentially ALSO matching the active region)
  if (isNationalStaple) {
    const coreBonus = CORE_EVERYDAY_STAPLE_PATTERNS.some((re) => re.test(normName)) ? 14 : 0;
    const regionalBoost = matchesActiveRegion ? Math.min(10, Math.round((regionalRule?.boost ?? 12) * 0.6)) : 0;
    return {
      tier: "national_staple",
      score: 100 + coreBonus + regionalBoost + customBonus,
      isRegionalMatch: matchesActiveRegion,
      isAvoided: false,
      matchedRegions,
    };
  }

  // 3. Regional staple matching the patient's region
  if (regionalRule && matchesActiveRegion) {
    return {
      tier: "regional_staple",
      score: 88 + (regionalRule.boost ?? 14) + customBonus,
      isRegionalMatch: true,
      isAvoided: false,
      matchedRegions,
    };
  }

  // 4. Region-exclusive food belonging to a DIFFERENT region
  if (regionalRule && regionalRule.regionExclusive && activeRegions.length > 0 && !matchesActiveRegion) {
    return {
      tier: "regional_other",
      score: -25 + customBonus,
      isRegionalMatch: false,
      isAvoided: false,
      matchedRegions,
    };
  }

  // 5. General common Brazilian food (not top staple, not avoided)
  return {
    tier: "common_ok",
    score: 45 + customBonus,
    isRegionalMatch: false,
    isAvoided: false,
    matchedRegions,
  };
}

/**
 * Concise, non-caricatured dietary guidance for LLM meal plan & recipe prompts.
 */
export function getRegionPromptGuidance(scope: FoodRegionalScope = DEFAULT_BRAZIL_FOOD_REGION): {
  regionLabel: string;
  guidance: string;
  subtleRegionalExamples: string[];
} {
  switch (scope) {
    case "NORTE":
      return {
        regionLabel: "Brasil — Região Norte",
        guidance:
          "Baseie cerca de 75% do plano em alimentos cotidianos comuns em todo o Brasil (arroz, feijão, frango, carnes magras, ovos, peixes acessíveis, pães, aveia, frutas e hortaliças habituais) e integre de forma sutil e natural (~25%) alimentos do dia a dia da Região Norte, sem caricaturas nem pratos festivos pesados.",
        subtleRegionalExamples: [
          "tapioca",
          "macaxeira (mandioca cozida)",
          "banana-da-terra ou pacova",
          "açaí puro sem xarope",
          "cupuaçu",
          "castanha-do-Brasil",
          "pupunha cozida",
          "acerola, graviola, cajá, goiaba, mamão, manga",
          "peixes comuns como tilápia, corvina ou sardinha",
          "abóbora (jerimum), quiabo, maxixe",
        ],
      };
    case "NORDESTE":
      return {
        regionLabel: "Brasil — Região Nordeste",
        guidance:
          "Baseie cerca de 75% do plano em alimentos cotidianos comuns em todo o Brasil (arroz, feijão, frango, carnes magras, ovos, peixes acessíveis, pães, aveia, frutas e hortaliças habituais) e integre de forma sutil e natural (~25%) alimentos do dia a dia da Região Nordeste, sem caricaturas nem pratos festivos pesados.",
        subtleRegionalExamples: [
          "cuscuz de milho",
          "tapioca",
          "macaxeira (mandioca cozida), inhame ou cará",
          "feijão-fradinho (de corda)",
          "castanha-de-caju e água de coco",
          "banana-da-terra, caju, cajá, acerola, graviola, ciriguela, pinha, melão, mamão, manga",
          "abóbora (jerimum), quiabo, maxixe",
          "peixes acessíveis como tilápia, corvina ou sardinha",
        ],
      };
    case "NORTE_NORDESTE":
      return {
        regionLabel: "Brasil — Norte e Nordeste",
        guidance:
          "Baseie cerca de 75% do plano em alimentos cotidianos presentes em todo o Brasil (arroz, feijão, frango, carnes magras, ovos, peixes acessíveis, pães, aveia, frutas e hortaliças habituais) e integre de forma sutil e natural (~25%) alimentos acessíveis do cotidiano do Norte e Nordeste, sem forçar pratos típicos pesados nem mencionar a região de forma artificial ao paciente.",
        subtleRegionalExamples: [
          "tapioca e crepioca",
          "cuscuz de milho",
          "macaxeira (mandioca cozida), batata-doce, inhame ou cará",
          "feijão carioca, preto ou fradinho",
          "banana prata/da-terra, mamão, manga, melão, melancia, abacaxi, acerola, goiaba, caju, cajá, graviola ou açaí puro sem açúcar",
          "castanha-de-caju ou castanha-do-Brasil",
          "abóbora (jerimum), quiabo, maxixe, couve, alface, tomate, cenoura",
          "frango, ovos, carnes bovinas magras e peixes comuns como tilápia, corvina ou sardinha",
        ],
      };
    case "CENTRO_OESTE":
      return {
        regionLabel: "Brasil — Região Centro-Oeste",
        guidance:
          "Baseie cerca de 75%–80% do plano em alimentos cotidianos comuns em todo o Brasil e integre de forma natural alimentos habituais do Centro-Oeste (mandioca cozida, abóbora, quiabo, milho, frutas tropicais, carnes magras e peixes de água doce como pintado ou tilápia), sem caricaturas.",
        subtleRegionalExamples: [
          "mandioca cozida",
          "abóbora, quiabo, vagem",
          "goiaba, manga, cajá, acerola, banana, mamão",
          "pintado ou tilápia",
          "carnes bovinas magras, frango, ovos, queijo minas",
        ],
      };
    case "SUDESTE":
      return {
        regionLabel: "Brasil — Região Sudeste",
        guidance:
          "Baseie o plano em alimentos cotidianos amplamente encontrados em feiras e supermercados do Brasil e do Sudeste (arroz, feijão, frango, carnes magras, ovos, peixes comuns, pão, aveia, queijo minas/ricota/cottage, batata inglesa/doce/baroa, hortaliças e frutas da estação), sem alimentos exóticos ou atípicos.",
        subtleRegionalExamples: [
          "queijo minas frescal, ricota, requeijão",
          "batata-doce, batata inglesa, mandioquinha (batata-baroa), mandioca",
          "couve manteiga, brócolis, abobrinha, chuchu, alface, tomate, cenoura",
          "banana prata, maçã, laranja, mamão, mexerica, uva, morango, goiaba",
        ],
      };
    case "SUL":
      return {
        regionLabel: "Brasil — Região Sul",
        guidance:
          "Baseie cerca de 75%–80% do plano em alimentos cotidianos comuns em todo o Brasil e integre de forma natural opções habituais da Região Sul (maçã, uva, pêssego, caqui, bergamota/tangerina, polenta, batata, aipim, feijão preto, lentilha, lombo suíno/carnes magras, chá mate), sem caricaturas.",
        subtleRegionalExamples: [
          "maçã, uva, pêssego, caqui, tangerina/bergamota, morango",
          "aipim (mandioca), batata inglesa, batata-doce, polenta",
          "feijão preto, lentilha",
          "frango, carnes bovinas magras, lombo suíno, peixes comuns",
        ],
      };
    case "NACIONAL":
    default:
      return {
        regionLabel: "Brasil — Geral nacional",
        guidance:
          "Priorize exclusivamente alimentos cotidianos, acessíveis e facilmente encontrados em supermercados e feiras de todo o Brasil (arroz, feijão, frango, carnes magras, ovos, peixes comuns, pães, aveia, tapioca, cuscuz, tubérculos, frutas e hortaliças habituais). Evite ingredientes exóticos, raros ou atípicos.",
        subtleRegionalExamples: [
          "arroz, feijão, aveia, pão integral/francês, batata-doce, mandioca, tapioca, cuscuz",
          "peito de frango, patinho/acém/coxão mole, ovos, tilápia/merluza/sardinha",
          "iogurte natural, leite, queijo minas/ricota/cottage",
          "banana, maçã, mamão, laranja, manga, melancia, abacaxi, uva",
          "alface, tomate, cenoura, brócolis, abobrinha, abóbora, couve, pepino",
        ],
      };
  }
}
