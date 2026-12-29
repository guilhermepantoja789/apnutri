import { PrismaClient, Role } from "@prisma/client";
import { hash } from "bcryptjs";
import { randomBytes } from "crypto";
import { importFoodsDatabase } from "./importers/import-foods";
import { seedLabBiomarkers } from "./lab-biomarkers-catalog";
import { seedPrescriptionTemplates } from "./prescription-templates-catalog";

const prisma = new PrismaClient();

const DEFAULT_BRANDING = {
  clinicName: "Apnutri",
  tagline: "Nutrição com acompanhamento de verdade",
  primaryColor: "#3F6B4B",
  accentColor: "#C4785A",
  bgColor: "#F6F1E7",
  surfaceColor: "#FFFCF7",
  textColor: "#1C2B24",
  mutedColor: "#5C6B63",
  fontHeading: "Fraunces",
  fontBody: "Figtree",
  logoUrl: "/brand/icon.png",
  heroImageUrl: "",
};

const LEGACY_BOOKING_CONFIRM_TEXT =
  "Consulta reservada! Segue o Pix para confirmar o pagamento, se estiver ativo. Você também pode entrar na lista de espera se não houver vaga.";
const NEW_BOOKING_CONFIRM_TEXT =
  "Solicitação registrada! Se desejar, você pode confirmar e já reservar este horário com pagamento antecipado via Pix.";

const LEGACY_PAYMENT_FAQ_ANSWER =
  "Pix com QR Code na hora do agendamento. Você envia o comprovante e a nutri confirma manualmente.";
const NEW_PAYMENT_FAQ_ANSWER =
  "Você pode solicitar o agendamento gratuitamente. Ao concluir, pode optar por confirmar e já reservar o horário pagando antecipadamente via Pix, com envio do comprovante para aprovação da nutri.";

const DEFAULT_CONTENT = {
  heroTitle: "Cuidado nutricional que cabe na sua rotina",
  heroSubtitle:
    "Agende consultas, receba seu plano e converse com a nutri pelo site ou WhatsApp — com lembretes e acompanhamento automático.",
  about:
    "Acompanhamento individual, sem dietas milagrosas. Metas reais, plano alimentar ajustado e um canal aberto entre as consultas.",
  address: "",
  city: "",
  instagram: "",
  whatsappDisplay: "",
  whatsappMessage: "",
  floatingWhatsapp: true,
  faq: [
    {
      q: "Como funciona o primeiro atendimento?",
      a: "Você cria sua conta, preenche a anamnese e escolhe um horário. No dia, conversamos sobre rotina, objetivos e montamos o caminho juntos.",
    },
    {
      q: "Posso remarcar pelo WhatsApp?",
      a: "Sim. O mesmo assistente do site atende no WhatsApp: remarcar, cancelar, lista de espera e envio de comprovante Pix.",
    },
    {
      q: "Como é o pagamento?",
      a: NEW_PAYMENT_FAQ_ANSWER,
    },
  ],
  services: [],
};

const DEFAULT_PIX = {
  key: "",
  keyType: "aleatoria",
  merchantName: "APNUTRI",
  merchantCity: "SAO PAULO",
  enabled: false,
};

const DEFAULT_MARKETING = {
  gtmId: "",
  ga4Id: "",
  metaPixelId: "",
  googleAdsId: "",
  googleAdsScheduleLabel: "",
  googleAdsSignupLabel: "",
  googleAdsPurchaseLabel: "",
};

const DEFAULT_LGPD = {
  privacyUrl: "/privacidade",
  termsUrl: "/termos",
  consentText:
    "Usamos cookies e tags de medição (Google e Meta) para entender o que funciona e melhorar o atendimento. Você escolhe o que aceitar.",
  controllerName: "",
  controllerDocument: "",
  contactEmail: "",
  privacyCustomText: "",
  termsCustomText: "",
  policyUpdatedAt: "",
};

const DEFAULT_INTEGRATIONS = {
  googleCalendarConnected: false,
  whatsappConnected: false,
};

function welcomeFlow() {
  return {
    start: "hi",
    nodes: [
      {
        id: "hi",
        type: "buttons",
        text: "Olá! Sou o assistente da {clinicName}. Como posso ajudar?",
        options: [
          { label: "Agendar consulta", next: "book", action: "goto_flow:booking" },
          { label: "Remarcar / cancelar", next: "manage", action: "goto_flow:manage" },
          { label: "Meu plano alimentar", next: "plan", action: "send_latest_plan" },
          { label: "Anamnese", next: "anamnese", action: "goto_flow:anamnesis" },
          { label: "Pagamento Pix", next: "pix", action: "goto_flow:pix" },
          { label: "Falar com a nutri", next: "human" },
        ],
      },
      {
        id: "human",
        type: "message",
        text: "Certo. A nutricionista vê esta conversa no painel e responde assim que possível. Se for urgente, use o telefone cadastrado no site.",
      },
      {
        id: "plan",
        type: "message",
        text: "Se houver um plano publicado, eu envio em seguida. Caso contrário, ele aparece aqui depois da consulta.",
      },
      {
        id: "manage",
        type: "message",
        text: "Abrindo suas consultas…",
      },
      {
        id: "book",
        type: "message",
        text: "Vamos agendar.",
      },
      {
        id: "anamnese",
        type: "message",
        text: "Vamos à anamnese.",
      },
      {
        id: "pix",
        type: "message",
        text: "Vamos ao Pix.",
      },
    ],
  };
}

function bookingFlow() {
  return {
    start: "pick_type",
    nodes: [
      {
        id: "pick_type",
        type: "action",
        action: "list_appointment_types",
        text: "Qual tipo de consulta você precisa?",
        next: "pick_day",
      },
      {
        id: "pick_day",
        type: "action",
        action: "list_available_days",
        text: "Escolha um dia:",
        next: "pick_slot",
      },
      {
        id: "pick_slot",
        type: "action",
        action: "list_slots",
        text: "Horários livres:",
        next: "confirm",
      },
      {
        id: "confirm",
        type: "action",
        action: "create_appointment",
        text: NEW_BOOKING_CONFIRM_TEXT,
      },
    ],
  };
}

function manageFlow() {
  return {
    start: "list",
    nodes: [
      {
        id: "list",
        type: "action",
        action: "list_my_appointments",
        text: "Suas próximas consultas. Envie o número para cancelar ou remarcar.",
        next: "choose",
      },
      {
        id: "choose",
        type: "buttons",
        text: "O que deseja fazer?",
        options: [
          { label: "Cancelar", next: "cancel", action: "cancel_appointment" },
          { label: "Remarcar", next: "reschedule", action: "goto_flow:booking" },
          { label: "Voltar", next: "home", action: "goto_flow:welcome" },
        ],
      },
      {
        id: "cancel",
        type: "message",
        text: "Consulta cancelada. Se quiser, entro na lista de espera para a próxima vaga.",
      },
      {
        id: "reschedule",
        type: "message",
        text: "Vamos escolher um novo horário.",
      },
      {
        id: "home",
        type: "message",
        text: "Ok.",
      },
    ],
  };
}

function anamnesisFlow() {
  return {
    start: "start",
    nodes: [
      {
        id: "start",
        type: "action",
        action: "start_anamnesis",
        text: "Vamos preencher sua anamnese. Responda uma pergunta por vez.",
        next: "ask",
      },
      {
        id: "ask",
        type: "action",
        action: "anamnesis_next",
        text: "Pergunta:",
      },
    ],
  };
}

function pixFlow() {
  return {
    start: "show",
    nodes: [
      {
        id: "show",
        type: "action",
        action: "send_pix",
        text: "Segue o QR / código Pix da sua consulta pendente. Envie o comprovante (foto ou PDF) nesta conversa.",
      },
    ],
  };
}

function waitlistFlow() {
  return {
    start: "join",
    nodes: [
      {
        id: "join",
        type: "action",
        action: "join_waitlist",
        text: "Você entrou na lista de espera. Quando abrir uma vaga, eu aviso por aqui e no app, com um prazo para confirmar.",
      },
    ],
  };
}

function followupFlow() {
  return {
    start: "ask",
    nodes: [
      {
        id: "ask",
        type: "action",
        action: "followup_next",
        text: "Acompanhamento pós-consulta:",
      },
    ],
  };
}

function defaultAnamnesisQuestions() {
  return [
    { id: "objetivo", type: "text", label: "Qual é o seu principal objetivo agora?" },
    { id: "rotina", type: "text", label: "Como é um dia típico de alimentação?" },
    { id: "restricoes", type: "text", label: "Tem alergias, intolerâncias ou alimentos que evita?" },
    { id: "atividade", type: "text", label: "Pratica atividade física? Qual e com que frequência?" },
    { id: "sono", type: "text", label: "Como está o sono?" },
    { id: "historico", type: "text", label: "Há algum diagnóstico, medicação ou exame recente relevante?" },
    { id: "peso", type: "text", label: "Peso e altura atuais (aproximados)?" },
  ];
}

async function main() {
  const settings = await prisma.siteSettings.upsert({
    where: { id: "default" },
    update: {},
    create: {
      id: "default",
      branding: DEFAULT_BRANDING,
      content: DEFAULT_CONTENT,
      pix: DEFAULT_PIX,
      marketing: DEFAULT_MARKETING,
      integrations: DEFAULT_INTEGRATIONS,
      lgpd: DEFAULT_LGPD,
    },
  });
  const currentContent = settings.content as { faq?: Array<{ q: string; a: string }> } | null;
  if (Array.isArray(currentContent?.faq)) {
    let faqChanged = false;
    const nextFaq = currentContent.faq.map((item) => {
      if (item?.a === LEGACY_PAYMENT_FAQ_ANSWER) {
        faqChanged = true;
        return { ...item, a: NEW_PAYMENT_FAQ_ANSWER };
      }
      return item;
    });
    if (faqChanged) {
      await prisma.siteSettings.update({
        where: { id: "default" },
        data: { content: { ...currentContent, faq: nextFaq } },
      });
    }
  }

  const types = [
    {
      name: "Primeira consulta",
      slug: "primeira",
      description: "Anamnese completa, medidas e plano inicial.",
      durationMin: 60,
      bufferMin: 15,
      priceCents: 25000,
      modality: "PRESENTIAL" as const,
      sortOrder: 0,
    },
    {
      name: "Retorno",
      slug: "retorno",
      description: "Ajustes do plano e evolução.",
      durationMin: 40,
      bufferMin: 10,
      priceCents: 18000,
      modality: "PRESENTIAL" as const,
      sortOrder: 1,
    },
    {
      name: "Online",
      slug: "online",
      description: "Atendimento por videochamada.",
      durationMin: 40,
      bufferMin: 10,
      priceCents: 18000,
      modality: "ONLINE" as const,
      sortOrder: 2,
    },
  ];

  for (const t of types) {
    await prisma.appointmentType.upsert({
      where: { slug: t.slug },
      update: {},
      create: t,
    });
  }

  const rules = await prisma.availabilityRule.count();
  if (rules === 0) {
    for (const weekday of [1, 2, 3, 4, 5]) {
      await prisma.availabilityRule.create({
        data: { weekday, startMin: 8 * 60, endMin: 18 * 60 },
      });
    }
  }

  const formCount = await prisma.anamnesisForm.count();
  if (formCount === 0) {
    await prisma.anamnesisForm.create({
      data: {
        title: "Anamnese inicial",
        description: "Questionário da primeira consulta",
        questions: defaultAnamnesisQuestions(),
        active: true,
      },
    });
  }

  const flows: Array<{ slug: string; name: string; trigger: string; definition: unknown; isDefault?: boolean }> = [
    { slug: "welcome", name: "Boas-vindas", trigger: "WELCOME", definition: welcomeFlow(), isDefault: true },
    { slug: "booking", name: "Agendar", trigger: "BOOKING", definition: bookingFlow() },
    { slug: "manage", name: "Remarcar / cancelar", trigger: "MANAGE", definition: manageFlow() },
    { slug: "anamnesis", name: "Anamnese", trigger: "ANAMNESIS", definition: anamnesisFlow() },
    { slug: "pix", name: "Pix pendente", trigger: "PIX", definition: pixFlow() },
    { slug: "waitlist", name: "Lista de espera", trigger: "WAITLIST", definition: waitlistFlow() },
    { slug: "followup", name: "Follow-up", trigger: "FOLLOWUP", definition: followupFlow() },
  ];

  for (const f of flows) {
    await prisma.flow.upsert({
      where: { slug: f.slug },
      update: {},
      create: {
        slug: f.slug,
        name: f.name,
        trigger: f.trigger,
        definition: f.definition as object,
        active: true,
        isDefault: Boolean(f.isDefault),
      },
    });
  }

  // Upgrade untouched legacy booking confirm text without overwriting custom clinic copy.
  const existingBooking = await prisma.flow.findUnique({ where: { slug: "booking" } });
  const existingDef = existingBooking?.definition as
    | { start?: string; nodes?: Array<{ id?: string; text?: string }> }
    | null;
  if (existingBooking && Array.isArray(existingDef?.nodes)) {
    let flowChanged = false;
    const nextNodes = existingDef.nodes.map((node) => {
      if (node?.id === "confirm" && node.text === LEGACY_BOOKING_CONFIRM_TEXT) {
        flowChanged = true;
        return { ...node, text: NEW_BOOKING_CONFIRM_TEXT };
      }
      return node;
    });
    if (flowChanged) {
      await prisma.flow.update({
        where: { slug: "booking" },
        data: { definition: { ...existingDef, nodes: nextNodes } as object },
      });
    }
  }

  const adminEmail = (process.env.ADMIN_EMAIL || "nutri@apnutri.local").toLowerCase();
  const configuredPassword = process.env.ADMIN_PASSWORD?.trim();
  const adminName = process.env.ADMIN_NAME || "Nutricionista";

  const existing = await prisma.user.findUnique({ where: { email: adminEmail } });
  if (!existing) {
    if (process.env.NODE_ENV === "production" && (!configuredPassword || configuredPassword.length < 12 || configuredPassword === "troque-esta-senha")) {
      throw new Error("Defina ADMIN_PASSWORD forte (mínimo 12 caracteres) no .env antes do seed em produção.");
    }
    const adminPassword = configuredPassword || randomBytes(16).toString("base64url");
    const userId = randomBytes(16).toString("hex");
    const accountId = randomBytes(16).toString("hex");
    const password = await hash(adminPassword, 12);
    await prisma.user.create({
      data: {
        id: userId,
        name: adminName,
        email: adminEmail,
        emailVerified: true,
        role: Role.ADMIN,
        lgpdConsentAt: new Date(),
        accounts: {
          create: {
            id: accountId,
            accountId: userId,
            providerId: "credential",
            issuer: "local:credential",
            password,
          },
        },
      },
    });
    if (!configuredPassword) {
      console.warn(`Admin criado em modo dev (${adminEmail}) com senha aleatória gerada: ${adminPassword}`);
    } else {
      console.log(`Admin criado: ${adminEmail}`);
    }
  }

  const foodCount = await prisma.food.count();
  if (foodCount === 0) {
    const imported = await importFoodsDatabase(prisma);
    console.log(`Base nutricional importada: ${imported.tacoCount} TACO + ${imported.staplesCount} IBGE/clínicos, ${imported.measuresCount} medidas.`);
  }

  const feedCount = await prisma.feedPost.count();
  if (feedCount === 0) {
    const adminUser = await prisma.user.findUnique({ where: { email: adminEmail } });
    if (adminUser) {
      await prisma.feedPost.create({
        data: {
          authorId: adminUser.id,
          title: "Bem-vindo ao acompanhamento nutricional!",
          bodyMd:
            "Por aqui você acompanha seu plano alimentar com medidas caseiras, lista de substituições, lista de compras offline, diário alimentar e pode falar comigo sempre que tiver dúvidas.",
          kind: "NOTICE",
          pinned: true,
          published: true,
        },
      });
    }
  }

  const challengeCount = await prisma.challenge.count();
  if (challengeCount === 0) {
    await prisma.challenge.create({
      data: {
        title: "Desafio Hidratação 7 Dias",
        description: "Bata sua meta diária de água por 7 dias seguidos e registre no diário!",
        kind: "HYDRATION",
        targetValue: 7,
        unit: "dias",
        endDate: new Date(Date.now() + 30 * 86400_000),
        active: true,
      },
    });
  }

  const seededBiomarkers = await seedLabBiomarkers(prisma);
  console.log(`Catálogo de biomarcadores sincronizado: ${seededBiomarkers} itens.`);

  const seededPrescriptionTemplates = await seedPrescriptionTemplates(prisma);
  console.log(`Biblioteca de fórmulas sincronizada: ${seededPrescriptionTemplates} templates.`);

  console.log("Seed ok");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
