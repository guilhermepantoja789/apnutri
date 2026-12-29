export const CLINICAL_QUESTIONNAIRE_KEYS = ["qrm", "dysbiosis", "bristol", "qfa"] as const;

export type ClinicalQuestionnaireKey = (typeof CLINICAL_QUESTIONNAIRE_KEYS)[number];

export type QuestionnaireQuestionInputType =
  | "likert_0_4"
  | "single_choice"
  | "bristol_scale"
  | "frequency"
  | "text"
  | "textarea"
  | "number"
  | "yesno";

export interface QuestionnaireOption {
  value: string;
  label: string;
  description?: string;
  points: number;
}

export interface QuestionnaireDomainSpec {
  id: string;
  label: string;
  description?: string;
  maxScore: number;
}

export interface QuestionnaireQuestionSpec {
  id: string;
  label: string;
  type: QuestionnaireQuestionInputType | string;
  domain?: string;
  domainLabel?: string;
  helperText?: string;
  required?: boolean;
  options?: QuestionnaireOption[];
  weight?: number;
}

export type QuestionnaireBandKey =
  | "low"
  | "mild"
  | "moderate"
  | "high"
  | "constipation"
  | "ideal"
  | "accelerated"
  | "inadequate"
  | "attention"
  | "good"
  | "excellent";

export type QuestionnaireTone = "emerald" | "sky" | "amber" | "rose";

export interface QuestionnaireBandSpec {
  key: QuestionnaireBandKey;
  label: string;
  clinicalSummary: string;
  patientSummary: string;
  tone: QuestionnaireTone;
  minScore: number;
  maxScore: number | null;
}

export interface QuestionnaireScoringConfig {
  templateKey: ClinicalQuestionnaireKey;
  version: number;
  maxScore: number;
  higherIsBetter: boolean;
  unitLabel: string;
  bands: QuestionnaireBandSpec[];
  domains: QuestionnaireDomainSpec[];
}

export interface ClinicalQuestionnaireTemplate {
  key: ClinicalQuestionnaireKey;
  shortName: string;
  title: string;
  description: string;
  category: string;
  estimatedMinutes: number;
  higherIsBetter: boolean;
  unitLabel: string;
  questions: QuestionnaireQuestionSpec[];
  scoringConfig: QuestionnaireScoringConfig;
}

export interface QuestionnaireDomainSubscore {
  domain: string;
  label: string;
  score: number;
  maxScore: number;
  percentage: number;
  answeredCount: number;
  totalCount: number;
}

export interface QuestionnaireScoreSummary {
  templateKey: ClinicalQuestionnaireKey;
  templateTitle: string;
  version: number;
  totalScore: number;
  maxScore: number;
  percentage: number;
  answeredCount: number;
  totalQuestions: number;
  unitLabel: string;
  higherIsBetter: boolean;
  classification: {
    band: QuestionnaireBandKey;
    label: string;
    tone: QuestionnaireTone;
    clinicalSummary: string;
    patientSummary: string;
  };
  subscores: QuestionnaireDomainSubscore[];
  computedAt: string;
  metadata?: {
    bristolType?: number | null;
    bristolFrequency?: string | null;
    contextScore?: number | null;
  };
}

export interface QuestionnaireResponsePoint {
  id: string;
  submittedAt: string | Date;
  scoreSummary: QuestionnaireScoreSummary;
}

export interface QuestionnaireEvolutionPoint {
  id: string;
  submittedAt: string;
  totalScore: number;
  maxScore: number;
  band: QuestionnaireBandKey;
  bandLabel: string;
  tone: QuestionnaireTone;
}

export interface QuestionnaireDomainDelta {
  domain: string;
  label: string;
  previousScore: number;
  latestScore: number;
  maxScore: number;
  delta: number;
}

export interface QuestionnaireEvolutionSummary {
  templateKey: ClinicalQuestionnaireKey | null;
  count: number;
  points: QuestionnaireEvolutionPoint[];
  firstScore: number | null;
  latestScore: number | null;
  previousScore: number | null;
  deltaFromFirst: number | null;
  deltaFromPrevious: number | null;
  trend: "improved" | "worsened" | "stable" | "insufficient";
  domainDeltas: QuestionnaireDomainDelta[];
}

export const QRM_LIKERT_OPTIONS: readonly QuestionnaireOption[] = [
  { value: "0", label: "0 — Nunca", description: "Nunca ou quase nunca ocorre", points: 0 },
  { value: "1", label: "1 — Ocasional leve", description: "Ocorre ocasionalmente, efeito leve", points: 1 },
  { value: "2", label: "2 — Ocasional intenso", description: "Ocorre ocasionalmente, efeito intenso", points: 2 },
  { value: "3", label: "3 — Frequente leve", description: "Ocorre com frequência, efeito leve", points: 3 },
  { value: "4", label: "4 — Frequente intenso", description: "Ocorre com frequência, efeito intenso", points: 4 },
];

export const BRISTOL_SCALE_OPTIONS: readonly QuestionnaireOption[] = [
  {
    value: "1",
    label: "Tipo 1",
    description: "Caroços duros e separados, como nozes (difíceis de evacuar)",
    points: 1,
  },
  {
    value: "2",
    label: "Tipo 2",
    description: "Em forma de salsicha, mas encaroçado / segmentado",
    points: 2,
  },
  {
    value: "3",
    label: "Tipo 3",
    description: "Em forma de salsicha, com rachaduras na superfície",
    points: 3,
  },
  {
    value: "4",
    label: "Tipo 4",
    description: "Como uma salsicha ou cobra, lisa e macia",
    points: 4,
  },
  {
    value: "5",
    label: "Tipo 5",
    description: "Pedaços macios com bordas bem definidas (fácil passagem)",
    points: 5,
  },
  {
    value: "6",
    label: "Tipo 6",
    description: "Pedaços fofos com bordas irregulares / consistência pastosa",
    points: 6,
  },
  {
    value: "7",
    label: "Tipo 7",
    description: "Totalmente líquido, sem pedaços sólidos",
    points: 7,
  },
];

const QFA_PROTECTIVE_OPTIONS: readonly QuestionnaireOption[] = [
  { value: "0", label: "Raramente / nunca", points: 0 },
  { value: "1", label: "1 a 2x por semana", points: 1 },
  { value: "2", label: "3 a 4x por semana", points: 2 },
  { value: "3", label: "1x ao dia", points: 3 },
  { value: "4", label: "2 ou mais vezes ao dia", points: 4 },
];

const QFA_LIMIT_OPTIONS: readonly QuestionnaireOption[] = [
  { value: "4", label: "Raramente / nunca", points: 4 },
  { value: "3", label: "1x por semana", points: 3 },
  { value: "2", label: "2 a 3x por semana", points: 2 },
  { value: "1", label: "4 a 5x por semana", points: 1 },
  { value: "0", label: "Todos os dias", points: 0 },
];

function makeQrmQuestion(
  id: string,
  domain: string,
  domainLabel: string,
  label: string,
): QuestionnaireQuestionSpec {
  return {
    id,
    label,
    type: "likert_0_4",
    domain,
    domainLabel,
    required: true,
    weight: 1,
    options: [...QRM_LIKERT_OPTIONS],
  };
}

const QRM_DOMAINS: QuestionnaireDomainSpec[] = [
  { id: "digestivo", label: "Trato Digestivo", description: "Sintomas gastrointestinais e digestivos", maxScore: 16 },
  { id: "energia", label: "Energia & Metabolismo", description: "Vitalidade, fadiga e oscilações metabólicas", maxScore: 16 },
  { id: "cabeca", label: "Cabeça & Vias Aéreas", description: "Cefaleia, congestão nasal e irritação ocular", maxScore: 16 },
  { id: "articulacoes", label: "Articulações & Músculos", description: "Dores articulares, rigidez e tensão muscular", maxScore: 16 },
  { id: "pele", label: "Pele, Cabelos & Unhas", description: "Manifestações cutâneas, acne e queda capilar", maxScore: 16 },
  { id: "mente_emocoes", label: "Mente, Sono & Emoções", description: "Foco, sono, ansiedade e humor", maxScore: 16 },
];

const QRM_TEMPLATE: ClinicalQuestionnaireTemplate = {
  key: "qrm",
  shortName: "QRM",
  title: "Questionário de Rastreamento Metabólico (QRM)",
  description:
    "Avalia a frequência e intensidade de sintomas sistêmicos nos últimos 30 dias em 6 domínios clínicos para apoiar a conduta nutricional.",
  category: "Rastreamento Clínico",
  estimatedMinutes: 4,
  higherIsBetter: false,
  unitLabel: "pts",
  questions: [
    makeQrmQuestion("qrm_dig_azia", "digestivo", "Trato Digestivo", "Azia, queimação ou refluxo após as refeições"),
    makeQrmQuestion("qrm_dig_distensao", "digestivo", "Trato Digestivo", "Distensão abdominal, gases excessivos ou estufamento"),
    makeQrmQuestion("qrm_dig_nausea", "digestivo", "Trato Digestivo", "Náuseas, má digestão ou sensação de estômago pesado"),
    makeQrmQuestion("qrm_dig_intestino", "digestivo", "Trato Digestivo", "Alteração do ritmo intestinal (constipação ou fezes amolecidas)"),

    makeQrmQuestion("qrm_ene_fadiga", "energia", "Energia & Metabolismo", "Fadiga, cansaço frequente ou queda de energia à tarde"),
    makeQrmQuestion("qrm_ene_sonolencia", "energia", "Energia & Metabolismo", "Sonolência acentuada após refeições ricas em carboidratos"),
    makeQrmQuestion("qrm_ene_peso", "energia", "Energia & Metabolismo", "Oscilações rápidas de peso ou retenção de líquidos"),
    makeQrmQuestion("qrm_ene_compulsao", "energia", "Energia & Metabolismo", "Desejo intenso por doces, massas ou estimulantes"),

    makeQrmQuestion("qrm_cab_cefaleia", "cabeca", "Cabeça & Vias Aéreas", "Dor de cabeça ou enxaqueca"),
    makeQrmQuestion("qrm_cab_congestao", "cabeca", "Cabeça & Vias Aéreas", "Congestão nasal, sinusite ou rinite frequente"),
    makeQrmQuestion("qrm_cab_olhos", "cabeca", "Cabeça & Vias Aéreas", "Olhos irritados, lacrimejantes ou olheiras acentuadas"),
    makeQrmQuestion("qrm_cab_tontura", "cabeca", "Cabeça & Vias Aéreas", "Tontura ou sensação de cabeça pesada"),

    makeQrmQuestion("qrm_art_dor", "articulacoes", "Articulações & Músculos", "Dores ou rigidez nas articulações"),
    makeQrmQuestion("qrm_art_muscular", "articulacoes", "Articulações & Músculos", "Dores musculares ou tensão crônica"),
    makeQrmQuestion("qrm_art_fraqueza", "articulacoes", "Articulações & Músculos", "Fraqueza muscular ou recuperação lenta após exercícios"),
    makeQrmQuestion("qrm_art_inchaco", "articulacoes", "Articulações & Músculos", "Inchaço em mãos, pés ou articulações"),

    makeQrmQuestion("qrm_pel_acne", "pele", "Pele, Cabelos & Unhas", "Acne, oleosidade excessiva ou lesões recorrentes"),
    makeQrmQuestion("qrm_pel_coceira", "pele", "Pele, Cabelos & Unhas", "Coceira, vermelhidão, urticária ou dermatite"),
    makeQrmQuestion("qrm_pel_queda", "pele", "Pele, Cabelos & Unhas", "Queda de cabelo acentuada ou unhas quebradiças"),
    makeQrmQuestion("qrm_pel_ressecamento", "pele", "Pele, Cabelos & Unhas", "Ressecamento excessivo da pele"),

    makeQrmQuestion("qrm_men_foco", "mente_emocoes", "Mente, Sono & Emoções", "Dificuldade de concentração, memória ou 'névoa mental'"),
    makeQrmQuestion("qrm_men_ansiedade", "mente_emocoes", "Mente, Sono & Emoções", "Ansiedade, irritabilidade ou oscilações de humor"),
    makeQrmQuestion("qrm_men_sono", "mente_emocoes", "Mente, Sono & Emoções", "Dificuldade para dormir ou sono não reparador"),
    makeQrmQuestion("qrm_men_desanimo", "mente_emocoes", "Mente, Sono & Emoções", "Desânimo ou queda de motivação sem causa aparente"),
  ],
  scoringConfig: {
    templateKey: "qrm",
    version: 1,
    maxScore: 96,
    higherIsBetter: false,
    unitLabel: "pts",
    domains: QRM_DOMAINS,
    bands: [
      {
        key: "low",
        label: "Baixa carga sintomática",
        clinicalSummary: "Escore total entre 0 e 20 pontos: baixa carga de sintomas sistêmicos e boa tolerância metabólica.",
        patientSummary: "Obrigado por preencher! Suas respostas foram registradas e serão avaliadas na consulta.",
        tone: "emerald",
        minScore: 0,
        maxScore: 20,
      },
      {
        key: "mild",
        label: "Carga sintomática leve",
        clinicalSummary: "Escore total entre 21 e 40 pontos: sinais iniciais de sobrecarga metabólica/inflamatória; observar domínios predominantes.",
        patientSummary: "Suas respostas foram registradas com sucesso. Vamos conversar sobre seus sinais e rotina na consulta.",
        tone: "sky",
        minScore: 21,
        maxScore: 40,
      },
      {
        key: "moderate",
        label: "Carga sintomática moderada",
        clinicalSummary: "Escore total entre 41 e 70 pontos: probabilidade moderada de hipersensibilidades alimentares ou sobrecarga inflamatória.",
        patientSummary: "Suas respostas foram registradas com sucesso e vão ajudar a personalizar ainda mais o seu plano nutricional.",
        tone: "amber",
        minScore: 41,
        maxScore: 70,
      },
      {
        key: "high",
        label: "Alta carga sintomática",
        clinicalSummary: "Escore total a partir de 71 pontos: alta carga sintomática sistêmica; priorizar investigação nutricional e modulação anti-inflamatória.",
        patientSummary: "Suas respostas foram registradas com sucesso e serão analisadas com atenção na sua consulta.",
        tone: "rose",
        minScore: 71,
        maxScore: null,
      },
    ],
  },
};

const DYSBIOSIS_DOMAINS: QuestionnaireDomainSpec[] = [
  { id: "medicamentos", label: "Medicamentos & Antibióticos", maxScore: 6 },
  { id: "habito_intestinal", label: "Hábito Intestinal", maxScore: 6 },
  { id: "sintomas_digestivos", label: "Sintomas Digestivos", maxScore: 6 },
  { id: "alimentacao_fibras", label: "Dieta, Açúcar & Fibras", maxScore: 6 },
  { id: "estresse_sono", label: "Estresse & Sono", maxScore: 6 },
];

const DYSBIOSIS_TEMPLATE: ClinicalQuestionnaireTemplate = {
  key: "dysbiosis",
  shortName: "Disbiose",
  title: "Avaliação de Risco de Disbiose Intestinal",
  description:
    "Mapeia fatores de risco relacionados à microbiota intestinal (antibióticos, hábito evacuatório, gases/distensão, dieta, estresse e sono).",
  category: "Saúde Intestinal",
  estimatedMinutes: 3,
  higherIsBetter: false,
  unitLabel: "pts",
  questions: [
    {
      id: "dys_antibiotico",
      label: "Uso de antibióticos nos últimos 12 meses",
      type: "single_choice",
      domain: "medicamentos",
      domainLabel: "Medicamentos & Antibióticos",
      required: true,
      options: [
        { value: "0", label: "Nenhum uso nos últimos 12 meses", points: 0 },
        { value: "1", label: "1 ciclo curto (até 7 dias)", points: 1 },
        { value: "2", label: "2 ciclos no último ano", points: 2 },
        { value: "3", label: "3 ou mais ciclos ou uso prolongado", points: 3 },
      ],
    },
    {
      id: "dys_ibp_aine",
      label: "Uso de protetores gástricos (omeprazol/IBPs) ou anti-inflamatórios",
      type: "single_choice",
      domain: "medicamentos",
      domainLabel: "Medicamentos & Antibióticos",
      required: true,
      options: [
        { value: "0", label: "Não utilizo", points: 0 },
        { value: "1", label: "Uso esporádico (poucas vezes ao ano)", points: 1 },
        { value: "2", label: "Uso semanal ou frequente", points: 2 },
        { value: "3", label: "Uso contínuo / diário", points: 3 },
      ],
    },
    {
      id: "dys_frequencia",
      label: "Frequência habitual de evacuações",
      type: "single_choice",
      domain: "habito_intestinal",
      domainLabel: "Hábito Intestinal",
      required: true,
      options: [
        { value: "0", label: "Diária e regular (1 a 2x ao dia)", points: 0 },
        { value: "1", label: "4 a 5 vezes por semana", points: 1 },
        { value: "2", label: "Menos de 3x por semana ou mais de 3x ao dia", points: 2 },
        { value: "3", label: "Irregularidade acentuada com alternância frequente", points: 3 },
      ],
    },
    {
      id: "dys_consistencia",
      label: "Padrão habitual da consistência das fezes",
      type: "single_choice",
      domain: "habito_intestinal",
      domainLabel: "Hábito Intestinal",
      required: true,
      options: [
        { value: "0", label: "Bem formadas, macias e sem esforço", points: 0 },
        { value: "1", label: "Ocasionalmente ressecadas ou amolecidas", points: 1 },
        { value: "2", label: "Frequentemente ressecadas ou pastosas", points: 2 },
        { value: "3", label: "Constipação intensa ou diarreia recorrente", points: 3 },
      ],
    },
    {
      id: "dys_gases",
      label: "Distensão abdominal, gases com odor forte ou cólicas",
      type: "single_choice",
      domain: "sintomas_digestivos",
      domainLabel: "Sintomas Digestivos",
      required: true,
      options: [
        { value: "0", label: "Raramente ou nunca", points: 0 },
        { value: "1", label: "1 a 2 vezes por semana", points: 1 },
        { value: "2", label: "3 a 5 vezes por semana", points: 2 },
        { value: "3", label: "Diariamente, com desconforto perceptível", points: 3 },
      ],
    },
    {
      id: "dys_intolerancia",
      label: "Desconforto após laticínios, trigo/glúten, feijões ou fermentáveis",
      type: "single_choice",
      domain: "sintomas_digestivos",
      domainLabel: "Sintomas Digestivos",
      required: true,
      options: [
        { value: "0", label: "Não percebo desconforto", points: 0 },
        { value: "1", label: "Leve e ocasional com 1 alimento", points: 1 },
        { value: "2", label: "Moderado com mais de um alimento", points: 2 },
        { value: "3", label: "Frequente e intenso com diversos alimentos", points: 3 },
      ],
    },
    {
      id: "dys_acucar_ultra",
      label: "Consumo de açúcares adicionados, adoçantes artificiais ou ultraprocessados",
      type: "single_choice",
      domain: "alimentacao_fibras",
      domainLabel: "Dieta, Açúcar & Fibras",
      required: true,
      options: [
        { value: "0", label: "Raro (menos de 1x por semana)", points: 0 },
        { value: "1", label: "1 a 2 vezes por semana", points: 1 },
        { value: "2", label: "3 a 5 vezes por semana", points: 2 },
        { value: "3", label: "Consumo diário", points: 3 },
      ],
    },
    {
      id: "dys_fibras",
      label: "Consumo diário de hortaliças, frutas, sementes e alimentos fermentados",
      type: "single_choice",
      domain: "alimentacao_fibras",
      domainLabel: "Dieta, Açúcar & Fibras",
      required: true,
      options: [
        { value: "0", label: "Elevado e variado todos os dias", points: 0 },
        { value: "1", label: "Moderado na maior parte da semana", points: 1 },
        { value: "2", label: "Baixo na maioria dos dias", points: 2 },
        { value: "3", label: "Muito baixo ou quase ausente", points: 3 },
      ],
    },
    {
      id: "dys_estresse",
      label: "Nível de estresse diário e impacto percebido na digestão",
      type: "single_choice",
      domain: "estresse_sono",
      domainLabel: "Estresse & Sono",
      required: true,
      options: [
        { value: "0", label: "Baixo e bem gerenciado", points: 0 },
        { value: "1", label: "Leve, sem reflexo digestivo frequente", points: 1 },
        { value: "2", label: "Moderado, com reflexo ocasional no intestino", points: 2 },
        { value: "3", label: "Elevado e constante, afetando o intestino", points: 3 },
      ],
    },
    {
      id: "dys_sono",
      label: "Qualidade do sono e ingestão diária de água",
      type: "single_choice",
      domain: "estresse_sono",
      domainLabel: "Estresse & Sono",
      required: true,
      options: [
        { value: "0", label: "Sono reparador e boa hidratação", points: 0 },
        { value: "1", label: "Pequenas oscilações durante a semana", points: 1 },
        { value: "2", label: "Sono irregular ou baixa ingestão hídrica", points: 2 },
        { value: "3", label: "Privação frequente de sono e pouca água", points: 3 },
      ],
    },
  ],
  scoringConfig: {
    templateKey: "dysbiosis",
    version: 1,
    maxScore: 30,
    higherIsBetter: false,
    unitLabel: "pts",
    domains: DYSBIOSIS_DOMAINS,
    bands: [
      {
        key: "low",
        label: "Baixo Risco",
        clinicalSummary: "Escore de 0 a 10 pontos: baixo risco de disbiose intestinal; manter suporte de fibras e diversidade alimentar.",
        patientSummary: "Suas respostas sobre rotina intestinal e hábitos foram registradas com sucesso.",
        tone: "emerald",
        minScore: 0,
        maxScore: 10,
      },
      {
        key: "moderate",
        label: "Risco Moderado",
        clinicalSummary: "Escore de 11 a 20 pontos: risco moderado de disbiose intestinal; avaliar modulação de fibras, hidratação e gatilhos alimentares.",
        patientSummary: "Suas respostas foram enviadas! Vamos revisar seus hábitos digestivos e rotina na consulta.",
        tone: "amber",
        minScore: 11,
        maxScore: 20,
      },
      {
        key: "high",
        label: "Alto Risco",
        clinicalSummary: "Escore de 21 a 30 pontos: alto risco de disbiose intestinal; considerar estratégia estruturada de modulação intestinal.",
        patientSummary: "Suas respostas foram registradas com carinho e vão guiar o cuidado personalizado na sua consulta.",
        tone: "rose",
        minScore: 21,
        maxScore: null,
      },
    ],
  },
};

const BRISTOL_DOMAINS: QuestionnaireDomainSpec[] = [
  { id: "consistencia", label: "Tipo na Escala de Bristol", maxScore: 7 },
  { id: "contexto_evacuatorio", label: "Esforço & Conforto Evacuatório", maxScore: 6 },
];

const BRISTOL_TEMPLATE: ClinicalQuestionnaireTemplate = {
  key: "bristol",
  shortName: "Bristol",
  title: "Escala de Consistência Fecal de Bristol",
  description:
    "Identifica o padrão de trânsito intestinal (Tipos 1 a 7) acompanhado de frequência, esforço evacuatório e conforto abdominal.",
  category: "Saúde Intestinal",
  estimatedMinutes: 2,
  higherIsBetter: false,
  unitLabel: "Tipo",
  questions: [
    {
      id: "bristol_tipo",
      label: "Qual imagem/descrição melhor representa o padrão mais frequente das suas fezes na última semana?",
      helperText: "Selecione o tipo predominante de 1 a 7.",
      type: "bristol_scale",
      domain: "consistencia",
      domainLabel: "Tipo na Escala de Bristol",
      required: true,
      options: [...BRISTOL_SCALE_OPTIONS],
    },
    {
      id: "bristol_frequencia",
      label: "Com que frequência você costuma evacuar?",
      type: "single_choice",
      domain: "contexto_evacuatorio",
      domainLabel: "Esforço & Conforto Evacuatório",
      required: true,
      options: [
        { value: "menos_3_semana", label: "Menos de 3 vezes por semana", points: 0 },
        { value: "3_a_6_semana", label: "3 a 6 vezes por semana", points: 0 },
        { value: "1_a_2_dia", label: "1 a 2 vezes por dia", points: 0 },
        { value: "mais_3_dia", label: "3 ou mais vezes por dia", points: 0 },
      ],
    },
    {
      id: "bristol_esforco",
      label: "Você sente esforço excessivo ou sensação de esvaziamento incompleto?",
      type: "single_choice",
      domain: "contexto_evacuatorio",
      domainLabel: "Esforço & Conforto Evacuatório",
      required: true,
      options: [
        { value: "0", label: "Nenhum esforço, evacuação tranquila", points: 0 },
        { value: "1", label: "Esforço leve ocasional", points: 1 },
        { value: "2", label: "Esforço frequente ou sensação incompleta", points: 2 },
        { value: "3", label: "Esforço intenso ou desconforto frequente", points: 3 },
      ],
    },
    {
      id: "bristol_conforto",
      label: "Como fica seu conforto abdominal após evacuar?",
      type: "single_choice",
      domain: "contexto_evacuatorio",
      domainLabel: "Esforço & Conforto Evacuatório",
      required: true,
      options: [
        { value: "0", label: "Alívio completo e conforto", points: 0 },
        { value: "1", label: "Leve desconforto ocasional", points: 1 },
        { value: "2", label: "Sensação de peso, gases ou urgência ocasional", points: 2 },
        { value: "3", label: "Cólicas ou urgência evacuatória frequente", points: 3 },
      ],
    },
  ],
  scoringConfig: {
    templateKey: "bristol",
    version: 1,
    maxScore: 7,
    higherIsBetter: false,
    unitLabel: "Tipo",
    domains: BRISTOL_DOMAINS,
    bands: [
      {
        key: "constipation",
        label: "Constipação (Tipos 1–2)",
        clinicalSummary: "Trânsito intestinal lento (Tipos 1–2): reforçar hidratação, fibras solúveis/insolúveis e rotina evacuatória.",
        patientSummary: "Registro da escala de Bristol concluído! Sua nutricionista usará esse dado para ajustar fibras e hidratação.",
        tone: "amber",
        minScore: 1,
        maxScore: 2,
      },
      {
        key: "ideal",
        label: "Padrão Ideal (Tipos 3–4)",
        clinicalSummary: "Consistência fisiológica ideal (Tipos 3–4): padrão compatível com trânsito intestinal equilibrado.",
        patientSummary: "Registro da escala de Bristol concluído! Suas respostas foram enviadas para o seu prontuário.",
        tone: "emerald",
        minScore: 3,
        maxScore: 4,
      },
      {
        key: "accelerated",
        label: "Trânsito Acelerado (Tipos 5–7)",
        clinicalSummary: "Trânsito intestinal acelerado / tendência diarreica (Tipos 5–7): investigar gatilhos fermentáveis, absorção e hidratação.",
        patientSummary: "Registro da escala de Bristol concluído! Vamos avaliar sua rotina intestinal com atenção na consulta.",
        tone: "rose",
        minScore: 5,
        maxScore: 7,
      },
    ],
  },
};

const QFA_DOMAINS: QuestionnaireDomainSpec[] = [
  { id: "frutas_hortalicas", label: "Frutas & Hortaliças", maxScore: 4 },
  { id: "cereais_leguminosas", label: "Cereais Integrais & Leguminosas", maxScore: 4 },
  { id: "proteinas", label: "Fontes Proteicas", maxScore: 4 },
  { id: "lacteos", label: "Lácteos & Fermentados", maxScore: 4 },
  { id: "ultraprocessados", label: "Controle de Ultraprocessados", maxScore: 4 },
  { id: "acucares_bebidas", label: "Controle de Açúcares & Bebidas", maxScore: 4 },
  { id: "hidratacao_fibras", label: "Hidratação & Fibras", maxScore: 4 },
];

const QFA_TEMPLATE: ClinicalQuestionnaireTemplate = {
  key: "qfa",
  shortName: "QFA",
  title: "Questionário de Frequência Alimentar (QFA) Simplificado",
  description:
    "Mapeia a frequência semanal de consumo nos principais grupos alimentares para sintetizar a qualidade global da dieta.",
  category: "Consumo Alimentar",
  estimatedMinutes: 3,
  higherIsBetter: true,
  unitLabel: "pts",
  questions: [
    {
      id: "qfa_frutas_hortalicas",
      label: "Com que frequência você consome frutas, verduras e legumes frescos?",
      type: "frequency",
      domain: "frutas_hortalicas",
      domainLabel: "Frutas & Hortaliças",
      required: true,
      options: [...QFA_PROTECTIVE_OPTIONS],
    },
    {
      id: "qfa_cereais_leguminosas",
      label: "Com que frequência você consome cereais integrais (aveia, arroz integral) e leguminosas (feijão, lentilha, grão-de-bico)?",
      type: "frequency",
      domain: "cereais_leguminosas",
      domainLabel: "Cereais Integrais & Leguminosas",
      required: true,
      options: [...QFA_PROTECTIVE_OPTIONS],
    },
    {
      id: "qfa_proteinas",
      label: "Com que frequência você inclui fontes proteicas de qualidade (ovos, peixes, aves, carnes magras ou tofu)?",
      type: "frequency",
      domain: "proteinas",
      domainLabel: "Fontes Proteicas",
      required: true,
      options: [...QFA_PROTECTIVE_OPTIONS],
    },
    {
      id: "qfa_lacteos",
      label: "Com que frequência você consome lácteos naturais, iogurtes fermentados ou bebidas vegetais fortificadas?",
      type: "frequency",
      domain: "lacteos",
      domainLabel: "Lácteos & Fermentados",
      required: true,
      options: [...QFA_PROTECTIVE_OPTIONS],
    },
    {
      id: "qfa_ultraprocessados",
      label: "Com que frequência você consome alimentos ultraprocessados (embutidos, salgadinhos, fast-food, pratos congelados prontos)?",
      helperText: "Quanto menor a frequência, maior a pontuação de qualidade alimentar.",
      type: "frequency",
      domain: "ultraprocessados",
      domainLabel: "Controle de Ultraprocessados",
      required: true,
      options: [...QFA_LIMIT_OPTIONS],
    },
    {
      id: "qfa_acucares_bebidas",
      label: "Com que frequência você consome doces, açúcares adicionados, refrigerantes ou bebidas açucaradas?",
      helperText: "Quanto menor a frequência, maior a pontuação de qualidade alimentar.",
      type: "frequency",
      domain: "acucares_bebidas",
      domainLabel: "Controle de Açúcares & Bebidas",
      required: true,
      options: [...QFA_LIMIT_OPTIONS],
    },
    {
      id: "qfa_hidratacao_fibras",
      label: "Com que frequência você atinge boa hidratação (≥ 2 L de água/dia) e inclui sementes/oleaginosas (chia, linhaça, castanhas)?",
      type: "frequency",
      domain: "hidratacao_fibras",
      domainLabel: "Hidratação & Fibras",
      required: true,
      options: [...QFA_PROTECTIVE_OPTIONS],
    },
  ],
  scoringConfig: {
    templateKey: "qfa",
    version: 1,
    maxScore: 28,
    higherIsBetter: true,
    unitLabel: "pts",
    domains: QFA_DOMAINS,
    bands: [
      {
        key: "inadequate",
        label: "Padrão Alimentar a Reestruturar",
        clinicalSummary: "Escore de 0 a 10 pontos: baixa densidade nutricional e/ou alta exposição a ultraprocessados e açúcares.",
        patientSummary: "Obrigado por compartilhar sua rotina alimentar! Vamos construir ajustes práticos e possíveis para o seu dia a dia.",
        tone: "rose",
        minScore: 0,
        maxScore: 10,
      },
      {
        key: "attention",
        label: "Qualidade Alimentar Regular",
        clinicalSummary: "Escore de 11 a 17 pontos: padrão intermediário com oportunidades claras em fibras, vegetais ou redução de ultraprocessados.",
        patientSummary: "Suas respostas sobre frequência alimentar foram salvas e vão nos ajudar a personalizar o seu cardápio.",
        tone: "amber",
        minScore: 11,
        maxScore: 17,
      },
      {
        key: "good",
        label: "Boa Qualidade Alimentar",
        clinicalSummary: "Escore de 18 a 22 pontos: boa base alimentar, com espaço para refinamento em grupos específicos.",
        patientSummary: "Suas respostas foram registradas! Sua rotina já tem ótimos pontos de partida para trabalharmos na consulta.",
        tone: "sky",
        minScore: 18,
        maxScore: 22,
      },
      {
        key: "excellent",
        label: "Excelente Qualidade Alimentar",
        clinicalSummary: "Escore de 23 a 28 pontos: padrão alimentar consistente, rico em alimentos in natura e baixa carga de ultraprocessados.",
        patientSummary: "Suas respostas foram registradas com sucesso! Continuaremos evoluindo sua alimentação conforme seus objetivos.",
        tone: "emerald",
        minScore: 23,
        maxScore: null,
      },
    ],
  },
};

export const CLINICAL_QUESTIONNAIRE_LIBRARY: readonly ClinicalQuestionnaireTemplate[] = [
  QRM_TEMPLATE,
  DYSBIOSIS_TEMPLATE,
  BRISTOL_TEMPLATE,
  QFA_TEMPLATE,
];

export function isClinicalQuestionnaireKey(key: unknown): key is ClinicalQuestionnaireKey {
  return (
    typeof key === "string" &&
    (CLINICAL_QUESTIONNAIRE_KEYS as readonly string[]).includes(key)
  );
}

export function getClinicalQuestionnaireTemplate(
  key: string | null | undefined,
): ClinicalQuestionnaireTemplate | undefined {
  if (!key) return undefined;
  return CLINICAL_QUESTIONNAIRE_LIBRARY.find((tpl) => tpl.key === key);
}

function parseNumericAnswer(raw: unknown): number | null {
  if (typeof raw === "number" && Number.isFinite(raw)) return raw;
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    const direct = Number(trimmed.replace(",", "."));
    if (Number.isFinite(direct)) return direct;
    const match = trimmed.match(/\d+/);
    if (match) {
      const parsed = Number(match[0]);
      if (Number.isFinite(parsed)) return parsed;
    }
  }
  return null;
}

function resolveQuestionPoints(
  question: QuestionnaireQuestionSpec,
  rawAnswer: unknown,
): { answered: boolean; points: number } {
  if (rawAnswer === undefined || rawAnswer === null || rawAnswer === "") {
    return { answered: false, points: 0 };
  }

  const normalizedStr = String(rawAnswer).trim();
  if (!normalizedStr) return { answered: false, points: 0 };

  const weight = typeof question.weight === "number" && Number.isFinite(question.weight) ? question.weight : 1;

  if (Array.isArray(question.options) && question.options.length > 0) {
    const matched = question.options.find(
      (opt) =>
        opt.value === normalizedStr ||
        opt.label.toLowerCase() === normalizedStr.toLowerCase(),
    );
    if (matched) {
      return { answered: true, points: matched.points * weight };
    }
  }

  const numeric = parseNumericAnswer(rawAnswer);
  if (numeric === null) {
    return { answered: true, points: 0 };
  }

  if (question.type === "likert_0_4") {
    const clamped = Math.max(0, Math.min(4, Math.round(numeric)));
    return { answered: true, points: clamped * weight };
  }

  if (question.type === "bristol_scale") {
    const clamped = Math.max(1, Math.min(7, Math.round(numeric)));
    return { answered: true, points: clamped };
  }

  const maxOpt =
    Array.isArray(question.options) && question.options.length > 0
      ? Math.max(...question.options.map((o) => o.points))
      : 4;
  const clamped = Math.max(0, Math.min(maxOpt, Math.round(numeric)));
  return { answered: true, points: clamped * weight };
}

function selectClassificationBand(
  score: number,
  bands: QuestionnaireBandSpec[],
): QuestionnaireBandSpec {
  for (const band of bands) {
    const meetsMin = score >= band.minScore;
    const meetsMax = band.maxScore === null || score <= band.maxScore;
    if (meetsMin && meetsMax) {
      return band;
    }
  }
  if (score < bands[0].minScore) return bands[0];
  return bands[bands.length - 1];
}

export function scoreClinicalQuestionnaire(
  templateKey: string,
  answers: Record<string, unknown>,
  scoringConfig?: Partial<QuestionnaireScoringConfig> | null,
): QuestionnaireScoreSummary {
  const template = getClinicalQuestionnaireTemplate(templateKey);
  if (!template) {
    throw new Error(`Template clínico desconhecido: ${templateKey}`);
  }

  const effectiveConfig: QuestionnaireScoringConfig = {
    ...template.scoringConfig,
    ...(scoringConfig || {}),
    bands:
      Array.isArray(scoringConfig?.bands) && scoringConfig.bands.length > 0
        ? scoringConfig.bands
        : template.scoringConfig.bands,
    domains:
      Array.isArray(scoringConfig?.domains) && scoringConfig.domains.length > 0
        ? scoringConfig.domains
        : template.scoringConfig.domains,
  };

  const domainBuckets = new Map<
    string,
    { label: string; score: number; maxScore: number; answeredCount: number; totalCount: number }
  >();

  for (const dom of effectiveConfig.domains) {
    domainBuckets.set(dom.id, {
      label: dom.label,
      score: 0,
      maxScore: dom.maxScore,
      answeredCount: 0,
      totalCount: 0,
    });
  }

  let totalScore = 0;
  let answeredCount = 0;
  let bristolType: number | null = null;
  let bristolFrequency: string | null = null;
  let contextScore = 0;

  for (const question of template.questions) {
    const rawValue = answers[question.id];
    const domainId = question.domain || "geral";
    const bucket = domainBuckets.get(domainId) || {
      label: question.domainLabel || domainId,
      score: 0,
      maxScore: 0,
      answeredCount: 0,
      totalCount: 0,
    };
    bucket.totalCount += 1;

    if (template.key === "bristol" && question.id === "bristol_frequencia") {
      if (rawValue !== undefined && rawValue !== null && String(rawValue).trim() !== "") {
        bristolFrequency = String(rawValue).trim();
        answeredCount += 1;
        bucket.answeredCount += 1;
      }
      domainBuckets.set(domainId, bucket);
      continue;
    }

    const { answered, points } = resolveQuestionPoints(question, rawValue);
    if (answered) {
      answeredCount += 1;
      bucket.answeredCount += 1;
      bucket.score += points;

      if (template.key === "bristol") {
        if (question.id === "bristol_tipo") {
          bristolType = points;
          totalScore = points;
        } else {
          contextScore += points;
        }
      } else {
        totalScore += points;
      }
    }

    domainBuckets.set(domainId, bucket);
  }

  if (template.key === "bristol") {
    // Default safely to Tipo 4 only if unprovided when computing band; otherwise use exact selected type (1..7)
    const effectiveType = bristolType !== null ? Math.max(1, Math.min(7, bristolType)) : 4;
    totalScore = bristolType !== null ? effectiveType : 0;
    const band = selectClassificationBand(effectiveType, effectiveConfig.bands);
    const subscores: QuestionnaireDomainSubscore[] = Array.from(domainBuckets.entries()).map(
      ([domain, b]) => ({
        domain,
        label: b.label,
        score: b.score,
        maxScore: b.maxScore,
        percentage: b.maxScore > 0 ? Math.round((b.score / b.maxScore) * 100) : 0,
        answeredCount: b.answeredCount,
        totalCount: b.totalCount,
      }),
    );

    return {
      templateKey: template.key,
      templateTitle: template.title,
      version: effectiveConfig.version,
      totalScore,
      maxScore: effectiveConfig.maxScore,
      percentage: Math.round((totalScore / effectiveConfig.maxScore) * 100),
      answeredCount,
      totalQuestions: template.questions.length,
      unitLabel: effectiveConfig.unitLabel,
      higherIsBetter: effectiveConfig.higherIsBetter,
      classification: {
        band: band.key,
        label: band.label,
        tone: band.tone,
        clinicalSummary: band.clinicalSummary,
        patientSummary: band.patientSummary,
      },
      subscores,
      computedAt: new Date().toISOString(),
      metadata: {
        bristolType,
        bristolFrequency,
        contextScore,
      },
    };
  }

  const band = selectClassificationBand(totalScore, effectiveConfig.bands);
  const subscores: QuestionnaireDomainSubscore[] = Array.from(domainBuckets.entries()).map(
    ([domain, b]) => ({
      domain,
      label: b.label,
      score: b.score,
      maxScore: b.maxScore,
      percentage: b.maxScore > 0 ? Math.round((b.score / b.maxScore) * 100) : 0,
      answeredCount: b.answeredCount,
      totalCount: b.totalCount,
    }),
  );

  return {
    templateKey: template.key,
    templateTitle: template.title,
    version: effectiveConfig.version,
    totalScore,
    maxScore: effectiveConfig.maxScore,
    percentage: effectiveConfig.maxScore > 0 ? Math.round((totalScore / effectiveConfig.maxScore) * 100) : 0,
    answeredCount,
    totalQuestions: template.questions.length,
    unitLabel: effectiveConfig.unitLabel,
    higherIsBetter: effectiveConfig.higherIsBetter,
    classification: {
      band: band.key,
      label: band.label,
      tone: band.tone,
      clinicalSummary: band.clinicalSummary,
      patientSummary: band.patientSummary,
    },
    subscores,
    computedAt: new Date().toISOString(),
  };
}

function bristolDistanceToIdeal(typeValue: number): number {
  if (typeValue >= 3 && typeValue <= 4) return 0;
  return Math.min(Math.abs(typeValue - 3), Math.abs(typeValue - 4));
}

export function compareQuestionnaireScores(
  responses: readonly QuestionnaireResponsePoint[],
): QuestionnaireEvolutionSummary {
  if (!responses || responses.length === 0) {
    return {
      templateKey: null,
      count: 0,
      points: [],
      firstScore: null,
      latestScore: null,
      previousScore: null,
      deltaFromFirst: null,
      deltaFromPrevious: null,
      trend: "insufficient",
      domainDeltas: [],
    };
  }

  const sorted = [...responses].sort((a, b) => {
    const ta = a.submittedAt instanceof Date ? a.submittedAt.getTime() : new Date(a.submittedAt).getTime();
    const tb = b.submittedAt instanceof Date ? b.submittedAt.getTime() : new Date(b.submittedAt).getTime();
    return ta - tb;
  });

  const points: QuestionnaireEvolutionPoint[] = sorted.map((item) => ({
    id: item.id,
    submittedAt:
      item.submittedAt instanceof Date
        ? item.submittedAt.toISOString()
        : new Date(item.submittedAt).toISOString(),
    totalScore: item.scoreSummary.totalScore,
    maxScore: item.scoreSummary.maxScore,
    band: item.scoreSummary.classification.band,
    bandLabel: item.scoreSummary.classification.label,
    tone: item.scoreSummary.classification.tone,
  }));

  const first = sorted[0];
  const latest = sorted[sorted.length - 1];
  const previous = sorted.length >= 2 ? sorted[sorted.length - 2] : null;
  const templateKey = latest.scoreSummary.templateKey;

  if (!previous) {
    return {
      templateKey,
      count: sorted.length,
      points,
      firstScore: first.scoreSummary.totalScore,
      latestScore: latest.scoreSummary.totalScore,
      previousScore: null,
      deltaFromFirst: null,
      deltaFromPrevious: null,
      trend: "insufficient",
      domainDeltas: [],
    };
  }

  const deltaFromFirst = latest.scoreSummary.totalScore - first.scoreSummary.totalScore;
  const deltaFromPrevious = latest.scoreSummary.totalScore - previous.scoreSummary.totalScore;

  let trend: QuestionnaireEvolutionSummary["trend"] = "stable";
  if (templateKey === "bristol") {
    const prevDist = bristolDistanceToIdeal(previous.scoreSummary.totalScore);
    const latestDist = bristolDistanceToIdeal(latest.scoreSummary.totalScore);
    if (latestDist < prevDist) trend = "improved";
    else if (latestDist > prevDist) trend = "worsened";
    else trend = "stable";
  } else if (latest.scoreSummary.higherIsBetter) {
    if (deltaFromPrevious > 0) trend = "improved";
    else if (deltaFromPrevious < 0) trend = "worsened";
    else trend = "stable";
  } else {
    if (deltaFromPrevious < 0) trend = "improved";
    else if (deltaFromPrevious > 0) trend = "worsened";
    else trend = "stable";
  }

  const prevDomainMap = new Map(
    previous.scoreSummary.subscores.map((s) => [s.domain, s]),
  );
  const domainDeltas: QuestionnaireDomainDelta[] = latest.scoreSummary.subscores.map((sub) => {
    const prev = prevDomainMap.get(sub.domain);
    const previousScore = prev ? prev.score : 0;
    return {
      domain: sub.domain,
      label: sub.label,
      previousScore,
      latestScore: sub.score,
      maxScore: sub.maxScore,
      delta: sub.score - previousScore,
    };
  });

  return {
    templateKey,
    count: sorted.length,
    points,
    firstScore: first.scoreSummary.totalScore,
    latestScore: latest.scoreSummary.totalScore,
    previousScore: previous.scoreSummary.totalScore,
    deltaFromFirst,
    deltaFromPrevious,
    trend,
    domainDeltas,
  };
}
