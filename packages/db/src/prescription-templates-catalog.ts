import type { PrismaClient } from "@prisma/client";

export interface CompoundedActiveSeed {
  substance: string;
  dose: string;
}

export interface CompoundedCompositionSeed {
  actives: CompoundedActiveSeed[];
  pharmaceuticalForm?: string;
  excipient?: string;
}

export interface PrescriptionTemplateItemSeed {
  type: "SUPPLEMENT" | "COMPOUNDED" | "PHYTOTHERAPIC" | "OTHER";
  name: string;
  composition?: CompoundedCompositionSeed | null;
  dose?: string | null;
  posology: string;
  timingLabel?: string | null;
  route?: string | null;
  quantityLabel?: string | null;
  duration?: string | null;
  suggestedBrand?: string | null;
  notes?: string | null;
}

export interface SeedPrescriptionTemplateInput {
  slug: string;
  title: string;
  clinicalGoal: string;
  description: string;
  generalNotes: string;
  items: PrescriptionTemplateItemSeed[];
}

/**
 * Curated initial library of nutritional prescription templates & compounded formulas.
 * Seeded idempotently without overwriting edits made by the nutritionist.
 */
export const DEFAULT_PRESCRIPTION_TEMPLATES: readonly SeedPrescriptionTemplateInput[] = [
  {
    slug: "suporte-imunologico",
    title: "Protocolo Suporte Imunológico",
    clinicalGoal: "Suporte Imunológico",
    description:
      "Combinação de micronutrientes antioxidantes manipulados e Vitamina D3 para suporte à imunidade inata e adaptativa.",
    generalNotes:
      "Manter boa hidratação (mín. 35 mL/kg/dia) e ingerir a Vitamina D3 junto a uma refeição contendo fonte de gorduras saudáveis para melhor absorção.",
    items: [
      {
        type: "COMPOUNDED",
        name: "Fórmula Antioxidante & Imunidade",
        composition: {
          actives: [
            { substance: "Vitamina C (Ácido Ascórbico revestido)", dose: "500 mg" },
            { substance: "Zinco Bisglicinato (elementar)", dose: "15 mg" },
            { substance: "Selênio Quelato (Selenometionina)", dose: "100 mcg" },
            { substance: "Extrato seco de Própolis Verde", dose: "200 mg" },
          ],
          pharmaceuticalForm: "Cápsulas vegetais",
          excipient: "Excipiente livre de glúten e lactose q.s.p. 1 dose",
        },
        dose: "1 dose",
        posology: "Tomar 1 dose (2 cápsulas) ao dia após o café da manhã.",
        timingLabel: "Café da manhã",
        route: "Oral",
        quantityLabel: "Manipular 60 doses",
        duration: "60 dias",
        notes: "Ajustar dosagem caso haja suplementação paralela de zinco.",
      },
      {
        type: "SUPPLEMENT",
        name: "Vitamina D3 (Colecalciferol) 2.000 UI",
        dose: "2.000 UI (1 cápsula ou 1 gota)",
        posology: "Ingerir 1 dose ao dia imediatamente após o almoço.",
        timingLabel: "Almoço",
        route: "Oral",
        quantityLabel: "1 frasco (60 doses)",
        duration: "60 dias",
        suggestedBrand: "Veículo oleoso (TCM ou azeite)",
        notes: "Reavaliar nível sérico de 25-OH-Vitamina D em retorno.",
      },
    ],
  },
  {
    slug: "sono-relaxamento",
    title: "Protocolo Sono & Relaxamento",
    clinicalGoal: "Sono & Ansiedade",
    description:
      "Fórmula magistral moduladora do eixo GABAérgico associada a suporte de higiene do sono e ritmo circadiano.",
    generalNotes:
      "Evitar cafeína após as 14h e reduzir exposição a telas 60 minutos antes de deitar para potencializar a resposta do protocolo.",
    items: [
      {
        type: "COMPOUNDED",
        name: "Fórmula Noturna Relaxamento & Sono",
        composition: {
          actives: [
            { substance: "Magnésio Bisglicinato (elementar)", dose: "200 mg" },
            { substance: "L-Teanina", dose: "150 mg" },
            { substance: "Glicina", dose: "1000 mg" },
            { substance: "Passiflora incarnata (extrato seco pad. 3,5%)", dose: "200 mg" },
          ],
          pharmaceuticalForm: "Sachês sabor neutro/maracujá",
          excipient: "Base para sachê sem açúcar q.s.p. 1 sachê",
        },
        dose: "1 sachê",
        posology: "Diluir 1 sachê em 150 mL de água morna ou fresca, 45 minutos antes de dormir.",
        timingLabel: "Antes de dormir",
        route: "Oral",
        quantityLabel: "Manipular 30 sachês",
        duration: "30 dias",
        notes: "Pode ser ajustado para cápsulas conforme preferência do paciente.",
      },
      {
        type: "SUPPLEMENT",
        name: "Melatonina Gotas",
        dose: "0,21 mg (1 gota)",
        posology: "Pingar 1 gota via sublingual 30 minutos antes de deitar.",
        timingLabel: "Antes de dormir",
        route: "Sublingual",
        quantityLabel: "1 frasco conta-gotas",
        duration: "30 dias",
        notes: "Manter quarto escuro e silencioso após o uso.",
      },
    ],
  },
  {
    slug: "hipertrofia-performance",
    title: "Protocolo Hipertrofia & Performance",
    clinicalGoal: "Hipertrofia",
    description:
      "Base ergogênica com evidência nível A (creatina e suporte proteico) somada a manipulado tamponante para treinos intensos.",
    generalNotes:
      "A creatina atua por saturação muscular: utilizar todos os dias, inclusive nos dias sem treino. Acompanhar meta diária de água.",
    items: [
      {
        type: "SUPPLEMENT",
        name: "Creatina Monohidratada (selo Creapure ou pureza comprovada)",
        dose: "3 g a 5 g",
        posology: "Diluir 1 dosador (5 g) em água ou junto à refeição pós-treino diariamente.",
        timingLabel: "Almoço",
        route: "Oral",
        quantityLabel: "1 pote de 300 g",
        duration: "Uso contínuo",
        suggestedBrand: "100% pura, sem sabor",
        notes: "Pode ser tomada em qualquer horário do dia, mantendo consistência diária.",
      },
      {
        type: "SUPPLEMENT",
        name: "Whey Protein Concentrado ou Isolado",
        dose: "30 g (aprox. 24 g de proteína)",
        posology: "Misturar 1 scoop em 200 mL de água ou leite conforme indicado no plano alimentar.",
        timingLabel: "Pós-treino",
        route: "Oral",
        quantityLabel: "1 pote de 900 g",
        duration: "30 dias",
        notes: "Usar como complemento prático para atingir a meta proteica diária.",
      },
      {
        type: "COMPOUNDED",
        name: "Fórmula Ergogênica Pré-Treino",
        composition: {
          actives: [
            { substance: "Citrulina Malato", dose: "3000 mg" },
            { substance: "Beta-Alanina", dose: "2000 mg" },
            { substance: "Taurina", dose: "1000 mg" },
          ],
          pharmaceuticalForm: "Sachês sabor limão",
          excipient: "Base efervescente sem açúcar q.s.p. 1 sachê",
        },
        dose: "1 sachê",
        posology: "Diluir 1 sachê em 250 mL de água gelada 30 minutos antes do treino.",
        timingLabel: "Pré-treino",
        route: "Oral",
        quantityLabel: "Manipular 30 sachês",
        duration: "30 dias",
        notes: "A beta-alanina pode causar leve parestesia (formigamento) temporária e benigna.",
      },
    ],
  },
  {
    slug: "suporte-metabolico-sop",
    title: "Protocolo Suporte Metabólico na SOP",
    clinicalGoal: "SOP",
    description:
      "Protocolo voltado à sensibilidade insulínica, modulação inflamatória e suporte ovulatório em pacientes com Síndrome dos Ovários Policísticos.",
    generalNotes:
      "Associar o protocolo a refeições com baixo índice glicêmico e boa oferta de fibras. Reavaliar insulina basal, HOMA-IR e perfil lipídico em 90 dias.",
    items: [
      {
        type: "COMPOUNDED",
        name: "Fórmula Sensibilidade Insulínica (Inositol + NAC)",
        composition: {
          actives: [
            { substance: "Mio-Inositol", dose: "2000 mg" },
            { substance: "D-Quiro-Inositol", dose: "50 mg" },
            { substance: "N-Acetilcisteína (NAC)", dose: "600 mg" },
            { substance: "Picolinato de Cromo (elementar)", dose: "200 mcg" },
          ],
          pharmaceuticalForm: "Sachês sabor neutro",
          excipient: "Excipiente livre de açúcares q.s.p. 1 sachê",
        },
        dose: "1 sachê",
        posology: "Diluir 1 sachê em 200 mL de água e ingerir 1x ao dia antes do café da manhã.",
        timingLabel: "Jejum",
        route: "Oral",
        quantityLabel: "Manipular 60 sachês",
        duration: "60 dias",
        notes: "Relação fisiológica 40:1 de Mio-Inositol para D-Quiro-Inositol.",
      },
      {
        type: "SUPPLEMENT",
        name: "Ômega-3 (EPA + DHA concentrado, selo IFOS)",
        dose: "2 cápsulas (mín. 1.000 mg EPA+DHA)",
        posology: "Ingerir 2 cápsulas junto ao almoço ou jantar.",
        timingLabel: "Jantar",
        route: "Oral",
        quantityLabel: "1 frasco (60 a 120 cápsulas)",
        duration: "60 dias",
        suggestedBrand: "Concentrado em forma TG com certificação IFOS",
        notes: "Conservar em local fresco para evitar oxidação.",
      },
    ],
  },
  {
    slug: "modulacao-saude-intestinal",
    title: "Protocolo Modulação & Saúde Intestinal",
    clinicalGoal: "Saúde Intestinal",
    description:
      "Suporte à integridade de barreira intestinal, diversidade de microbiota e regularidade evacuatória.",
    generalNotes:
      "Aumentar gradualmente o consumo de fibras e garantir ingestão hídrica adequada ao utilizar Psyllium para evitar desconforto abdominal.",
    items: [
      {
        type: "SUPPLEMENT",
        name: "L-Glutamina Pura",
        dose: "5 g",
        posology: "Diluir 1 dosador (5 g) em 100 mL de água em jejum pela manhã.",
        timingLabel: "Jejum",
        route: "Oral",
        quantityLabel: "1 pote de 300 g",
        duration: "60 dias",
        notes: "Aguardar 15 a 20 minutos antes da primeira refeição.",
      },
      {
        type: "COMPOUNDED",
        name: "Pool Probiótico + Prebiótico",
        composition: {
          actives: [
            { substance: "Lactobacillus acidophilus", dose: "2 bilhões UFC" },
            { substance: "Bifidobacterium lactis", dose: "2 bilhões UFC" },
            { substance: "Lactobacillus rhamnosus", dose: "1 bilhão UFC" },
            { substance: "Fruto-oligossacarídeos (FOS)", dose: "300 mg" },
          ],
          pharmaceuticalForm: "Cápsulas gastrorresistentes",
          excipient: "Excipiente livre de lactose q.s.p. 1 cápsula",
        },
        dose: "1 cápsula",
        posology: "Tomar 1 cápsula ao dia antes de dormir com água em temperatura ambiente.",
        timingLabel: "Antes de dormir",
        route: "Oral",
        quantityLabel: "Manipular 30 cápsulas",
        duration: "30 dias",
        notes: "Conservar em local seco e fresco (ou conforme orientação da farmácia).",
      },
      {
        type: "PHYTOTHERAPIC",
        name: "Psyllium (Plantago ovata) em pó",
        dose: "5 g (1 colher de chá cheia)",
        posology: "Misturar em 250 mL de água e beber imediatamente antes do almoço, seguido de mais 1 copo de água.",
        timingLabel: "Almoço",
        route: "Oral",
        quantityLabel: "1 embalagem de 200 g",
        duration: "30 dias",
        notes: "Separar em pelo menos 2 horas de medicamentos orais.",
      },
    ],
  },
];

export async function seedPrescriptionTemplates(prisma: PrismaClient): Promise<number> {
  let count = 0;
  for (const tpl of DEFAULT_PRESCRIPTION_TEMPLATES) {
    await prisma.prescriptionTemplate.upsert({
      where: { slug: tpl.slug },
      // Do NOT overwrite user customizations on re-seed
      update: {},
      create: {
        slug: tpl.slug,
        title: tpl.title,
        clinicalGoal: tpl.clinicalGoal,
        description: tpl.description,
        generalNotes: tpl.generalNotes,
        itemsJson: tpl.items as unknown as object,
        active: true,
        isSystem: true,
      },
    });
    count += 1;
  }
  return count;
}
