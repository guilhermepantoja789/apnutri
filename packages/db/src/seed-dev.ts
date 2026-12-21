import {
  AppointmentStatus,
  BiologicalSex,
  ChallengeKind,
  Channel,
  DirectMessageType,
  FeedPostKind,
  FlowSessionStatus,
  FoodLogSource,
  FoodSource,
  MealSlot,
  MeasurementSource,
  MessageDirection,
  Modality,
  PaymentStatus,
  PrismaClient,
  Role,
  ThreadMode,
  WaitlistStatus,
} from "@prisma/client";
import { hash } from "bcryptjs";
import { createHash } from "crypto";
import { importFoodsDatabase, normalizeSearch } from "./importers/import-foods";
import { buildPixPayload, newTxid } from "./pix";
import { encryptSecret, hashIp } from "./security";
import {
  createClinicalPdf,
  createDishImage,
  createFoodThumbnail,
  createPixProofImage,
  createVoiceNoteWav,
  type DishVisualSpec,
} from "./seed-dev-media";

const prisma = new PrismaClient();

function detId(prefix: string, key: string): string {
  return `${prefix}_${createHash("sha256").update(`${prefix}:${key}`).digest("hex").slice(0, 20)}`;
}

function daysFromNow(days: number, hour = 10, minute = 0): Date {
  const d = new Date();
  d.setDate(d.getDate() + days);
  d.setHours(hour, minute, 0, 0);
  return d;
}

function hoursAgo(hours: number): Date {
  return new Date(Date.now() - hours * 3600_000);
}

function minsAgo(mins: number): Date {
  return new Date(Date.now() - mins * 60_000);
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

async function main() {
  if (process.env.NODE_ENV === "production" && process.env.ALLOW_DEV_SEED !== "1") {
    throw new Error("seed-dev.ts bloqueado em NODE_ENV=production. Defina ALLOW_DEV_SEED=1 se realmente desejar rodar.");
  }

  console.log("🚀 Iniciando seed completo de desenvolvimento & estresse de layout (Apnutri)...");

  // 1. Garantir base nutricional TACO + IBGE
  let foodCount = await prisma.food.count();
  if (foodCount === 0) {
    console.log("📦 Importando base nutricional TACO + IBGE/POF...");
    const imported = await importFoodsDatabase(prisma);
    console.log(`   -> ${imported.tacoCount} TACO + ${imported.staplesCount} IBGE/clínicos, ${imported.measuresCount} medidas.`);
    foodCount = await prisma.food.count();
  }

  // 2. Limpeza idempotente de dados operacionais (preserva base TACO/IBGE e Flows)
  console.log("🧹 Limpando dados operacionais antigos para seed determinístico...");
  await prisma.$transaction([
    prisma.auditLog.deleteMany(),
    prisma.consentRecord.deleteMany(),
    prisma.otpCode.deleteMany(),
    prisma.pushSubscription.deleteMany(),
    prisma.googleCalendarConnection.deleteMany(),
    prisma.webhookEndpoint.deleteMany(),
    prisma.chatMessage.deleteMany(),
    prisma.flowSession.deleteMany(),
    prisma.followUp.deleteMany(),
    prisma.communityReaction.deleteMany(),
    prisma.communityPost.deleteMany(),
    prisma.challengeParticipation.deleteMany(),
    prisma.challenge.deleteMany(),
    prisma.feedComment.deleteMany(),
    prisma.feedBookmark.deleteMany(),
    prisma.feedReaction.deleteMany(),
    prisma.feedPostIngredient.deleteMany(),
    prisma.feedPost.deleteMany(),
    prisma.directMessage.deleteMany(),
    prisma.directThread.deleteMany(),
    prisma.hydrationLog.deleteMany(),
    prisma.foodLogEntry.deleteMany(),
    prisma.mealItemSubstitution.deleteMany(),
    prisma.mealItem.deleteMany(),
    prisma.meal.deleteMany(),
    prisma.mealPlan.deleteMany(),
    prisma.goal.deleteMany(),
    prisma.energyCalculation.deleteMany(),
    prisma.measurement.deleteMany(),
    prisma.clinicalNote.deleteMany(),
    prisma.anamnesisResponse.deleteMany(),
    prisma.anamnesisForm.deleteMany(),
    prisma.waitlistEntry.deleteMany(),
    prisma.paymentProof.deleteMany(),
    prisma.appointment.deleteMany(),
    prisma.blockedSlot.deleteMany(),
    prisma.availabilityRule.deleteMany(),
    prisma.appointmentType.deleteMany(),
    prisma.twoFactor.deleteMany(),
    prisma.session.deleteMany(),
    prisma.verification.deleteMany(),
    prisma.account.deleteMany(),
    prisma.patientProfile.deleteMany(),
    prisma.user.deleteMany(),
    prisma.food.deleteMany({ where: { source: FoodSource.CUSTOM } }),
  ]);

  // 3. SiteSettings completo (branding, conteúdo, FAQ, serviços, Pix ativo, LGPD)
  console.log("🎨 Configurando SiteSettings e branding...");
  await prisma.siteSettings.upsert({
    where: { id: "default" },
    update: {
      branding: {
        clinicName: "Clínica Apnutri",
        tagline: "Nutrição clínica com acompanhamento de verdade",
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
      },
      content: {
        heroTitle: "Cuidado nutricional que cabe na sua rotina",
        heroSubtitle:
          "Agende consultas, acompanhe seu plano alimentar offline, registre refeições e converse com a nutri pelo app ou WhatsApp — tudo no mesmo lugar.",
        about:
          "Atendimento individualizado baseado em evidências, bioimpedância tetrapolar, educação alimentar sem terrorismo nutricional e suporte contínuo entre consultas.",
        address: "Av. Paulista, 1842 — Conj. 1404, Bela Vista",
        city: "São Paulo, SP",
        instagram: "@apnutri.clinica",
        whatsappDisplay: "(11) 99999-0002",
        whatsappMessage: "Olá! Gostaria de agendar uma consulta nutricional na Clínica Apnutri.",
        floatingWhatsapp: true,
        services: [
          {
            title: "Consulta Presencial + Bioimpedância",
            description: "Avaliação antropométrica completa, exame de bioimpedância segmentar e entrega do plano alimentar personalizado em até 24h.",
          },
          {
            title: "Atendimento Online",
            description: "Videochamada com a mesma profundidade clínica, orientação de medidas caseiras, lista de substituições e suporte no aplicativo.",
          },
          {
            title: "Nutrição Esportiva & Recomposição",
            description: "Periodização nutricional para hipertrofia, corrida de rua, cross training e redução de gordura visceral preservando massa magra.",
          },
          {
            title: "Reeducação & Saúde Metabólica",
            description: "Condutas para resistência à insulina, dislipidemias, SOP, saúde intestinal e rotina corrida sem dietas restritivas.",
          },
        ],
        faq: [
          {
            q: "Como funciona a primeira consulta?",
            a: "Você cria sua conta, preenche a anamnese digital antes do atendimento e escolhe o melhor horário. Na consulta avaliamos histórico clínico, exames laboratoriais, bioimpedância e construímos um plano realista juntos.",
          },
          {
            q: "O plano alimentar funciona sem internet?",
            a: "Sim! O aplicativo PWA salva seu plano, lista de substituições, receitas e lista de compras semanal no celular para consulta offline no supermercado ou restaurante.",
          },
          {
            q: "Como funciona o pagamento via Pix?",
            a: "Você pode solicitar o agendamento gratuitamente e, se quiser já confirmar e travar o horário, paga via Pix com QR Code ou Copia e Cola e envia o comprovante direto pelo app.",
          },
          {
            q: "Posso remarcar ou entrar na lista de espera?",
            a: "Sim, com até 24h de antecedência pelo app ou WhatsApp. Se o horário desejado estiver cheio, a lista de espera avisa automaticamente assim que abrir uma vaga.",
          },
          {
            q: "Tenho suporte entre as consultas?",
            a: "Sim! Você conta com chat direto 1:1 com a nutricionista para tirar dúvidas de substituições, enviar fotos de pratos ou rótulos e responder check-ins periódicos.",
          },
          {
            q: "Como meus dados de saúde são protegidos (LGPD)?",
            a: "Todos os dados clínicos são armazenados com criptografia em repouso, acesso restrito e trilha de auditoria. Você pode exportar ou solicitar exclusão dos seus dados a qualquer momento em Meus Dados.",
          },
        ],
      },
      pix: {
        key: "clinica@apnutri.local",
        keyType: "email",
        merchantName: "CLINICA APNUTRI",
        merchantCity: "SAO PAULO",
        enabled: true,
      },
      marketing: {
        gtmId: "",
        ga4Id: "",
        metaPixelId: "",
        googleAdsId: "",
        googleAdsScheduleLabel: "",
        googleAdsSignupLabel: "",
        googleAdsPurchaseLabel: "",
      },
      integrations: {
        googleCalendarConnected: false,
        whatsappConnected: false,
      },
      lgpd: {
        privacyUrl: "/privacidade",
        termsUrl: "/termos",
        consentText:
          "Utilizamos cookies essenciais de autenticação e, mediante seu consentimento, métricas para melhorar a experiência da clínica.",
        controllerName: "Clínica Apnutri Nutrição LTDA",
        controllerDocument: "48.123.456/0001-90",
        contactEmail: "privacidade@apnutri.local",
        privacyCustomText: "",
        termsCustomText: "",
        policyUpdatedAt: new Date().toISOString().slice(0, 10),
      },
    },
    create: {
      id: "default",
      branding: {
        clinicName: "Clínica Apnutri",
        tagline: "Nutrição clínica com acompanhamento de verdade",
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
      },
      content: {
        heroTitle: "Cuidado nutricional que cabe na sua rotina",
        heroSubtitle: "Agende consultas e acompanhe seu plano no app.",
        about: "Acompanhamento individual baseado em evidências.",
        address: "Av. Paulista, 1842 — Bela Vista",
        city: "São Paulo, SP",
        instagram: "@apnutri.clinica",
        whatsappDisplay: "(11) 99999-0002",
        whatsappMessage: "Olá!",
        floatingWhatsapp: true,
        faq: [],
        services: [],
      },
      pix: {
        key: "clinica@apnutri.local",
        keyType: "email",
        merchantName: "CLINICA APNUTRI",
        merchantCity: "SAO PAULO",
        enabled: true,
      },
      marketing: {
        gtmId: "",
        ga4Id: "",
        metaPixelId: "",
        googleAdsId: "",
        googleAdsScheduleLabel: "",
        googleAdsSignupLabel: "",
        googleAdsPurchaseLabel: "",
      },
      integrations: {
        googleCalendarConnected: false,
        whatsappConnected: false,
      },
      lgpd: {
        privacyUrl: "/privacidade",
        termsUrl: "/termos",
        consentText: "Consentimento LGPD.",
        controllerName: "Clínica Apnutri Nutrição LTDA",
        controllerDocument: "48.123.456/0001-90",
        contactEmail: "privacidade@apnutri.local",
        privacyCustomText: "",
        termsCustomText: "",
        policyUpdatedAt: new Date().toISOString().slice(0, 10),
      },
    },
  });

  // 4. Criar usuários (Admin, Nutricionistas, Paciente Principal + 18 Pacientes de Estresse)
  console.log("👥 Criando contas de Admin, Nutricionista e 19 Pacientes...");
  const [adminHash, nutriHash, patientHash] = await Promise.all([
    hash(process.env.ADMIN_PASSWORD?.trim() || "Admin@123456", 12),
    hash("Nutri@123456", 12),
    hash("Paciente@123456", 12),
  ]);

  async function createUserWithCreds(spec: {
    key: string;
    name: string;
    email: string;
    role: Role;
    phone: string;
    passwordHash: string;
    dateOfBirth?: Date;
    deletedAt?: Date;
    profile?: {
      biologicalSex: BiologicalSex;
      activityLevel: string;
      occupation: string;
      region: string;
      emergencyName?: string;
      emergencyPhone?: string;
      allergies?: string;
      restrictions?: string;
      adminNotes?: string;
      communityOptIn?: boolean;
      communityAlias?: string;
    };
  }) {
    const id = detId("usr", spec.key);
    const accId = detId("acc", spec.key);
    const user = await prisma.user.create({
      data: {
        id,
        name: spec.name,
        email: spec.email.toLowerCase(),
        emailVerified: true,
        role: spec.role,
        phone: spec.phone,
        lgpdConsentAt: daysFromNow(-60),
        dateOfBirth: spec.dateOfBirth ?? null,
        deletedAt: spec.deletedAt ?? null,
        accounts: {
          create: {
            id: accId,
            accountId: id,
            providerId: "credential",
            issuer: "local:credential",
            password: spec.passwordHash,
          },
        },
        profile: spec.profile
          ? {
              create: {
                biologicalSex: spec.profile.biologicalSex,
                activityLevel: spec.profile.activityLevel,
                occupation: spec.profile.occupation,
                region: spec.profile.region,
                emergencyName: spec.profile.emergencyName,
                emergencyPhone: spec.profile.emergencyPhone,
                allergies: spec.profile.allergies,
                restrictions: spec.profile.restrictions,
                adminNotes: spec.profile.adminNotes,
                communityOptIn: spec.profile.communityOptIn ?? false,
                communityAlias: spec.profile.communityAlias,
              },
            }
          : { create: {} },
      },
    });
    return user;
  }

  const adminUser = await createUserWithCreds({
    key: "admin-main",
    name: process.env.ADMIN_NAME || "Administrador Apnutri",
    email: process.env.ADMIN_EMAIL || "admin@apnutri.local",
    role: Role.ADMIN,
    phone: "+5511999990001",
    passwordHash: adminHash,
    dateOfBirth: new Date("1988-04-12"),
  });

  const nutriUser = await createUserWithCreds({
    key: "nutri-main",
    name: "Dra. Ângela Pantoja (CRN-3 48291)",
    email: "nutri@apnutri.local",
    role: Role.NUTRITIONIST,
    phone: "+5511999990002",
    passwordHash: nutriHash,
    dateOfBirth: new Date("1990-08-22"),
  });

  const nutriAux = await createUserWithCreds({
    key: "nutri-aux",
    name: "Dra. Carla Mendes Vasconcelos",
    email: "carla.nutri@apnutri.local",
    role: Role.NUTRITIONIST,
    phone: "+5511999990003",
    passwordHash: nutriHash,
    dateOfBirth: new Date("1993-02-15"),
  });

  const mainPatient = await createUserWithCreds({
    key: "patient-main",
    name: "Mariana Costa Ferreira",
    email: "paciente@apnutri.local",
    role: Role.PATIENT,
    phone: "+5511988880001",
    passwordHash: patientHash,
    dateOfBirth: new Date("1994-06-18"),
    profile: {
      biologicalSex: BiologicalSex.FEMALE,
      activityLevel: "moderate",
      occupation: "Arquiteta e Urbanista (home office + obra 2x/sem)",
      region: "Sudeste",
      emergencyName: "Lucas Ferreira (irmão)",
      emergencyPhone: "+5511988889999",
      allergies: "Camarão e amendoim (reação cutânea leve)",
      restrictions: "Evita leite integral à noite; prefere opções sem lactose no café",
      adminNotes:
        "Paciente muito engajada. Treina musculação 4x/sem às 07h e corrida leve aos sábados. Boa adesão quando tem opções práticas de marmita e lanches rápidos no trabalho.",
      communityOptIn: true,
      communityAlias: "Mari.Nutri",
    },
  });

  const extraPatientSpecs = [
    {
      key: "pat-02",
      name: "Alexandrina Maximiliana de Albuquerque Vasconcelos Montenegro",
      email: "alexandrina.longname@apnutri.local",
      phone: "+5511988880002",
      dob: "1986-11-03",
      sex: BiologicalSex.FEMALE,
      activity: "light",
      occupation: "Diretora Executiva de Operações Internacionais",
      region: "Sudeste",
      allergies: "Nozes, castanha de caju, corante tartrazina",
      restrictions: "Baixo FODMAP em fases de crise de SII; jantar leve até 20h",
      alias: "AleMontenegro",
      optIn: true,
    },
    {
      key: "pat-03",
      name: "Rafael Henrique Oliveira",
      email: "rafael.oliveira@apnutri.local",
      phone: "+5511988880003",
      dob: "1991-03-27",
      sex: BiologicalSex.MALE,
      activity: "very_active",
      occupation: "Engenheiro de Software & Triatleta Amador",
      region: "Sul",
      allergies: "",
      restrictions: "Alto aporte de carboidrato em dias de treino longo (>90 min)",
      alias: "RafaTri",
      optIn: true,
    },
    {
      key: "pat-04",
      name: "Camila Souza Nascimento",
      email: "camila.nascimento@apnutri.local",
      phone: "+5581988880004",
      dob: "1996-09-14",
      sex: BiologicalSex.FEMALE,
      activity: "moderate",
      occupation: "Médica Residente em Pediatria (plantões 12h)",
      region: "Nordeste",
      allergies: "Intolerância à lactose moderada",
      restrictions: "Precisa de lanches portáteis que não precisem de geladeira no plantão",
      alias: "CamiPlantao",
      optIn: true,
    },
    {
      key: "pat-05",
      name: "Bruno Eduardo Martins",
      email: "bruno.martins@apnutri.local",
      phone: "+5521988880005",
      dob: "1983-01-19",
      sex: BiologicalSex.MALE,
      activity: "sedentary",
      occupation: "Advogado Tributarista",
      region: "Sudeste",
      allergies: "",
      restrictions: "Hipertensão leve controlada (reduzir sódio < 2000mg/dia)",
      alias: "BrunoM",
      optIn: true,
    },
    {
      key: "pat-06",
      name: "Juliana Ribeiro Alencar",
      email: "juliana.alencar@apnutri.local",
      phone: "+5591988880006",
      dob: "1992-07-08",
      sex: BiologicalSex.FEMALE,
      activity: "moderate",
      occupation: "Professora Universitária",
      region: "Norte",
      allergies: "Glúten (Doença Celíaca diagnosticada)",
      restrictions: "100% sem glúten (atenção a contaminação cruzada); ama tapioca e peixes regionais",
      alias: "JuAlencar",
      optIn: true,
    },
    {
      key: "pat-07",
      name: "Thiago Pereira Gomes",
      email: "thiago.gomes@apnutri.local",
      phone: "+5561988880007",
      dob: "1998-12-05",
      sex: BiologicalSex.MALE,
      activity: "active",
      occupation: "Personal Trainer",
      region: "Centro-Oeste",
      allergies: "",
      restrictions: "Foco em hipertrofia limpa (superávit controlado +300 kcal)",
      alias: "ThiagoFit",
      optIn: true,
    },
    {
      key: "pat-08",
      name: "Fernanda Lima Cavalcanti",
      email: "fernanda.cavalcanti@apnutri.local",
      phone: "+5585988880008",
      dob: "1989-05-22",
      sex: BiologicalSex.FEMALE,
      activity: "light",
      occupation: "Designer de Interiores",
      region: "Nordeste",
      allergies: "Ovos crus / maionese caseira",
      restrictions: "Ovolactovegetariana em transição; foco em ferro e B12",
      alias: "FerVeg",
      optIn: true,
    },
    {
      key: "pat-09",
      name: "Lucas Gabriel Rocha",
      email: "lucas.rocha@apnutri.local",
      phone: "+5531988880009",
      dob: "1995-10-30",
      sex: BiologicalSex.MALE,
      activity: "moderate",
      occupation: "Analista Financeiro",
      region: "Sudeste",
      allergies: "Soja",
      restrictions: "Almoça em restaurante por quilo de seg a sex",
      alias: "LuRocha",
      optIn: false,
    },
    {
      key: "pat-10",
      name: "Beatriz Nogueira Tavares",
      email: "beatriz.tavares@apnutri.local",
      phone: "+5541988880010",
      dob: "1993-04-11",
      sex: BiologicalSex.FEMALE,
      activity: "light",
      occupation: "Psicóloga Clínica",
      region: "Sul",
      allergies: "",
      restrictions: "Gestante 22 semanas — acompanhamento pré-natal nutricional",
      alias: "BiaMamae",
      optIn: true,
    },
    {
      key: "pat-11",
      name: "Gustavo Henrique Barros",
      email: "gustavo.barros@apnutri.local",
      phone: "+5511988880011",
      dob: "1979-08-17",
      sex: BiologicalSex.MALE,
      activity: "light",
      occupation: "Empresário do setor logístico",
      region: "Sudeste",
      allergies: "Frutos do mar",
      restrictions: "Pré-diabetes (HbA1c 6.1%) — controle de carga glicêmica",
      alias: "GusBarros",
      optIn: false,
    },
    {
      key: "pat-12",
      name: "Patrícia Duarte Silveira",
      email: "patricia.silveira@apnutri.local",
      phone: "+5551988880012",
      dob: "1985-02-28",
      sex: BiologicalSex.FEMALE,
      activity: "active",
      occupation: "Corredora de Maratona & Farmacêutica",
      region: "Sul",
      allergies: "",
      restrictions: "Estratégia intra-treino e recuperação pós-longão",
      alias: "PatiRun",
      optIn: true,
    },
    {
      key: "pat-13",
      name: "Diego Santana Moreira",
      email: "diego.moreira@apnutri.local",
      phone: "+5571988880013",
      dob: "1990-06-09",
      sex: BiologicalSex.MALE,
      activity: "moderate",
      occupation: "Fotógrafo Freelancer",
      region: "Nordeste",
      allergies: "Kiwi e látex",
      restrictions: "Horários irregulares em dias de evento",
      alias: "DiegoFoto",
      optIn: true,
    },
    {
      key: "pat-14",
      name: "Larissa Monteiro Queiroz",
      email: "larissa.queiroz@apnutri.local",
      phone: "+5511988880014",
      dob: "1999-01-14",
      sex: BiologicalSex.FEMALE,
      activity: "moderate",
      occupation: "Estudante de Medicina",
      region: "Sudeste",
      allergies: "",
      restrictions: "Orçamento estudantil — alimentos acessíveis e preparo rápido",
      alias: "LariMed",
      optIn: true,
    },
    {
      key: "pat-15",
      name: "Rodrigo César Pinheiro",
      email: "rodrigo.pinheiro@apnutri.local",
      phone: "+5562988880015",
      dob: "1981-09-25",
      sex: BiologicalSex.MALE,
      activity: "moderate",
      occupation: "Engenheiro Agrônomo",
      region: "Centro-Oeste",
      allergies: "",
      restrictions: "Viagens frequentes a fazendas (estratégia para estrada)",
      alias: "RodAgro",
      optIn: false,
    },
    {
      key: "pat-16",
      name: "Aline Cristina Fonseca",
      email: "aline.fonseca@apnutri.local",
      phone: "+5511988880016",
      dob: "1987-12-19",
      sex: BiologicalSex.FEMALE,
      activity: "light",
      occupation: "Gerente de Produto",
      region: "Sudeste",
      allergies: "Castanha-do-pará",
      restrictions: "Síndrome dos Ovários Policísticos (SOP) — foco anti-inflamatório",
      alias: "AlineF",
      optIn: true,
    },
    {
      key: "pat-17",
      name: "Eduardo Batista Nobre",
      email: "eduardo.nobre@apnutri.local",
      phone: "+5592988880017",
      dob: "1994-03-03",
      sex: BiologicalSex.MALE,
      activity: "active",
      occupation: "Fisioterapeuta Esportivo",
      region: "Norte",
      allergies: "",
      restrictions: "Sem restrições — preferência por culinária amazônica",
      alias: "EduFisio",
      optIn: true,
    },
    {
      key: "pat-18",
      name: "Renata Almeida Campos",
      email: "renata.campos@apnutri.local",
      phone: "+5511988880018",
      dob: "1974-05-07",
      sex: BiologicalSex.FEMALE,
      activity: "light",
      occupation: "Contadora",
      region: "Sudeste",
      allergies: "",
      restrictions: "Climatério / menopausa — foco em cálcio, proteína e saúde óssea",
      alias: "ReCampos",
      optIn: true,
    },
    {
      key: "pat-19-deleted",
      name: "Conta Inativa Arquivada (Teste Exclusão)",
      email: "arquivado@apnutri.local",
      phone: "+5511988880099",
      dob: "1988-01-01",
      sex: BiologicalSex.MALE,
      activity: "sedentary",
      occupation: "Teste LGPD",
      region: "Sudeste",
      allergies: "",
      restrictions: "",
      alias: "",
      optIn: false,
      deletedAt: daysFromNow(-12),
    },
  ];

  const extraPatients = [];
  for (const p of extraPatientSpecs) {
    const u = await createUserWithCreds({
      key: p.key,
      name: p.name,
      email: p.email,
      role: Role.PATIENT,
      phone: p.phone,
      passwordHash: patientHash,
      dateOfBirth: new Date(p.dob),
      deletedAt: p.deletedAt,
      profile: {
        biologicalSex: p.sex,
        activityLevel: p.activity,
        occupation: p.occupation,
        region: p.region,
        allergies: p.allergies || undefined,
        restrictions: p.restrictions || undefined,
        communityOptIn: p.optIn,
        communityAlias: p.alias || undefined,
      },
    });
    extraPatients.push(u);
  }
  const activePatients = [mainPatient, ...extraPatients.filter((p) => !p.deletedAt)];

  // 5. Tipos de consulta, disponibilidade e bloqueios
  console.log("📅 Criando tipos de consulta, disponibilidade e bloqueios...");
  const apptTypes = await Promise.all([
    prisma.appointmentType.create({
      data: {
        id: detId("atype", "primeira"),
        name: "Primeira consulta presencial",
        slug: "primeira",
        description: "Anamnese aprofundada, avaliação antropométrica, bioimpedância segmentar e estratégia inicial.",
        durationMin: 60,
        bufferMin: 15,
        priceCents: 28000,
        modality: Modality.PRESENTIAL,
        color: "#3F6B4B",
        sortOrder: 0,
      },
    }),
    prisma.appointmentType.create({
      data: {
        id: detId("atype", "retorno"),
        name: "Retorno presencial + BIA",
        slug: "retorno",
        description: "Reavaliação corporal completa, revisão do diário e ajustes estratégicos do plano alimentar.",
        durationMin: 45,
        bufferMin: 10,
        priceCents: 20000,
        modality: Modality.PRESENTIAL,
        color: "#C4785A",
        sortOrder: 1,
      },
    }),
    prisma.appointmentType.create({
      data: {
        id: detId("atype", "online"),
        name: "Consulta Online (Videochamada)",
        slug: "online",
        description: "Atendimento completo por vídeo com entrega do plano interativo e suporte pelo aplicativo.",
        durationMin: 45,
        bufferMin: 10,
        priceCents: 19000,
        modality: Modality.ONLINE,
        color: "#2E6F95",
        sortOrder: 2,
      },
    }),
    prisma.appointmentType.create({
      data: {
        id: detId("atype", "esportiva"),
        name: "Nutrição Esportiva & Periodização",
        slug: "esportiva",
        description: "Protocolo de performance, suplementação baseada em evidência e ajuste de pré/intra/pós-treino.",
        durationMin: 60,
        bufferMin: 15,
        priceCents: 32000,
        modality: Modality.PRESENTIAL,
        color: "#7B4F8D",
        sortOrder: 3,
      },
    }),
    prisma.appointmentType.create({
      data: {
        id: detId("atype", "bia-express"),
        name: "Bioimpedância Express (avulsa)",
        slug: "bia-express",
        description: "Exame rápido de composição corporal tetrapolar com emissão imediata do laudo comparativo.",
        durationMin: 20,
        bufferMin: 10,
        priceCents: 9500,
        modality: Modality.PRESENTIAL,
        color: "#B8862D",
        sortOrder: 4,
      },
    }),
  ]);
  const [typePrimeira, typeRetorno, typeOnline, typeEsportiva, typeBia] = apptTypes;

  for (const weekday of [1, 2, 3, 4, 5]) {
    await prisma.availabilityRule.create({
      data: { weekday, startMin: 8 * 60, endMin: 19 * 60 },
    });
  }
  await prisma.availabilityRule.create({
    data: { weekday: 6, startMin: 8 * 60, endMin: 13 * 60 },
  });

  await prisma.blockedSlot.createMany({
    data: [
      { start: daysFromNow(0, 12, 0), end: daysFromNow(0, 13, 30), reason: "Intervalo de almoço da clínica", source: "manual" },
      { start: daysFromNow(2, 12, 0), end: daysFromNow(2, 13, 30), reason: "Reunião clínica multidisciplinar", source: "manual" },
      { start: daysFromNow(4, 15, 0), end: daysFromNow(4, 17, 30), reason: "Calibração técnica da balança InBody", source: "manual" },
      { start: daysFromNow(9, 8, 0), end: daysFromNow(9, 18, 0), reason: "Congresso Brasileiro de Nutrição Clínica", source: "google" },
      { start: daysFromNow(14, 13, 0), end: daysFromNow(14, 15, 0), reason: "Gravação de receitas para o Feed", source: "manual" },
    ],
  });

  // 6. Gerar imagens de catálogo de alimentos (55+ TACO/IBGE + 12 alimentos customizados)
  console.log("🥑 Gerando miniaturas WebP para catálogo de alimentos e criando alimentos customizados...");
  const allFoods = await prisma.food.findMany({
    where: { active: true },
    include: { measures: true },
    orderBy: [{ priority: "asc" }, { name: "asc" }],
  });

  const highlightSearchTerms = [
    "arroz",
    "feijao",
    "frango",
    "ovo",
    "banana",
    "maca",
    "abacate",
    "aveia",
    "tapioca",
    "iogurte",
    "queijo",
    "batata",
    "brocolis",
    "alface",
    "tomate",
    "azeite",
    "castanha",
    "pao",
    "cuscuz",
    "patinho",
    "tilapia",
    "salmao",
    "atum",
    "mamao",
    "morango",
    "manga",
    "chia",
    "quinoa",
    "grao de bico",
    "lentilha",
    "espinafre",
    "cenoura",
    "abobrinha",
    "mandioca",
    "inhame",
    "whey",
    "amendoim",
    "ricota",
    "requeijao",
    "cafe",
    "leite",
    "laranja",
    "uva",
    "melancia",
    "melao",
    "abacaxi",
    "pera",
    "couve",
    "rucula",
    "pepino",
    "beterraba",
    "milho",
    "macarrao",
    "carne",
    "peixe",
  ];

  const thumbTargetFoods = new Map<string, (typeof allFoods)[number]>();
  for (const term of highlightSearchTerms) {
    const match = allFoods.find(
      (f) => f.searchName.includes(term) && !thumbTargetFoods.has(f.id),
    );
    if (match) thumbTargetFoods.set(match.id, match);
  }
  for (const f of allFoods) {
    if (thumbTargetFoods.size >= 60) break;
    if (!thumbTargetFoods.has(f.id)) thumbTargetFoods.set(f.id, f);
  }

  for (const food of thumbTargetFoods.values()) {
    const imgPath = await createFoodThumbnail(food.id, food.name, food.category);
    await prisma.food.update({
      where: { id: food.id },
      data: { imagePath: imgPath, imageSource: "dev-seed" },
    });
    food.imagePath = imgPath;
  }

  const subGroups = await prisma.substitutionGroup.findMany();
  const groupBySlug = new Map(subGroups.map((g) => [g.slug, g.id]));

  const customFoodSpecs = [
    {
      key: "custom-panqueca-banana",
      name: "Panqueca de Banana com Aveia e Canela (receita clínica)",
      category: "Preparações clínicas",
      group: "cereais-tuberculos",
      kcal: 192,
      prot: 7.4,
      carb: 28.5,
      fat: 5.2,
      fiber: 3.8,
      barcode: "7899000100011",
      measures: [
        { label: "1 unidade média", grams: 120, isDefault: true },
        { label: "1/2 unidade", grams: 60, isDefault: false },
      ],
      aliases: ["panqueca fit", "panqueca banana aveia"],
    },
    {
      key: "custom-overnight-oats",
      name: "Overnight Oats Proteico com Frutas Vermelhas e Chia",
      category: "Preparações clínicas",
      group: "cereais-tuberculos",
      kcal: 158,
      prot: 11.2,
      carb: 19.4,
      fat: 3.9,
      fiber: 4.5,
      barcode: "7899000100028",
      measures: [{ label: "1 pote individual (240g)", grams: 240, isDefault: true }],
      aliases: ["aveia adormecida", "overnight proteico"],
    },
    {
      key: "custom-wrap-frango",
      name: "Wrap Integral de Frango Desfiado com Creme de Ricota e Rúcula",
      category: "Preparações clínicas",
      group: "proteinas-magras",
      kcal: 205,
      prot: 18.6,
      carb: 19.8,
      fat: 5.4,
      fiber: 3.1,
      barcode: "7899000100035",
      measures: [{ label: "1 wrap montado (180g)", grams: 180, isDefault: true }],
      aliases: ["rap10 frango", "wrap fit"],
    },
    {
      key: "custom-whey-isolado",
      name: "Whey Protein Isolado Baunilha (marca clínica padrão)",
      brand: "Apnutri Lab",
      category: "Suplementos",
      group: "ovos-laticinios",
      kcal: 378,
      prot: 84.0,
      carb: 4.5,
      fat: 1.8,
      fiber: 0,
      barcode: "7899000100042",
      measures: [
        { label: "1 scoop dosador (30g)", grams: 30, isDefault: true },
        { label: "1/2 scoop (15g)", grams: 15, isDefault: false },
      ],
      aliases: ["whey", "proteina isolada", "shake proteico"],
    },
    {
      key: "custom-pasta-amendoim",
      name: "Pasta de Amendoim Integral Sem Açúcar Crocante",
      brand: "NutriTerra",
      category: "Gorduras e oleaginosas",
      group: "gorduras-oleaginosas",
      kcal: 595,
      prot: 26.5,
      carb: 14.0,
      fat: 49.0,
      fiber: 7.5,
      barcode: "7899000100059",
      measures: [
        { label: "1 colher de sopa rasa (15g)", grams: 15, isDefault: true },
        { label: "1 colher de chá cheia (8g)", grams: 8, isDefault: false },
      ],
      aliases: ["pasta de amendoim", "peanut butter"],
    },
    {
      key: "custom-crepioca-queijo",
      name: "Crepioca Proteica de 2 Ovos com Queijo Minas e Chia",
      category: "Preparações clínicas",
      group: "ovos-laticinios",
      kcal: 215,
      prot: 14.8,
      carb: 16.5,
      fat: 9.8,
      fiber: 2.4,
      measures: [{ label: "1 unidade grande (155g)", grams: 155, isDefault: true }],
      aliases: ["crepioca fit", "crepioca queijo"],
    },
    {
      key: "custom-iogurte-skyr",
      name: "Iogurte Skyr Natural Zero Gordura Alta Proteína",
      brand: "Laticínios Serra",
      category: "Leite e derivados",
      group: "ovos-laticinios",
      kcal: 64,
      prot: 10.6,
      carb: 4.5,
      fat: 0.2,
      fiber: 0,
      barcode: "7899000100066",
      measures: [{ label: "1 pote (150g)", grams: 150, isDefault: true }],
      aliases: ["skyr", "iogurte proteico"],
    },
    {
      key: "custom-bowl-acai-zero",
      name: "Polpa de Açaí Puro Sem Xarope de Guaraná (batido com banana)",
      category: "Frutas e preparações",
      group: "frutas",
      kcal: 98,
      prot: 1.8,
      carb: 14.2,
      fat: 4.1,
      fiber: 3.4,
      measures: [{ label: "1 tigela pequena (200g)", grams: 200, isDefault: true }],
      aliases: ["acai puro", "acai zero"],
    },
    {
      key: "custom-hamburguer-patinho",
      name: "Hambúrguer Artesanal de Patinho Moído com Ervas Finas",
      category: "Carnes e derivados",
      group: "proteinas-magras",
      kcal: 184,
      prot: 27.2,
      carb: 1.2,
      fat: 7.4,
      fiber: 0.3,
      measures: [{ label: "1 unidade grelhada (120g)", grams: 120, isDefault: true }],
      aliases: ["burger patinho", "hamburguer caseiro"],
    },
    {
      key: "custom-caldo-abobora-frango",
      name: "Creme de Abóbora Cabotiá com Gengibre e Frango Desfiado",
      category: "Preparações clínicas",
      group: "hortalicas",
      kcal: 86,
      prot: 9.8,
      carb: 7.9,
      fat: 1.6,
      fiber: 1.9,
      measures: [{ label: "1 cumbuca média (300g)", grams: 300, isDefault: true }],
      aliases: ["sopa abobora", "caldo proteico"],
    },
    {
      key: "custom-mix-castanhas",
      name: "Mix de Castanha-do-Pará, Amêndoas Torradas e Sementes de Abóbora",
      category: "Gorduras e oleaginosas",
      group: "gorduras-oleaginosas",
      kcal: 612,
      prot: 19.2,
      carb: 13.5,
      fat: 54.0,
      fiber: 8.6,
      measures: [{ label: "1 porção de bolso (25g)", grams: 25, isDefault: true }],
      aliases: ["mix oleaginosas", "castanhas"],
    },
    {
      key: "custom-long-stress-name",
      name: "Salada Mediterrânea Completa de Quinoa Tricolor com Grão-de-Bico Assado, Tomate Confit, Pepino Japonês e Molho de Tahine com Limão Siciliano",
      category: "Preparações clínicas",
      group: "outros",
      kcal: 146,
      prot: 6.2,
      carb: 18.4,
      fat: 5.5,
      fiber: 4.9,
      measures: [{ label: "1 bowl generoso (320g)", grams: 320, isDefault: true }],
      aliases: ["salada mediterranea", "quinoa grao de bico"],
    },
  ];

  const customFoods = [];
  for (const cf of customFoodSpecs) {
    const thumb = await createFoodThumbnail(cf.key, cf.name, cf.category);
    const created = await prisma.food.create({
      data: {
        id: detId("food", cf.key),
        source: FoodSource.CUSTOM,
        externalId: cf.key,
        barcode: cf.barcode ?? null,
        name: cf.name,
        searchName: normalizeSearch(cf.name),
        brand: cf.brand ?? null,
        category: cf.category,
        substitutionGroupId: groupBySlug.get(cf.group) ?? null,
        priority: 10,
        energyKcal: cf.kcal,
        proteinG: cf.prot,
        carbsG: cf.carb,
        fatG: cf.fat,
        fiberG: cf.fiber,
        sodiumMg: 145,
        imagePath: thumb,
        imageSource: "dev-seed",
        verified: true,
        active: true,
        createdById: nutriUser.id,
        measures: {
          create: cf.measures.map((m) => ({
            label: m.label,
            grams: m.grams,
            isDefault: m.isDefault,
            source: "CUSTOM",
          })),
        },
        aliases: {
          create: cf.aliases.map((term) => ({ term: normalizeSearch(term) })),
        },
      },
      include: { measures: true },
    });
    customFoods.push(created);
  }

  const catalog = [...customFoods, ...allFoods];
  function findFood(query: string) {
    const q = normalizeSearch(query);
    return (
      catalog.find((f) => f.searchName.includes(q) && f.imagePath) ||
      catalog.find((f) => f.searchName.includes(q)) ||
      catalog[0]
    );
  }

  const fArroz = findFood("arroz");
  const fFeijao = findFood("feijao");
  const fFrango = findFood("frango");
  const fOvo = findFood("ovo");
  const fBanana = findFood("banana");
  const fAveia = findFood("aveia");
  const fPao = findFood("pao");
  const fQueijo = findFood("queijo");
  const fIogurte = findFood("iogurte");
  const fBatataDoce = findFood("batata");
  const fBrocolis = findFood("brocolis");
  const fAlface = findFood("alface");
  const fTomate = findFood("tomate");
  const fAzeite = findFood("azeite");
  const fAbacate = findFood("abacate");
  const fSalmao = findFood("salmao");
  const fTilapia = findFood("tilapia");
  const fPatinho = findFood("patinho");
  const fMaca = findFood("maca");
  const fMamao = findFood("mamao");
  const fMorango = findFood("morango");
  const fTapioca = findFood("tapioca");
  const fCuscuz = findFood("cuscuz");
  const fCastanha = findFood("castanha");
  const fGraoBico = findFood("grao de bico");
  const fWhey = customFoods.find((f) => f.externalId === "custom-whey-isolado") || fIogurte;
  const fSkyr = customFoods.find((f) => f.externalId === "custom-iogurte-skyr") || fIogurte;
  const fPastaAmendoim = customFoods.find((f) => f.externalId === "custom-pasta-amendoim") || fCastanha;
  const fCrepioca = customFoods.find((f) => f.externalId === "custom-crepioca-queijo") || fTapioca;
  const fPanqueca = customFoods.find((f) => f.externalId === "custom-panqueca-banana") || fBanana;
  const fOvernight = customFoods.find((f) => f.externalId === "custom-overnight-oats") || fAveia;
  const fWrap = customFoods.find((f) => f.externalId === "custom-wrap-frango") || fFrango;
  const fCaldo = customFoods.find((f) => f.externalId === "custom-caldo-abobora-frango") || fFrango;
  const fMixCast = customFoods.find((f) => f.externalId === "custom-mix-castanhas") || fCastanha;
  const fSaladaLonga = customFoods.find((f) => f.externalId === "custom-long-stress-name") || fAlface;

  // 7. Anamneses (2 formulários + 15 respostas)
  console.log("📋 Criando formulários e respostas de anamnese...");
  const anamnesisMain = await prisma.anamnesisForm.create({
    data: {
      id: detId("aform", "inicial"),
      title: "Anamnese Nutricional Completa",
      description: "Questionário pré-consulta para mapear rotina, objetivos, saúde digestiva, sono e preferências.",
      active: true,
      questions: [
        { id: "objetivo", type: "text", label: "Qual é o seu principal objetivo agora?" },
        { id: "rotina", type: "text", label: "Como é um dia típico de alimentação (horários e locais)?" },
        { id: "restricoes", type: "text", label: "Tem alergias, intolerâncias ou alimentos que evita?" },
        { id: "atividade", type: "text", label: "Pratica atividade física? Qual, horário e frequência?" },
        { id: "sono", type: "text", label: "Como está a qualidade do sono e nível de estresse?" },
        { id: "intestino", type: "text", label: "Como funciona seu intestino e ingestão diária de água?" },
        { id: "historico", type: "text", label: "Há algum diagnóstico, medicação, suplemento ou exame recente?" },
        { id: "peso", type: "text", label: "Peso e altura atuais aproximados?" },
      ],
    },
  });

  const anamnesisSport = await prisma.anamnesisForm.create({
    data: {
      id: detId("aform", "esportiva"),
      title: "Questionário Esportivo & Performance",
      description: "Mapeamento de volume semanal de treinos, provas alvo, hidratação e suplementação.",
      active: true,
      questions: [
        { id: "modalidade", type: "text", label: "Quais modalidades pratica e há quanto tempo?" },
        { id: "volume", type: "text", label: "Volume semanal de treino (horas / km)?" },
        { id: "provas", type: "text", label: "Possui competições ou provas previstas nos próximos 6 meses?" },
        { id: "suplementos", type: "text", label: "Quais suplementos usa atualmente (creatina, whey, cafeína, gel)?" },
        { id: "sintomas_gi", type: "text", label: "Sente desconforto gastrointestinal durante treinos longos?" },
      ],
    },
  });

  await prisma.anamnesisResponse.create({
    data: {
      formId: anamnesisMain.id,
      patientId: mainPatient.id,
      submittedAt: daysFromNow(-120),
      answers: {
        objetivo: "Reduzir gordura corporal (~5 kg), melhorar disposição no trabalho e ganhar tônus muscular sem cortar vida social.",
        rotina: "Café rápido às 06h30 antes da academia, almoço em marmita às 12h30, lanche beliscando às 16h30, jantar às 20h30.",
        restricoes: "Alergia a camarão e amendoim. Leite integral à noite dá estufamento.",
        atividade: "Musculação 4x/semana às 07h (50 min) e corrida leve 5km aos sábados.",
        sono: "Durmo cerca de 7h por noite, mas acordo cansada quando janto muito tarde.",
        intestino: "Regular (1x/dia), bebo cerca de 1,4L de água — esqueço nos dias de visita a obras.",
        historico: "Exames recentes: ferritina 38, vitamina D 29 ng/mL, perfil lipídico ótimo. Uso creatina 3g/dia.",
        peso: "69,4 kg e 1,66 m",
      },
    },
  });
  await prisma.anamnesisResponse.create({
    data: {
      formId: anamnesisSport.id,
      patientId: mainPatient.id,
      submittedAt: daysFromNow(-28),
      answers: {
        modalidade: "Musculação + corrida recreativa (iniciando planilha para 10km).",
        volume: "4h musculação + 1h30 corrida por semana.",
        provas: "Prova 10km em 3 meses.",
        suplementos: "Creatina 3g/dia e whey isolado pós-treino.",
        sintomas_gi: "Nenhum desconforto quando faço pré-treino leve 40 min antes.",
      },
    },
  });

  for (let i = 1; i < Math.min(activePatients.length, 14); i++) {
    const p = activePatients[i];
    await prisma.anamnesisResponse.create({
      data: {
        formId: i % 4 === 0 ? anamnesisSport.id : anamnesisMain.id,
        patientId: p.id,
        submittedAt: daysFromNow(-10 - i * 6),
        answers:
          i % 4 === 0
            ? {
                modalidade: "Corrida de rua e fortalecimento",
                volume: `${4 + (i % 5)} horas/semana`,
                provas: "Meia maratona no segundo semestre",
                suplementos: "Creatina 5g/dia, carboidrato em gel nos longões",
                sintomas_gi: "Leve desconforto com géis muito doces acima de 15km",
              }
            : {
                objetivo: i % 2 === 0 ? "Recomposição corporal e melhora de exames metabólicos" : "Reeducação alimentar com rotina prática",
                rotina: "Café às 07h30, almoço às 12h30, lanche às 16h, jantar às 20h.",
                restricoes: "Sem restrições severas; preferência por pratos brasileiros simples.",
                atividade: `${2 + (i % 4)}x por semana`,
                sono: "6h30 a 7h30 por noite",
                intestino: "Normal, meta de subir água para 2,5L",
                historico: "Exames anuais atualizados, sem alterações graves.",
                peso: `${62 + (i % 25)} kg`,
              },
      },
    });
  }

  // 8. Consultas (42 agendamentos cobrindo todos os status e pagamentos + Pix + Comprovantes)
  console.log("🗓️  Criando 42 consultas, payloads Pix e comprovantes...");
  const pixConfig = { key: "clinica@apnutri.local", merchantName: "CLINICA APNUTRI", merchantCity: "SAO PAULO" };

  const mainPatientAppointments: Array<{
    key: string;
    type: typeof typePrimeira;
    start: Date;
    status: AppointmentStatus;
    payment: PaymentStatus;
    notes: string;
    withPix?: boolean;
    withProof?: boolean;
    cancelReason?: string;
  }> = [
    {
      key: "mp-past-1",
      type: typePrimeira,
      start: daysFromNow(-115, 9, 0),
      status: AppointmentStatus.COMPLETED,
      payment: PaymentStatus.PAID,
      notes: "Primeira avaliação completa + InBody 270.",
      withPix: true,
      withProof: true,
    },
    {
      key: "mp-past-2",
      type: typeRetorno,
      start: daysFromNow(-78, 10, 0),
      status: AppointmentStatus.COMPLETED,
      payment: PaymentStatus.PAID,
      notes: "Primeiro retorno — ótima redução de cintura (-2,8 cm).",
      withPix: true,
      withProof: true,
    },
    {
      key: "mp-past-3",
      type: typeOnline,
      start: daysFromNow(-42, 18, 0),
      status: AppointmentStatus.COMPLETED,
      payment: PaymentStatus.PAID,
      notes: "Ajuste fino para semana de viagens a trabalho.",
      withPix: true,
    },
    {
      key: "mp-past-4",
      type: typeBia,
      start: daysFromNow(-18, 11, 0),
      status: AppointmentStatus.CANCELLED,
      payment: PaymentStatus.WAIVED,
      notes: "Remarcada por imprevisto em obra.",
      cancelReason: "Imprevisto profissional — reagendado para a semana seguinte",
    },
    {
      key: "mp-upcoming-1",
      type: typeRetorno,
      start: daysFromNow(3, 10, 0),
      status: AppointmentStatus.CONFIRMED,
      payment: PaymentStatus.SUBMITTED,
      notes: "Retorno trimestral + reavaliação de bioimpedância e preparo para prova 10km.",
      withPix: true,
      withProof: true,
    },
    {
      key: "mp-upcoming-2",
      type: typeOnline,
      start: daysFromNow(16, 17, 30),
      status: AppointmentStatus.SCHEDULED,
      payment: PaymentStatus.PENDING,
      notes: "Check-in pré-prova 10km (estratégia de carboidratos).",
      withPix: true,
    },
  ];

  const createdMainAppts = [];
  for (const spec of mainPatientAppointments) {
    const end = new Date(spec.start.getTime() + spec.type.durationMin * 60_000);
    const txid = spec.withPix ? newTxid() : null;
    const pixPayload = spec.withPix
      ? buildPixPayload({
          ...pixConfig,
          amount: spec.type.priceCents / 100,
          txid: txid!,
        })
      : null;

    const appt = await prisma.appointment.create({
      data: {
        id: detId("appt", spec.key),
        patientId: mainPatient.id,
        typeId: spec.type.id,
        start: spec.start,
        end,
        status: spec.status,
        paymentStatus: spec.payment,
        location: spec.type.modality === Modality.ONLINE ? "Google Meet (link enviado 1h antes)" : "Av. Paulista, 1842 — Conj. 1404",
        notes: spec.notes,
        pixPayload,
        pixTxid: txid,
        confirmationStatus: spec.status === AppointmentStatus.CONFIRMED ? "confirmed" : "pending",
        cancelledAt: spec.status === AppointmentStatus.CANCELLED ? daysFromNow(-19) : null,
        cancelReason: spec.cancelReason ?? null,
        reminder24hSentAt: spec.status === AppointmentStatus.COMPLETED ? new Date(spec.start.getTime() - 86400_000) : null,
      },
    });
    createdMainAppts.push(appt);

    if (spec.withProof) {
      const proofPath = await createPixProofImage({
        key: spec.key,
        payerName: mainPatient.name,
        amountLabel: `R$ ${(spec.type.priceCents / 100).toFixed(2).replace(".", ",")}`,
        txid: txid || "APNDEV0001",
        dateLabel: spec.start.toLocaleDateString("pt-BR") + " às 09:42",
      });
      await prisma.paymentProof.create({
        data: {
          appointmentId: appt.id,
          userId: mainPatient.id,
          filePath: proofPath,
          source: Channel.WEB,
        },
      });
    }
  }

  // Consultas de estresse para outros pacientes (passado, HOJE lotado, amanhã, próxima semana)
  const bulkApptSchedule: Array<{
    key: string;
    patientIdx: number;
    type: typeof typePrimeira;
    dayOffset: number;
    hour: number;
    minute: number;
    status: AppointmentStatus;
    payment: PaymentStatus;
    withPix?: boolean;
    withProof?: boolean;
    notes: string;
  }> = [
    // HOJE (agenda cheia para testar visualização do dia!)
    { key: "today-1", patientIdx: 1, type: typePrimeira, dayOffset: 0, hour: 8, minute: 30, status: AppointmentStatus.COMPLETED, payment: PaymentStatus.PAID, withPix: true, withProof: true, notes: "Anamnese SII + ajuste FODMAP." },
    { key: "today-2", patientIdx: 2, type: typeEsportiva, dayOffset: 0, hour: 10, minute: 0, status: AppointmentStatus.CONFIRMED, payment: PaymentStatus.PAID, withPix: true, notes: "Revisão planilha triatlo." },
    { key: "today-3", patientIdx: 3, type: typeOnline, dayOffset: 0, hour: 11, minute: 15, status: AppointmentStatus.CONFIRMED, payment: PaymentStatus.SUBMITTED, withPix: true, withProof: true, notes: "Plantonista — lanches rápidos." },
    { key: "today-4", patientIdx: 4, type: typeRetorno, dayOffset: 0, hour: 14, minute: 0, status: AppointmentStatus.SCHEDULED, payment: PaymentStatus.PENDING, withPix: true, notes: "Monitoramento PA e sódio." },
    { key: "today-5", patientIdx: 5, type: typePrimeira, dayOffset: 0, hour: 15, minute: 15, status: AppointmentStatus.REQUESTED, payment: PaymentStatus.PENDING, withPix: true, notes: "Solicitação via site — doença celíaca." },
    { key: "today-6", patientIdx: 6, type: typeBia, dayOffset: 0, hour: 16, minute: 30, status: AppointmentStatus.CONFIRMED, payment: PaymentStatus.PAID, withPix: true, notes: "BIA controle hipertrofia." },
    { key: "today-7", patientIdx: 7, type: typeOnline, dayOffset: 0, hour: 17, minute: 30, status: AppointmentStatus.SCHEDULED, payment: PaymentStatus.REJECTED, withPix: true, notes: "Comprovante anterior ilegível — reenvio solicitado." },
    // AMANHÃ
    { key: "tom-1", patientIdx: 8, type: typeRetorno, dayOffset: 1, hour: 9, minute: 0, status: AppointmentStatus.CONFIRMED, payment: PaymentStatus.PAID, withPix: true, notes: "Ajuste restaurante por quilo." },
    { key: "tom-2", patientIdx: 9, type: typePrimeira, dayOffset: 1, hour: 10, minute: 30, status: AppointmentStatus.CONFIRMED, payment: PaymentStatus.SUBMITTED, withPix: true, withProof: true, notes: "Pré-natal nutricional 2º trimestre." },
    { key: "tom-3", patientIdx: 10, type: typeRetorno, dayOffset: 1, hour: 14, minute: 0, status: AppointmentStatus.REQUESTED, payment: PaymentStatus.PENDING, withPix: true, notes: "Revisão HbA1c e exames." },
    { key: "tom-4", patientIdx: 11, type: typeEsportiva, dayOffset: 1, hour: 15, minute: 30, status: AppointmentStatus.CONFIRMED, payment: PaymentStatus.PAID, withPix: true, notes: "Estratégia maratona." },
    { key: "tom-5", patientIdx: 12, type: typeOnline, dayOffset: 1, hour: 17, minute: 0, status: AppointmentStatus.SCHEDULED, payment: PaymentStatus.PENDING, withPix: true, notes: "Retorno mensal online." },
    // PRÓXIMOS DIAS
    { key: "nxt-1", patientIdx: 13, type: typeOnline, dayOffset: 2, hour: 9, minute: 30, status: AppointmentStatus.CONFIRMED, payment: PaymentStatus.PAID, withPix: true, notes: "Plano econômico universitário." },
    { key: "nxt-2", patientIdx: 14, type: typeRetorno, dayOffset: 2, hour: 11, minute: 0, status: AppointmentStatus.REQUESTED, payment: PaymentStatus.PENDING, withPix: true, notes: "Aguardando confirmação." },
    { key: "nxt-3", patientIdx: 15, type: typePrimeira, dayOffset: 3, hour: 14, minute: 30, status: AppointmentStatus.CONFIRMED, payment: PaymentStatus.SUBMITTED, withPix: true, withProof: true, notes: "Protocolo SOP." },
    { key: "nxt-4", patientIdx: 16, type: typeEsportiva, dayOffset: 4, hour: 9, minute: 0, status: AppointmentStatus.SCHEDULED, payment: PaymentStatus.PENDING, withPix: true, notes: "Reavaliação dobras cutâneas." },
    { key: "nxt-5", patientIdx: 17, type: typeRetorno, dayOffset: 4, hour: 10, minute: 30, status: AppointmentStatus.CONFIRMED, payment: PaymentStatus.PAID, withPix: true, notes: "Climatério + densitometria." },
    { key: "nxt-6", patientIdx: 1, type: typeRetorno, dayOffset: 6, hour: 9, minute: 0, status: AppointmentStatus.SCHEDULED, payment: PaymentStatus.PENDING, withPix: true, notes: "Retorno 30 dias FODMAP." },
    { key: "nxt-7", patientIdx: 2, type: typeBia, dayOffset: 7, hour: 11, minute: 0, status: AppointmentStatus.CONFIRMED, payment: PaymentStatus.WAIVED, notes: "Cortesia pacote trimestral." },
    { key: "nxt-8", patientIdx: 3, type: typeRetorno, dayOffset: 8, hour: 16, minute: 0, status: AppointmentStatus.REQUESTED, payment: PaymentStatus.PENDING, withPix: true, notes: "Pedido via WhatsApp." },
    { key: "nxt-9", patientIdx: 6, type: typeEsportiva, dayOffset: 10, hour: 10, minute: 0, status: AppointmentStatus.CONFIRMED, payment: PaymentStatus.PAID, withPix: true, notes: "Fase bulking controlado." },
    { key: "nxt-10", patientIdx: 9, type: typeRetorno, dayOffset: 12, hour: 15, minute: 0, status: AppointmentStatus.SCHEDULED, payment: PaymentStatus.PENDING, withPix: true, notes: "Acompanhamento 26 semanas." },
    // HISTÓRICO PASSADO (cobrindo COMPLETED, CANCELLED, NO_SHOW, RESCHEDULED)
    { key: "hist-1", patientIdx: 1, type: typePrimeira, dayOffset: -32, hour: 9, minute: 0, status: AppointmentStatus.COMPLETED, payment: PaymentStatus.PAID, withPix: true, notes: "Primeira consulta concluída." },
    { key: "hist-2", patientIdx: 2, type: typeEsportiva, dayOffset: -28, hour: 14, minute: 0, status: AppointmentStatus.COMPLETED, payment: PaymentStatus.PAID, withPix: true, notes: "Avaliação inicial." },
    { key: "hist-3", patientIdx: 3, type: typePrimeira, dayOffset: -25, hour: 10, minute: 0, status: AppointmentStatus.COMPLETED, payment: PaymentStatus.PAID, withPix: true, notes: "Primeira consulta online." },
    { key: "hist-4", patientIdx: 4, type: typePrimeira, dayOffset: -21, hour: 16, minute: 0, status: AppointmentStatus.COMPLETED, payment: PaymentStatus.PAID, withPix: true, notes: "Avaliação hipertensão." },
    { key: "hist-5", patientIdx: 5, type: typeOnline, dayOffset: -17, hour: 11, minute: 0, status: AppointmentStatus.NO_SHOW, payment: PaymentStatus.PENDING, withPix: true, notes: "Paciente não compareceu." },
    { key: "hist-6", patientIdx: 6, type: typePrimeira, dayOffset: -15, hour: 15, minute: 0, status: AppointmentStatus.COMPLETED, payment: PaymentStatus.PAID, withPix: true, notes: "Primeira consulta esportiva." },
    { key: "hist-7", patientIdx: 7, type: typePrimeira, dayOffset: -12, hour: 9, minute: 30, status: AppointmentStatus.RESCHEDULED, payment: PaymentStatus.PAID, withPix: true, notes: "Remarcada a pedido da paciente." },
    { key: "hist-8", patientIdx: 8, type: typePrimeira, dayOffset: -10, hour: 14, minute: 30, status: AppointmentStatus.COMPLETED, payment: PaymentStatus.PAID, withPix: true, notes: "Anamnese + BIA." },
    { key: "hist-9", patientIdx: 9, type: typeOnline, dayOffset: -7, hour: 10, minute: 0, status: AppointmentStatus.COMPLETED, payment: PaymentStatus.PAID, withPix: true, notes: "Orientações iniciais gestação." },
    { key: "hist-10", patientIdx: 10, type: typePrimeira, dayOffset: -5, hour: 16, minute: 0, status: AppointmentStatus.CANCELLED, payment: PaymentStatus.WAIVED, notes: "Cancelado com 48h de antecedência." },
    { key: "hist-11", patientIdx: 11, type: typeRetorno, dayOffset: -3, hour: 11, minute: 0, status: AppointmentStatus.COMPLETED, payment: PaymentStatus.PAID, withPix: true, notes: "Testes de gel intra-treino." },
    { key: "hist-12", patientIdx: 15, type: typeOnline, dayOffset: -2, hour: 17, minute: 0, status: AppointmentStatus.COMPLETED, payment: PaymentStatus.PAID, withPix: true, notes: "Orientação exames hormonais." },
  ];

  for (const item of bulkApptSchedule) {
    const patient = activePatients[item.patientIdx % activePatients.length];
    const start = daysFromNow(item.dayOffset, item.hour, item.minute);
    const end = new Date(start.getTime() + item.type.durationMin * 60_000);
    const txid = item.withPix ? newTxid() : null;
    const pixPayload = item.withPix
      ? buildPixPayload({ ...pixConfig, amount: item.type.priceCents / 100, txid: txid! })
      : null;

    const appt = await prisma.appointment.create({
      data: {
        id: detId("appt", item.key),
        patientId: patient.id,
        typeId: item.type.id,
        start,
        end,
        status: item.status,
        paymentStatus: item.payment,
        location: item.type.modality === Modality.ONLINE ? "Google Meet" : "Av. Paulista, 1842 — Conj. 1404",
        notes: item.notes,
        pixPayload,
        pixTxid: txid,
        confirmationStatus: item.status === AppointmentStatus.CONFIRMED ? "confirmed" : "pending",
        cancelledAt: item.status === AppointmentStatus.CANCELLED ? daysFromNow(item.dayOffset - 2) : null,
      },
    });

    if (item.withProof) {
      const proofPath = await createPixProofImage({
        key: item.key,
        payerName: patient.name,
        amountLabel: `R$ ${(item.type.priceCents / 100).toFixed(2).replace(".", ",")}`,
        txid: txid || "APNDEV9999",
        dateLabel: start.toLocaleDateString("pt-BR") + " às 08:15",
      });
      await prisma.paymentProof.create({
        data: {
          appointmentId: appt.id,
          userId: patient.id,
          filePath: proofPath,
          source: Channel.WEB,
        },
      });
    }
  }

  // 9. Lista de espera (todos os 5 status)
  console.log("⏳ Criando lista de espera...");
  await prisma.waitlistEntry.createMany({
    data: [
      { patientId: mainPatient.id, typeId: typeBia.id, status: WaitlistStatus.ACTIVE, preferredPeriod: "Manhã (08h às 11h)", notes: "Se abrir encaixe de 20 min antes da prova 10km." },
      { patientId: activePatients[1].id, typeId: typeRetorno.id, status: WaitlistStatus.ACTIVE, preferredPeriod: "Final da tarde (17h às 19h)", notes: "Preferência por terça ou quinta." },
      { patientId: activePatients[4].id, typeId: typePrimeira.id, status: WaitlistStatus.OFFERED, preferredPeriod: "Qualquer horário", offerExpiresAt: daysFromNow(1, 18, 0), notes: "Vaga ofertada via WhatsApp." },
      { patientId: activePatients[7].id, typeId: typeOnline.id, status: WaitlistStatus.ACTIVE, preferredPeriod: "Horário de almoço", notes: "Pode atender online de 12h às 14h." },
      { patientId: activePatients[10].id, typeId: typeRetorno.id, status: WaitlistStatus.ACTIVE, preferredPeriod: "Sábado de manhã", notes: "Apenas sábados." },
      { patientId: activePatients[12].id, typeId: typeOnline.id, status: WaitlistStatus.BOOKED, preferredPeriod: "Tarde", notes: "Converteu em agendamento!" },
      { patientId: activePatients[13].id, typeId: typePrimeira.id, status: WaitlistStatus.EXPIRED, preferredPeriod: "Manhã", offerExpiresAt: daysFromNow(-3), notes: "Oferta expirou sem resposta." },
      { patientId: activePatients[14].id, typeId: typeRetorno.id, status: WaitlistStatus.CANCELLED, preferredPeriod: "Tarde", notes: "Paciente cancelou solicitação." },
    ],
  });

  // 10. Medidas corporais & Bioimpedância + PDFs de laudos + Cálculos energéticos + Metas + Notas clínicas
  console.log("📏 Criando histórico de medidas, bioimpedância, PDFs de laudos, cálculos energéticos e metas...");
  const biaPdf1 = await createClinicalPdf("bia-reports", "mariana-bia-1", "LAUDO BIOIMPEDANCIA INBODY 270 - APNUTRI", [
    "Paciente: Mariana Costa Ferreira  |  Data: 4 meses atras",
    "Altura: 166 cm  |  Peso: 69.8 kg  |  IMC: 25.3 kg/m2",
    "Massa Muscular Esqueletica: 24.8 kg  |  Massa Gorda: 22.9 kg (32.8%)",
    "Gordura Visceral: Nivel 8  |  Agua Corporal Total: 34.1 L",
    "Angulo de Fase (50kHz): 5.9 deg  |  TMB Aparelho: 1410 kcal",
    "Segmentar: Braco Dir 2.3kg | Braco Esq 2.2kg | Tronco 20.1kg | Perna Dir 7.1kg | Perna Esq 7.0kg",
  ]);
  const biaPdf2 = await createClinicalPdf("bia-reports", "mariana-bia-2", "LAUDO BIOIMPEDANCIA INBODY 270 - APNUTRI", [
    "Paciente: Mariana Costa Ferreira  |  Data: 2 meses atras",
    "Altura: 166 cm  |  Peso: 66.9 kg  |  IMC: 24.3 kg/m2",
    "Massa Muscular Esqueletica: 25.6 kg  |  Massa Gorda: 19.6 kg (29.3%)",
    "Gordura Visceral: Nivel 7  |  Agua Corporal Total: 34.8 L",
    "Angulo de Fase (50kHz): 6.2 deg  |  TMB Aparelho: 1435 kcal",
    "Segmentar: Braco Dir 2.4kg | Braco Esq 2.3kg | Tronco 20.6kg | Perna Dir 7.4kg | Perna Esq 7.3kg",
  ]);
  const biaPdf3 = await createClinicalPdf("bia-reports", "mariana-bia-3", "LAUDO BIOIMPEDANCIA INBODY 270 - APNUTRI", [
    "Paciente: Mariana Costa Ferreira  |  Data: Recente (10 dias atras)",
    "Altura: 166 cm  |  Peso: 64.2 kg  |  IMC: 23.3 kg/m2",
    "Massa Muscular Esqueletica: 26.4 kg  |  Massa Gorda: 16.4 kg (25.5%)",
    "Gordura Visceral: Nivel 5  |  Agua Corporal Total: 35.4 L",
    "Angulo de Fase (50kHz): 6.5 deg  |  TMB Aparelho: 1460 kcal",
    "Segmentar: Braco Dir 2.6kg | Braco Esq 2.5kg | Tronco 21.2kg | Perna Dir 7.7kg | Perna Esq 7.6kg",
  ]);

  const marianaMeasuresData = [
    { days: -150, w: 70.6, bf: 33.8, smm: 24.4, waist: 83.5, hip: 105.0, visc: 9, pa: 5.8, src: MeasurementSource.MANUAL, pdf: null, notes: "Avaliação basal pré-acompanhamento." },
    { days: -130, w: 69.8, bf: 32.8, smm: 24.8, waist: 82.2, hip: 104.2, visc: 8, pa: 5.9, src: MeasurementSource.INBODY_CSV, pdf: biaPdf1, notes: "Primeira BIA InBody 270 na clínica." },
    { days: -108, w: 68.7, bf: 31.6, smm: 25.0, waist: 80.8, hip: 103.5, visc: 8, pa: 6.0, src: MeasurementSource.WEB_BLUETOOTH, pdf: null, notes: "Pesagem matinal em jejum via balança BLE." },
    { days: -88, w: 67.8, bf: 30.4, smm: 25.3, waist: 79.4, hip: 102.6, visc: 7, pa: 6.1, src: MeasurementSource.MANUAL, pdf: null, notes: "Avaliação por dobras (Jackson & Pollock 7)." },
    { days: -65, w: 66.9, bf: 29.3, smm: 25.6, waist: 78.1, hip: 101.8, visc: 7, pa: 6.2, src: MeasurementSource.BIA_REPORT_AI, pdf: biaPdf2, notes: "Evolução excelente: +0.8 kg de massa muscular com redução de gordura." },
    { days: -45, w: 65.9, bf: 28.0, smm: 25.9, waist: 76.9, hip: 101.0, visc: 6, pa: 6.3, src: MeasurementSource.WITHINGS, pdf: null, notes: "Sincronização automática balança domiciliar." },
    { days: -28, w: 65.1, bf: 26.8, smm: 26.1, waist: 75.8, hip: 100.4, visc: 6, pa: 6.4, src: MeasurementSource.MANUAL, pdf: null, notes: "Boa resposta ao ajuste de carboidrato pré-treino." },
    { days: -10, w: 64.2, bf: 25.5, smm: 26.4, waist: 74.5, hip: 99.6, visc: 5, pa: 6.5, src: MeasurementSource.INBODY_CSV, pdf: biaPdf3, notes: "Melhor marca histórica de ângulo de fase (6,5°) e gordura visceral nível 5!" },
    { days: -2, w: 63.9, bf: 25.1, smm: 26.5, waist: 74.1, hip: 99.4, visc: 5, pa: 6.6, src: MeasurementSource.WEB_BLUETOOTH, pdf: null, notes: "Controle semanal estável antes do retorno." },
  ];

  let latestMarianaMeasurementId: string | null = null;
  for (const m of marianaMeasuresData) {
    const heightM = 1.66;
    const bmi = round1(m.w / (heightM * heightM));
    const fatMass = round1((m.w * m.bf) / 100);
    const leanMass = round1(m.w - fatMass);
    const created = await prisma.measurement.create({
      data: {
        patientId: mainPatient.id,
        recordedAt: daysFromNow(m.days, 8, 30),
        source: m.src,
        deviceModel: m.src === MeasurementSource.INBODY_CSV || m.src === MeasurementSource.BIA_REPORT_AI ? "InBody 270" : "Fita + Adipômetro Cescorf",
        protocol: "Jackson & Pollock 7",
        weightKg: m.w,
        heightCm: 166,
        waistCm: m.waist,
        hipCm: m.hip,
        neckCm: 33.2,
        chestCm: 91.5,
        armRelaxedCm: 28.4,
        armFlexedCm: 30.2,
        forearmCm: 23.8,
        thighCm: 56.5,
        calfCm: 36.2,
        tricepsMm: round1(18 - (m.days + 150) * 0.028),
        bicepsMm: round1(9.5 - (m.days + 150) * 0.015),
        subscapularMm: round1(16.5 - (m.days + 150) * 0.025),
        suprailiacMm: round1(19.0 - (m.days + 150) * 0.032),
        abdominalMm: round1(23.0 - (m.days + 150) * 0.038),
        thighMm: round1(24.5 - (m.days + 150) * 0.025),
        bodyFatPct: m.bf,
        fatMassKg: fatMass,
        leanMassKg: leanMass,
        skeletalMuscleKg: m.smm,
        totalBodyWaterL: round1(leanMass * 0.73),
        visceralFatLevel: m.visc,
        boneMassKg: 2.8,
        bmrDeviceKcal: Math.round(1380 + m.smm * 3.1),
        phaseAngleDeg: m.pa,
        resistanceOhm: 542,
        reactanceOhm: 61,
        segmentalData: {
          rightArmKg: round1(2.2 + (m.smm - 24.4) * 0.18),
          leftArmKg: round1(2.1 + (m.smm - 24.4) * 0.18),
          trunkKg: round1(20.0 + (m.smm - 24.4) * 0.55),
          rightLegKg: round1(7.0 + (m.smm - 24.4) * 0.32),
          leftLegKg: round1(6.9 + (m.smm - 24.4) * 0.32),
        },
        bmi,
        whr: round1((m.waist / m.hip) * 10) / 10,
        whtr: round1((m.waist / 166) * 10) / 10,
        reportFilePath: m.pdf,
        notes: m.notes,
      },
    });
    latestMarianaMeasurementId = created.id;
  }

  // Medidas para outros pacientes
  for (let i = 1; i < Math.min(activePatients.length, 13); i++) {
    const p = activePatients[i];
    const baseW = 60 + (i * 5) % 34;
    const hCm = i % 2 === 0 ? 176 : 164;
    for (let k = 0; k < 3; k++) {
      const w = round1(baseW - k * 1.4);
      const bf = round1(28 - k * 1.3 + (i % 5));
      const smm = round1(w * 0.41 + k * 0.3);
      await prisma.measurement.create({
        data: {
          patientId: p.id,
          recordedAt: daysFromNow(-60 + k * 25, 9, 0),
          source: k === 2 ? MeasurementSource.INBODY_CSV : MeasurementSource.MANUAL,
          deviceModel: k === 2 ? "InBody 270" : "Avaliação clínica",
          weightKg: w,
          heightCm: hCm,
          waistCm: round1(84 - k * 1.8 + (i % 6)),
          hipCm: round1(101 - k * 1.1),
          bodyFatPct: bf,
          fatMassKg: round1((w * bf) / 100),
          leanMassKg: round1(w * (1 - bf / 100)),
          skeletalMuscleKg: smm,
          visceralFatLevel: 6 + (i % 4) - k,
          phaseAngleDeg: round1(5.8 + k * 0.2),
          bmi: round1(w / ((hCm / 100) * (hCm / 100))),
          notes: k === 2 ? "Evolução dentro do esperado para a fase." : "Medida de acompanhamento.",
        },
      });
    }
  }

  // Cálculos energéticos
  const calcMariana = await prisma.energyCalculation.create({
    data: {
      patientId: mainPatient.id,
      measurementId: latestMarianaMeasurementId,
      formula: "mifflin",
      activityFactor: 1.55,
      injuryFactor: 1.0,
      goalDeltaKcal: -250,
      bmrKcal: 1412,
      tdeeKcal: 2189,
      targetKcal: 1940,
      proteinG: 132,
      carbsG: 215,
      fatG: 58,
      fiberG: 30,
      waterMl: 2400,
      notes: "Déficit leve preservando massa magra + suporte para 10km (2,0g/kg proteína).",
      createdAt: daysFromNow(-10),
    },
  });
  await prisma.energyCalculation.create({
    data: {
      patientId: mainPatient.id,
      formula: "cunningham",
      activityFactor: 1.55,
      injuryFactor: 1.0,
      goalDeltaKcal: -300,
      bmrKcal: 1485,
      tdeeKcal: 2302,
      targetKcal: 2000,
      proteinG: 136,
      carbsG: 222,
      fatG: 60,
      fiberG: 28,
      waterMl: 2300,
      notes: "Cálculo comparativo por MLG da InBody.",
      createdAt: daysFromNow(-65),
    },
  });

  for (let i = 1; i < 10; i++) {
    await prisma.energyCalculation.create({
      data: {
        patientId: activePatients[i].id,
        formula: i % 2 === 0 ? "mifflin" : "harris",
        activityFactor: 1.45 + (i % 3) * 0.15,
        goalDeltaKcal: i % 3 === 0 ? 250 : -300,
        bmrKcal: 1450 + i * 45,
        tdeeKcal: 2150 + i * 70,
        targetKcal: 1850 + i * 65,
        proteinG: 120 + i * 6,
        carbsG: 195 + i * 10,
        fatG: 55 + i * 2,
        fiberG: 28,
        waterMl: 2200 + i * 100,
        createdAt: daysFromNow(-15 - i * 2),
      },
    });
  }

  // Metas clínicas
  await prisma.goal.createMany({
    data: [
      { patientId: mainPatient.id, title: "Atingir 24% de gordura corporal preservando >26 kg de massa muscular", target: "24% GC · >26 kg MME", status: "active", dueDate: daysFromNow(45) },
      { patientId: mainPatient.id, title: "Bater 2,4 L de água em pelo menos 6 dias da semana", target: "2.400 ml/dia", status: "active", dueDate: daysFromNow(30) },
      { patientId: mainPatient.id, title: "Garantir >= 25g de proteína no café da manhã e lanche da tarde", target: "25–30g/refeição", status: "active", dueDate: daysFromNow(30) },
      { patientId: mainPatient.id, title: "Reduzir circunferência da cintura abaixo de 76 cm", target: "74,1 cm alcançado!", status: "completed", dueDate: daysFromNow(-15) },
      { patientId: mainPatient.id, title: "Preparar marmitas no domingo para 4 almoços úteis", target: "4 marmitas/sem", status: "completed", dueDate: daysFromNow(-30) },
      ...activePatients.slice(1, 10).flatMap((p, idx) => [
        { patientId: p.id, title: idx % 2 === 0 ? "Aumentar consumo de fibras para 30g/dia" : "Regularizar 4 refeições estruturadas por dia", target: idx % 2 === 0 ? "30g fibras" : "4 ref/dia", status: "active", dueDate: daysFromNow(35) },
        { patientId: p.id, title: "Hidratação mínima diária constante", target: `${2200 + idx * 100} ml/dia`, status: idx % 3 === 0 ? "completed" : "active", dueDate: daysFromNow(20) },
      ]),
    ],
  });

  // Notas clínicas (privadas + compartilhadas)
  await prisma.clinicalNote.createMany({
    data: [
      {
        patientId: mainPatient.id,
        authorId: nutriUser.id,
        appointmentId: createdMainAppts[0].id,
        private: true,
        createdAt: daysFromNow(-115),
        body: "Primeira consulta: paciente relata rotina corrida com visitas a obras 2x/sem. Histórico de alergia leve a camarão/amendoim. Estratégia inicial: não restringir carboidratos no pré-treino, estruturar lanche proteico portátil e elevar aporte hídrico gradualmente.",
      },
      {
        patientId: mainPatient.id,
        authorId: nutriUser.id,
        appointmentId: createdMainAppts[1].id,
        private: true,
        createdAt: daysFromNow(-78),
        body: "Retorno 1: Excelente adesão (~85%). Perdeu 2,9 kg com ganho de 0,8 kg de massa muscular esquelética. Relata melhora nítida do sono após adiantar o jantar para 19h45. Mantida suplementação de creatina 3g e iniciado ajuste de vitamina D (prescrição médica acompanhada).",
      },
      {
        patientId: mainPatient.id,
        authorId: nutriUser.id,
        appointmentId: createdMainAppts[2].id,
        private: false,
        createdAt: daysFromNow(-42),
        body: "Resumo da consulta online: ajustamos o café da manhã pré-treino e incluímos 3 opções de troca para dias de almoço fora de casa. Continue enviando foto do prato quando tiver dúvida de porção!",
      },
      {
        patientId: mainPatient.id,
        authorId: nutriAux.id,
        private: true,
        createdAt: daysFromNow(-10),
        body: "Laudo InBody importado e conferido: ângulo de fase subiu de 5,9° para 6,5° e gordura visceral caiu para nível 5. Pronta para incluir protocolo específico de preparação 10km no próximo retorno.",
      },
      ...activePatients.slice(1, 10).map((p, idx) => ({
        patientId: p.id,
        authorId: idx % 2 === 0 ? nutriUser.id : nutriAux.id,
        private: true,
        createdAt: daysFromNow(-5 - idx * 3),
        body: `Evolução clínica de ${p.name.split(" ")[0]}: boa aderência ao plano atual, exames dentro da meta, ajustado lanche da tarde para aumentar saciedade e reduzir beliscos noturnos.`,
      })),
    ],
  });

  // 11. Planos alimentares (Paciente principal com 4 planos + 9 outros pacientes + 6 Templates!)
  console.log("🍽️  Criando planos alimentares estruturados, substituições, receitas, PDFs e 6 templates...");

  const planPdfPath = await createClinicalPdf("plans", "mariana-plano-ativo", "PLANO ALIMENTAR PERSONALIZADO - APNUTRI", [
    "Paciente: Mariana Costa Ferreira  |  Nutricionista: Dra. Angela Pantoja (CRN-3 48291)",
    "Meta diaria: 1940 kcal | Proteina: 132g | Carboidratos: 215g | Gorduras: 58g | Agua: 2400 ml",
    "--------------------------------------------------------------------------------",
    "06:30 Pre-treino / Cafe da manha: Crepioca proteica + Mamao + Aveia + Cafe sem acucar",
    "09:45 Colacao pos-treino: Whey isolado + Banana prata + Chia",
    "12:45 Almoco: Arroz integral + Feijao carioca + Peito de frango grelhado + Brocolis + Salada + Azeite",
    "16:15 Lanche da tarde: Iogurte Skyr + Morangos + Granola/Aveia + Castanhas",
    "19:45 Jantar: File de tilapia ou salmao + Batata-doce assada + Legumes salteados + Azeite",
    "21:45 Ceia opcional: Cha de camomila + Iogurte natural ou fruta leve",
    "--------------------------------------------------------------------------------",
    "Consulte todas as substituicoes e a lista de compras offline no aplicativo Apnutri.",
  ]);

  type MealSeedItem = {
    food: typeof fArroz;
    grams: number;
    quantity: number;
    notes?: string;
    subs?: Array<{ food: typeof fArroz; grams: number; quantity: number }>;
  };

  async function createStructuredPlan(opts: {
    key: string;
    patientId: string | null;
    calculationId?: string | null;
    title: string;
    notes: string;
    bodyMd?: string;
    filePath?: string | null;
    isTemplate?: boolean;
    isActive?: boolean;
    publishedAt?: Date | null;
    sentWhatsappAt?: Date | null;
    targets: { kcal: number; prot: number; carb: number; fat: number; fiber: number; water: number };
    recipes?: Array<{ title: string; prepTimeMin: number; ingredients: string[]; steps: string[]; tip?: string }>;
    meals: Array<{ name: string; time: string; notes?: string; items: MealSeedItem[] }>;
  }) {
    return prisma.mealPlan.create({
      data: {
        id: detId("plan", opts.key),
        patientId: opts.patientId,
        calculationId: opts.calculationId ?? null,
        title: opts.title,
        notes: opts.notes,
        bodyMd: opts.bodyMd ?? null,
        filePath: opts.filePath ?? null,
        isTemplate: Boolean(opts.isTemplate),
        isActive: Boolean(opts.isActive),
        publishedAt: opts.publishedAt ?? null,
        sentWhatsappAt: opts.sentWhatsappAt ?? null,
        targetKcal: opts.targets.kcal,
        targetProteinG: opts.targets.prot,
        targetCarbsG: opts.targets.carb,
        targetFatG: opts.targets.fat,
        targetFiberG: opts.targets.fiber,
        waterMl: opts.targets.water,
        recipesJson: opts.recipes ? { recipes: opts.recipes } : undefined,
        meals: {
          create: opts.meals.map((meal, mIdx) => ({
            name: meal.name,
            time: meal.time,
            notes: meal.notes ?? null,
            sortOrder: mIdx,
            items: {
              create: meal.items.map((it, iIdx) => {
                const defMeasure = it.food.measures.find((m) => m.isDefault) || it.food.measures[0];
                return {
                  foodId: it.food.id,
                  measureId: defMeasure?.id ?? null,
                  quantity: it.quantity,
                  grams: it.grams,
                  notes: it.notes ?? null,
                  sortOrder: iIdx,
                  substitutions: it.subs
                    ? {
                        create: it.subs.map((s) => {
                          const sm = s.food.measures.find((m) => m.isDefault) || s.food.measures[0];
                          return {
                            foodId: s.food.id,
                            measureId: sm?.id ?? null,
                            quantity: s.quantity,
                            grams: s.grams,
                          };
                        }),
                      }
                    : undefined,
                };
              }),
            },
          })),
        },
      },
    });
  }

  // Plano ATIVO e super completo da Mariana (paciente@apnutri.local)
  await createStructuredPlan({
    key: "mariana-active",
    patientId: mainPatient.id,
    calculationId: calcMariana.id,
    title: "Protocolo Recomposição + Preparo 10km (Fase 3)",
    notes: "Plano atualizado com foco em saciedade no meio da tarde, pré-treino leve e 100% livre de amendoim e camarão.",
    bodyMd:
      "### Orientações Gerais\n- **Hidratação:** 2,4L/dia (leve garrafa de 700ml nos dias de visita a obra).\n- **Creatina:** 3g/dia em qualquer refeição, inclusive finais de semana.\n- **Refeição livre consciente:** 1 a 2 refeições na semana com atenção à saciedade, sem compensações restritivas no dia seguinte.",
    filePath: planPdfPath,
    isActive: true,
    publishedAt: daysFromNow(-8),
    sentWhatsappAt: daysFromNow(-8),
    targets: { kcal: 1940, prot: 132, carb: 215, fat: 58, fiber: 30, water: 2400 },
    recipes: [
      {
        title: "Panqueca Proteica de Banana com Aveia e Canela",
        prepTimeMin: 10,
        ingredients: ["1 banana prata bem madura", "2 ovos inteiros", "2 colheres de sopa de aveia em flocos finos", "1 pitada generosa de canela", "1 fio de azeite para untar"],
        steps: [
          "Amasse bem a banana com um garfo até formar um purê liso.",
          "Misture os ovos, a aveia e a canela até homogeneizar.",
          "Aqueça uma frigideira antiaderente em fogo baixo e doure por 2 minutos de cada lado tampada.",
        ],
        tip: "Sirva com 2 colheres de iogurte Skyr e morangos picados para elevar a proteína.",
      },
      {
        title: "Overnight Oats de Frutas Vermelhas (pronto em 3 min à noite)",
        prepTimeMin: 5,
        ingredients: ["3 colheres de sopa de aveia", "1 pote de iogurte Skyr natural", "1/2 scoop de whey baunilha", "1 colher de sopa de chia", "5 morangos picados"],
        steps: [
          "Misture o iogurte, whey, aveia e chia em um pote de vidro com tampa.",
          "Cubra com os morangos picados e deixe na geladeira durante a noite.",
          "Consuma gelado no café ou leve na bolsa térmica para a obra.",
        ],
        tip: "Dura até 3 dias bem fechado na geladeira — ótimo para preparar em lote no domingo.",
      },
      {
        title: "Frango Desfiado Cremoso com Ricota e Ervas (para marmita ou wrap)",
        prepTimeMin: 25,
        ingredients: ["500g de peito de frango cozido e desfiado", "3 colheres de creme de ricota light", "1 tomate sem sementes picado", "Cebolinha, cúrcuma, páprica defumada e sal a gosto"],
        steps: [
          "Refogue rapidamente o tomate e temperos em um fio de azeite.",
          "Adicione o frango desfiado e desligue o fogo antes de incorporar o creme de ricota.",
          "Porcione em 4 potes de 140g para a semana.",
        ],
      },
      {
        title: "Salmão ou Tilápia Assada em Papelote com Legumes",
        prepTimeMin: 20,
        ingredients: ["150g de filé de peixe", "1 xícara de brócolis e cenoura em tiras", "Rodelas de limão siciliano", "1 colher de chá de azeite e alecrim"],
        steps: [
          "Disponha o peixe e os legumes sobre papel manteiga.",
          "Tempere com limão, sal, pimenta, alecrim e azeite; feche formando um envelope.",
          "Asse a 200°C (ou AirFryer a 180°C) por 15 minutos.",
        ],
      },
    ],
    meals: [
      {
        name: "Café da manhã (Pré-treino)",
        time: "06:30",
        notes: "Consumir 35–45 min antes da musculação. Sem lactose.",
        items: [
          {
            food: fCrepioca,
            grams: 155,
            quantity: 1,
            notes: "Preparar na frigideira antiaderente",
            subs: [
              { food: fPanqueca, grams: 120, quantity: 1 },
              { food: fPao, grams: 50, quantity: 2 },
            ],
          },
          {
            food: fMamao,
            grams: 140,
            quantity: 1,
            subs: [
              { food: fBanana, grams: 80, quantity: 1 },
              { food: fMorango, grams: 150, quantity: 1 },
            ],
          },
          {
            food: fAveia,
            grams: 20,
            quantity: 1.5,
            notes: "Polvilhar sobre a fruta",
            subs: [{ food: fCuscuz, grams: 80, quantity: 1 }],
          },
        ],
      },
      {
        name: "Lanche da manhã (Pós-treino)",
        time: "09:45",
        notes: "Rápido para levar na mochila.",
        items: [
          {
            food: fWhey,
            grams: 30,
            quantity: 1,
            notes: "Bater com 200 ml de água gelada",
            subs: [{ food: fSkyr, grams: 150, quantity: 1 }],
          },
          {
            food: fBanana,
            grams: 90,
            quantity: 1,
            subs: [{ food: fMaca, grams: 130, quantity: 1 }],
          },
        ],
      },
      {
        name: "Almoço",
        time: "12:45",
        notes: "Montar metade do prato com vegetais crus/cozidos.",
        items: [
          {
            food: fArroz,
            grams: 130,
            quantity: 4,
            subs: [
              { food: fBatataDoce, grams: 150, quantity: 1 },
              { food: fCuscuz, grams: 120, quantity: 1 },
            ],
          },
          {
            food: fFeijao,
            grams: 90,
            quantity: 1,
            subs: [{ food: fGraoBico, grams: 80, quantity: 1 }],
          },
          {
            food: fFrango,
            grams: 140,
            quantity: 1.4,
            notes: "Grelhado ou desfiado com ervas",
            subs: [
              { food: fPatinho, grams: 130, quantity: 1 },
              { food: fTilapia, grams: 160, quantity: 1 },
            ],
          },
          {
            food: fBrocolis,
            grams: 90,
            quantity: 1,
            subs: [{ food: fAlface, grams: 60, quantity: 1 }],
          },
          {
            food: fTomate,
            grams: 80,
            quantity: 1,
          },
          {
            food: fAzeite,
            grams: 8,
            quantity: 1,
            notes: "Regar a salada após pronta",
            subs: [{ food: fAbacate, grams: 50, quantity: 1 }],
          },
        ],
      },
      {
        name: "Lanche da tarde",
        time: "16:15",
        notes: "Alta saciedade para evitar fome excessiva à noite.",
        items: [
          {
            food: fSkyr,
            grams: 150,
            quantity: 1,
            subs: [
              { food: fIogurte, grams: 170, quantity: 1 },
              { food: fWrap, grams: 180, quantity: 1 },
            ],
          },
          {
            food: fMorango,
            grams: 120,
            quantity: 1,
            subs: [{ food: fMaca, grams: 130, quantity: 1 }],
          },
          {
            food: fMixCast,
            grams: 20,
            quantity: 0.8,
            notes: "Sem amendoim (atenção à alergia!)",
            subs: [{ food: fCastanha, grams: 15, quantity: 3 }],
          },
        ],
      },
      {
        name: "Jantar",
        time: "19:45",
        notes: "Refeição leve para otimizar a qualidade do sono.",
        items: [
          {
            food: fTilapia,
            grams: 150,
            quantity: 1.5,
            subs: [
              { food: fSalmao, grams: 120, quantity: 1 },
              { food: fOvo, grams: 150, quantity: 3 },
            ],
          },
          {
            food: fBatataDoce,
            grams: 130,
            quantity: 1,
            subs: [
              { food: fArroz, grams: 110, quantity: 3 },
              { food: fCaldo, grams: 300, quantity: 1 },
            ],
          },
          {
            food: fAlface,
            grams: 60,
            quantity: 1,
          },
          {
            food: fAzeite,
            grams: 8,
            quantity: 1,
          },
        ],
      },
      {
        name: "Ceia (Opcional)",
        time: "21:45",
        notes: "Somente se sentir fome antes de dormir.",
        items: [
          {
            food: fOvernight,
            grams: 120,
            quantity: 0.5,
            subs: [{ food: fMaca, grams: 130, quantity: 1 }],
          },
        ],
      },
    ],
  });

  // Planos históricos e rascunho da Mariana
  await createStructuredPlan({
    key: "mariana-phase-2",
    patientId: mainPatient.id,
    title: "Protocolo Recomposição Corporal — Fase 2 (Anterior)",
    notes: "Fase intermediária cumprida com ótima resposta.",
    isActive: false,
    publishedAt: daysFromNow(-65),
    targets: { kcal: 1850, prot: 125, carb: 200, fat: 56, fiber: 28, water: 2200 },
    meals: [
      { name: "Café da manhã", time: "07:00", items: [{ food: fPao, grams: 50, quantity: 2 }, { food: fOvo, grams: 100, quantity: 2 }, { food: fMamao, grams: 140, quantity: 1 }] },
      { name: "Almoço", time: "12:30", items: [{ food: fArroz, grams: 110, quantity: 3 }, { food: fFeijao, grams: 80, quantity: 1 }, { food: fFrango, grams: 130, quantity: 1 }] },
      { name: "Jantar", time: "20:00", items: [{ food: fCaldo, grams: 300, quantity: 1 }, { food: fQueijo, grams: 40, quantity: 1 }] },
    ],
  });

  await createStructuredPlan({
    key: "mariana-draft-race",
    patientId: mainPatient.id,
    title: "Rascunho — Semana de Carb-Loading Prova 10km",
    notes: "Em construção para publicar 7 dias antes da prova.",
    isActive: false,
    publishedAt: null,
    targets: { kcal: 2250, prot: 125, carb: 310, fat: 52, fiber: 24, water: 2800 },
    meals: [
      { name: "Café pré-prova", time: "05:30", items: [{ food: fPao, grams: 75, quantity: 3 }, { food: fBanana, grams: 100, quantity: 1 }] },
      { name: "Almoço pré-prova", time: "12:30", items: [{ food: fArroz, grams: 180, quantity: 5 }, { food: fFrango, grams: 140, quantity: 1 }] },
    ],
  });

  // Planos para outros pacientes ativos
  for (let i = 1; i < 9; i++) {
    const p = activePatients[i];
    await createStructuredPlan({
      key: `pat-plan-${i}`,
      patientId: p.id,
      title: `Plano Alimentar Individualizado — ${p.name.split(" ")[0]}`,
      notes: "Plano personalizado conforme anamnese e objetivos atuais.",
      isActive: true,
      publishedAt: daysFromNow(-5 - i * 3),
      targets: { kcal: 1750 + i * 110, prot: 115 + i * 8, carb: 190 + i * 12, fat: 54 + i * 3, fiber: 28, water: 2300 },
      meals: [
        { name: "Café da manhã", time: "07:30", items: [{ food: fOvo, grams: 100, quantity: 2 }, { food: fPao, grams: 50, quantity: 2 }, { food: fBanana, grams: 90, quantity: 1 }] },
        { name: "Almoço", time: "12:30", items: [{ food: fArroz, grams: 130, quantity: 4 }, { food: fFeijao, grams: 90, quantity: 1 }, { food: i % 2 === 0 ? fFrango : fPatinho, grams: 140, quantity: 1 }, { food: fBrocolis, grams: 80, quantity: 1 }] },
        { name: "Lanche da tarde", time: "16:30", items: [{ food: fIogurte, grams: 170, quantity: 1 }, { food: fAveia, grams: 25, quantity: 2 }] },
        { name: "Jantar", time: "20:00", items: [{ food: fTilapia, grams: 150, quantity: 1 }, { food: fBatataDoce, grams: 140, quantity: 1 }, { food: fTomate, grams: 80, quantity: 1 }] },
      ],
    });
  }

  // 6 Templates reutilizáveis da clínica
  const templateSpecs = [
    { key: "tpl-emagrecimento-1600", title: "Emagrecimento Feminino Equilibrado (1.600 kcal)", kcal: 1600, prot: 115, carb: 165, fat: 50 },
    { key: "tpl-hipertrofia-2800", title: "Hipertrofia Masculina Limpa (2.800 kcal)", kcal: 2800, prot: 185, carb: 350, fat: 72 },
    { key: "tpl-lowcarb-1750", title: "Low Carb Moderado & Resistência Insulínica (1.750 kcal)", kcal: 1750, prot: 135, carb: 110, fat: 82 },
    { key: "tpl-vegetariano-1900", title: "Ovolactovegetariano Proteico (1.900 kcal)", kcal: 1900, prot: 110, carb: 230, fat: 58 },
    { key: "tpl-nordestino-1850", title: "Reeducação Regional Nordestina (1.850 kcal)", kcal: 1850, prot: 125, carb: 215, fat: 54 },
    { key: "tpl-gestante-2200", title: "Protocolo Gestante 2º Trimestre (2.200 kcal)", kcal: 2200, prot: 120, carb: 270, fat: 68 },
  ];
  for (const tpl of templateSpecs) {
    await createStructuredPlan({
      key: tpl.key,
      patientId: null,
      title: tpl.title,
      notes: "Template base da clínica pronto para clonar e individualizar no prontuário.",
      isTemplate: true,
      targets: { kcal: tpl.kcal, prot: tpl.prot, carb: tpl.carb, fat: tpl.fat, fiber: 30, water: 2500 },
      meals: [
        { name: "Café da manhã", time: "07:00", items: [{ food: fCrepioca, grams: 155, quantity: 1 }, { food: fMamao, grams: 140, quantity: 1 }] },
        { name: "Lanche da manhã", time: "10:00", items: [{ food: fMaca, grams: 130, quantity: 1 }, { food: fCastanha, grams: 15, quantity: 3 }] },
        { name: "Almoço", time: "12:45", items: [{ food: fArroz, grams: 130, quantity: 4 }, { food: fFeijao, grams: 90, quantity: 1 }, { food: fFrango, grams: 140, quantity: 1 }, { food: fSaladaLonga, grams: 150, quantity: 0.5 }] },
        { name: "Lanche da tarde", time: "16:30", items: [{ food: fSkyr, grams: 150, quantity: 1 }, { food: fAveia, grams: 25, quantity: 2 }] },
        { name: "Jantar", time: "20:00", items: [{ food: fSalmao, grams: 130, quantity: 1 }, { food: fBatataDoce, grams: 150, quantity: 1 }, { food: fBrocolis, grams: 100, quantity: 1 }] },
      ],
    });
  }

  // 12. Feed de Pratos & Cardápio Diário (21 DISH nos 6 horários + 11 editorial + 2 arquivados + 2 rascunhos + imagens!)
  console.log("🥗 Gerando 36 posts do Feed & Cardápio Diário com fotos WebP, ingredientes e interações...");
  const dishSpecs: Array<{
    key: string;
    slot: MealSlot;
    title: string;
    pinned?: boolean;
    archived?: boolean;
    published?: boolean;
    portionLabel: string;
    servings: number;
    prepTimeMin: number;
    tags: string[];
    bodyMd: string;
    visual: Omit<DishVisualSpec, "key" | "title" | "kcal" | "proteinG">;
    ingredients: Array<{ food: typeof fArroz; grams: number; qty: number }>;
  }> = [
    // BREAKFAST (4)
    {
      key: "dish-bf-1",
      slot: MealSlot.BREAKFAST,
      pinned: true,
      title: "Crepioca Dourada com Queijo Minas, Chia e Mamão com Aveia",
      portionLabel: "1 prato completo",
      servings: 1,
      prepTimeMin: 10,
      tags: ["Rico em proteína", "Rápido", "Sem glúten", "Pré-treino"],
      bodyMd: "Combinação clássica para começar o dia com energia estável e saciedade prolongada.\n\n**Modo de preparo:**\n1. Bata 2 ovos com 2 colheres de goma de tapioca e 1 colher de chá de chia.\n2. Doure em fogo baixo, recheie com queijo minas e dobre ao meio.\n3. Sirva acompanhado de mamão picado com aveia e canela.",
      visual: { subtitle: "CAFÉ DA MANHÃ", bgA: "#F4D6B0", bgB: "#D89A63", plateColor: "#FFFBF3", primaryColor: "#E8B659", secondaryColor: "#E68249", accentColor: "#F2D27A", herbColor: "#4D8A57", style: "plate" },
      ingredients: [{ food: fCrepioca, grams: 155, qty: 1 }, { food: fMamao, grams: 140, qty: 1 }, { food: fAveia, grams: 20, qty: 1.5 }],
    },
    {
      key: "dish-bf-2",
      slot: MealSlot.BREAKFAST,
      title: "Overnight Oats Proteico de Frutas Vermelhas & Chia",
      portionLabel: "1 pote 240g",
      servings: 1,
      prepTimeMin: 5,
      tags: ["Rico em fibras", "Alta saciedade", "Rápido", "Vegetariano"],
      bodyMd: "Ideal para manhãs corridas! Deixe montado na geladeira à noite e leve na bolsa térmica.\n\nExcelente combinação de fibras solúveis (beta-glucanas da aveia) com proteína de alto valor biológico.",
      visual: { subtitle: "CAFÉ DA MANHÃ", bgA: "#F3D3D8", bgB: "#B8667B", plateColor: "#FFFDF9", primaryColor: "#EFE6D8", secondaryColor: "#C8425B", accentColor: "#7F3B5C", herbColor: "#4A8453", style: "bowl" },
      ingredients: [{ food: fOvernight, grams: 240, qty: 1 }, { food: fMorango, grams: 80, qty: 1 }],
    },
    {
      key: "dish-bf-3",
      slot: MealSlot.BREAKFAST,
      title: "Toast Integral de Abacate, Ovos Mexidos Cremosos e Tomate Confit",
      portionLabel: "2 fatias montadas",
      servings: 1,
      prepTimeMin: 12,
      tags: ["Alta saciedade", "Vegetariano", "Rico em proteína"],
      bodyMd: "Gorduras monoinsaturadas do abacate aliadas a ovos mexidos em fogo bem baixo para máxima cremosidade.",
      visual: { subtitle: "CAFÉ DA MANHÃ", bgA: "#DCEBD6", bgB: "#6D9B6E", plateColor: "#FFFDF7", primaryColor: "#C9935B", secondaryColor: "#76A853", accentColor: "#F2C14E", herbColor: "#3A6E43", style: "board" },
      ingredients: [{ food: fPao, grams: 50, qty: 2 }, { food: fOvo, grams: 100, qty: 2 }, { food: fAbacate, grams: 60, qty: 1 }, { food: fTomate, grams: 50, qty: 1 }],
    },
    {
      key: "dish-bf-4",
      slot: MealSlot.BREAKFAST,
      title: "Cuscuz Nordestino com Ovos Caipiras e Queijo Coalho Grelhado",
      portionLabel: "1 porção individual",
      servings: 1,
      prepTimeMin: 15,
      tags: ["Sem glúten", "Pré-treino", "Rico em proteína"],
      bodyMd: "Café da manhã afetivo, super nutritivo e com excelente digestibilidade antes de treinos matinais.",
      visual: { subtitle: "CAFÉ DA MANHÃ", bgA: "#F7E4B4", bgB: "#C98B3E", plateColor: "#FFFDF8", primaryColor: "#E8B73E", secondaryColor: "#F5E2A8", accentColor: "#C46D3B", herbColor: "#4E824B", style: "bowl" },
      ingredients: [{ food: fCuscuz, grams: 110, qty: 1 }, { food: fOvo, grams: 100, qty: 2 }, { food: fQueijo, grams: 40, qty: 1 }],
    },
    // MORNING_SNACK (3)
    {
      key: "dish-ms-1",
      slot: MealSlot.MORNING_SNACK,
      pinned: true,
      title: "Shake Pós-Treino de Whey Baunilha com Banana Congelada e Canela",
      portionLabel: "1 copo 320ml",
      servings: 1,
      prepTimeMin: 3,
      tags: ["Pós-treino", "Rico em proteína", "Rápido", "Sem glúten"],
      bodyMd: "Bata com 4 pedras de gelo para textura cremosa de milkshake sem adição de açúcar.",
      visual: { subtitle: "LANCHE DA MANHÃ", bgA: "#F2E9D2", bgB: "#B59C6B", plateColor: "#FFFDF8", primaryColor: "#F2E4C6", secondaryColor: "#D6B77B", accentColor: "#A97845", herbColor: "#4A7D50", style: "cup" },
      ingredients: [{ food: fWhey, grams: 30, qty: 1 }, { food: fBanana, grams: 90, qty: 1 }],
    },
    {
      key: "dish-ms-2",
      slot: MealSlot.MORNING_SNACK,
      title: "Maçã Crocante em Fatias com Mix de Castanhas Torradas",
      portionLabel: "1 porção de bolso",
      servings: 1,
      prepTimeMin: 2,
      tags: ["Rápido", "Rico em fibras", "Sem lactose", "Sem glúten"],
      bodyMd: "Lanche prático que não precisa de refrigeração — perfeito para reuniões ou trânsito.",
      visual: { subtitle: "LANCHE DA MANHÃ", bgA: "#F8E3D8", bgB: "#C76850", plateColor: "#FFFDF9", primaryColor: "#D85346", secondaryColor: "#9E6D3B", accentColor: "#EBC074", herbColor: "#4B8652", style: "board" },
      ingredients: [{ food: fMaca, grams: 130, qty: 1 }, { food: fMixCast, grams: 20, qty: 0.8 }],
    },
    {
      key: "dish-ms-3",
      slot: MealSlot.MORNING_SNACK,
      title: "Parfait de Iogurte Skyr com Morangos Frescos e Aveia",
      portionLabel: "1 taça 260g",
      servings: 1,
      prepTimeMin: 4,
      tags: ["Rico em proteína", "Alta saciedade", "Vegetariano"],
      bodyMd: "Camadas de Skyr natural, morangos picados e aveia em flocos grossos.",
      visual: { subtitle: "LANCHE DA MANHÃ", bgA: "#F5D9DE", bgB: "#C9697C", plateColor: "#FFFDF8", primaryColor: "#FAF6EE", secondaryColor: "#D94A5A", accentColor: "#D4A359", herbColor: "#4D8A57", style: "bowl" },
      ingredients: [{ food: fSkyr, grams: 150, qty: 1 }, { food: fMorango, grams: 100, qty: 1 }, { food: fAveia, grams: 15, qty: 1 }],
    },
    // LUNCH (4)
    {
      key: "dish-lu-1",
      slot: MealSlot.LUNCH,
      pinned: true,
      title: "Prato Brasileiro Completo: Frango Grelhado com Ervas, Arroz, Feijão e Brócolis",
      portionLabel: "1 prato executivo (480g)",
      servings: 1,
      prepTimeMin: 25,
      tags: ["Rico em proteína", "Alta saciedade", "Rico em fibras", "Sem glúten", "Sem lactose"],
      bodyMd: "O básico bem feito que entrega resultado sustentável! Metade do prato em vegetais coloridos, proteína magra grelhada com páprica e limão, arroz soltinho e feijão temperado com alho e louro.",
      visual: { subtitle: "ALMOÇO", bgA: "#CFE4D3", bgB: "#4B7D56", plateColor: "#FFFCF6", primaryColor: "#C57C47", secondaryColor: "#EAE1C9", accentColor: "#7E4B32", herbColor: "#3D7E4A", style: "plate" },
      ingredients: [
        { food: fArroz, grams: 130, qty: 4 },
        { food: fFeijao, grams: 90, qty: 1 },
        { food: fFrango, grams: 140, qty: 1.4 },
        { food: fBrocolis, grams: 90, qty: 1 },
        { food: fTomate, grams: 80, qty: 1 },
        { food: fAzeite, grams: 8, qty: 1 },
      ],
    },
    {
      key: "dish-lu-2",
      slot: MealSlot.LUNCH,
      title: "Salmão Grelhado ao Limão Siciliano com Purê de Batata-Doce e Salada Crocante",
      portionLabel: "1 prato 440g",
      servings: 1,
      prepTimeMin: 22,
      tags: ["Rico em proteína", "Sem glúten", "Sem lactose", "Pós-treino"],
      bodyMd: "Rico em ômega-3 anti-inflamatório para recuperação muscular e saúde cardiovascular.",
      visual: { subtitle: "ALMOÇO", bgA: "#F3D9CE", bgB: "#B5624E", plateColor: "#FFFDF8", primaryColor: "#E07B5A", secondaryColor: "#E6A85C", accentColor: "#F2D15B", herbColor: "#468352", style: "plate" },
      ingredients: [
        { food: fSalmao, grams: 130, qty: 1 },
        { food: fBatataDoce, grams: 150, qty: 1 },
        { food: fAlface, grams: 60, qty: 1 },
        { food: fTomate, grams: 70, qty: 1 },
        { food: fAzeite, grams: 6, qty: 1 },
      ],
    },
    {
      key: "dish-lu-3",
      slot: MealSlot.LUNCH,
      title: "Bowl Mediterrâneo de Quinoa, Grão-de-Bico Assado, Patinho em Tiras e Abacate",
      portionLabel: "1 bowl generoso (460g)",
      servings: 1,
      prepTimeMin: 25,
      tags: ["Alta saciedade", "Rico em fibras", "Rico em proteína"],
      bodyMd: "Texturas crocantes, temperos mediterrâneos (orégano, limão e cominho) e ótima densidade de ferro e folato.",
      visual: { subtitle: "ALMOÇO", bgA: "#DCE6D4", bgB: "#638562", plateColor: "#FFFDF8", primaryColor: "#8C4D3B", secondaryColor: "#D8B979", accentColor: "#75A452", herbColor: "#3D7747", style: "bowl" },
      ingredients: [
        { food: fSaladaLonga, grams: 240, qty: 0.75 },
        { food: fPatinho, grams: 120, qty: 1 },
        { food: fAbacate, grams: 50, qty: 1 },
      ],
    },
    {
      key: "dish-lu-4",
      slot: MealSlot.LUNCH,
      title: "Tilápia em Crosta de Ervas com Arroz Integral, Legumes e Vinagrete Fresco",
      portionLabel: "1 prato leve (430g)",
      servings: 1,
      prepTimeMin: 20,
      tags: ["Baixo carboidrato", "Rico em proteína", "Sem glúten", "Rápido"],
      bodyMd: "Preparação leve de rápida digestão para dias quentes e reuniões logo após o almoço.",
      visual: { subtitle: "ALMOÇO", bgA: "#D5E8EC", bgB: "#4C8396", plateColor: "#FFFDF9", primaryColor: "#E0C496", secondaryColor: "#E8DFC8", accentColor: "#E06D4F", herbColor: "#4A8854", style: "plate" },
      ingredients: [
        { food: fTilapia, grams: 160, qty: 1.5 },
        { food: fArroz, grams: 100, qty: 3 },
        { food: fBrocolis, grams: 100, qty: 1 },
        { food: fAzeite, grams: 8, qty: 1 },
      ],
    },
    // AFTERNOON_SNACK (3)
    {
      key: "dish-as-1",
      slot: MealSlot.AFTERNOON_SNACK,
      pinned: true,
      title: "Wrap Integral de Frango Desfiado Cremoso com Rúcula e Tomate",
      portionLabel: "1 wrap montado (180g)",
      servings: 1,
      prepTimeMin: 8,
      tags: ["Rico em proteína", "Alta saciedade", "Rápido", "Pré-treino"],
      bodyMd: "Aquele lanche da tarde que realmente sustenta até o jantar e evita chegar em casa com fome descontrolada.",
      visual: { subtitle: "LANCHE DA TARDE", bgA: "#F5DEC3", bgB: "#C2814C", plateColor: "#FFFDF8", primaryColor: "#DFB880", secondaryColor: "#C97D4F", accentColor: "#DF5D47", herbColor: "#3D7E4A", style: "board" },
      ingredients: [{ food: fWrap, grams: 180, qty: 1 }, { food: fTomate, grams: 50, qty: 1 }],
    },
    {
      key: "dish-as-2",
      slot: MealSlot.AFTERNOON_SNACK,
      title: "Panqueca Quentinha de Banana com Aveia, Canela e Fio de Pasta de Amendoim",
      portionLabel: "1 unidade média",
      servings: 1,
      prepTimeMin: 10,
      tags: ["Pré-treino", "Vegetariano", "Rico em fibras"],
      bodyMd: "Perfeita para matar a vontade de doce no fim da tarde de forma nutritiva. *(Pacientes com alergia a amendoim: substituir a pasta por iogurte Skyr!)*",
      visual: { subtitle: "LANCHE DA TARDE", bgA: "#F6E1C2", bgB: "#B87846", plateColor: "#FFFDF7", primaryColor: "#C88A4B", secondaryColor: "#F2D57E", accentColor: "#8C5832", herbColor: "#50844E", style: "plate" },
      ingredients: [{ food: fPanqueca, grams: 120, qty: 1 }, { food: fPastaAmendoim, grams: 10, qty: 0.7 }],
    },
    {
      key: "dish-as-3",
      slot: MealSlot.AFTERNOON_SNACK,
      title: "Bowl de Açaí Puro Sem Xarope com Banana, Whey e Mix de Castanhas",
      portionLabel: "1 tigela 250g",
      servings: 1,
      prepTimeMin: 5,
      tags: ["Pós-treino", "Sem glúten", "Rico em fibras"],
      bodyMd: "Açaí de verdade, rico em antocianinas antioxidantes, adoçado apenas com a banana madura.",
      visual: { subtitle: "LANCHE DA TARDE", bgA: "#DFCEE8", bgB: "#6A3B7A", plateColor: "#FFFDF8", primaryColor: "#4E225D", secondaryColor: "#F2D874", accentColor: "#A97142", herbColor: "#4D8A57", style: "bowl" },
      ingredients: [
        { food: customFoods.find((f) => f.externalId === "custom-bowl-acai-zero") || fBanana, grams: 180, qty: 0.9 },
        { food: fWhey, grams: 20, qty: 0.7 },
        { food: fCastanha, grams: 15, qty: 3 },
      ],
    },
    // DINNER (4)
    {
      key: "dish-di-1",
      slot: MealSlot.DINNER,
      pinned: true,
      title: "Creme Aveludado de Abóbora Cabotiá com Gengibre, Frango Desfiado e Sementes",
      portionLabel: "1 cumbuca farta (350g)",
      servings: 1,
      prepTimeMin: 20,
      tags: ["Baixo carboidrato", "Alta saciedade", "Sem glúten", "Sem lactose"],
      bodyMd: "Jantar reconfortante, de digestão suave e baixo teor calórico — excelente para noites frias ou dias que você quer algo prático em 1 panela.",
      visual: { subtitle: "JANTAR", bgA: "#F3D3B3", bgB: "#AD5C33", plateColor: "#FFFDF7", primaryColor: "#E07D2B", secondaryColor: "#F2D29B", accentColor: "#A64B2A", herbColor: "#4B8652", style: "bowl" },
      ingredients: [{ food: fCaldo, grams: 320, qty: 1 }, { food: fAzeite, grams: 6, qty: 1 }],
    },
    {
      key: "dish-di-2",
      slot: MealSlot.DINNER,
      title: "Hambúrguer Artesanal de Patinho com Batata-Doce Rústica e Salada Verde",
      portionLabel: "1 prato 380g",
      servings: 1,
      prepTimeMin: 18,
      tags: ["Rico em proteína", "Sem glúten", "Sem lactose", "Rápido"],
      bodyMd: "Sensação de jantar especial no meio da semana, feito na AirFryer ou frigideira em menos de 20 minutos.",
      visual: { subtitle: "JANTAR", bgA: "#E5D5C8", bgB: "#7C4D3B", plateColor: "#FFFDF8", primaryColor: "#7D4230", secondaryColor: "#DF8B42", accentColor: "#E05A47", herbColor: "#3F7E4C", style: "plate" },
      ingredients: [
        { food: customFoods.find((f) => f.externalId === "custom-hamburguer-patinho") || fPatinho, grams: 130, qty: 1.1 },
        { food: fBatataDoce, grams: 140, qty: 1 },
        { food: fAlface, grams: 60, qty: 1 },
        { food: fTomate, grams: 60, qty: 1 },
      ],
    },
    {
      key: "dish-di-3",
      slot: MealSlot.DINNER,
      title: "Omelete Proteica de Forno com Brócolis, Tomate Cereja e Queijo Minas",
      portionLabel: "1 omelete grande",
      servings: 1,
      prepTimeMin: 14,
      tags: ["Baixo carboidrato", "Rápido", "Vegetariano", "Sem glúten"],
      bodyMd: "Pronto em 14 minutos sem sujeira, com ótima carga de proteína e cálcio.",
      visual: { subtitle: "JANTAR", bgA: "#ECE3C5", bgB: "#7D8B52", plateColor: "#FFFDF8", primaryColor: "#F0C350", secondaryColor: "#4E8A52", accentColor: "#DF5745", herbColor: "#3D7747", style: "plate" },
      ingredients: [{ food: fOvo, grams: 150, qty: 3 }, { food: fBrocolis, grams: 80, qty: 1 }, { food: fQueijo, grams: 40, qty: 1 }, { food: fTomate, grams: 60, qty: 1 }],
    },
    {
      key: "dish-di-4",
      slot: MealSlot.DINNER,
      title: "Filé de Tilápia em Papelote com Legumes Assados e Ervas Finas",
      portionLabel: "1 porção 340g",
      servings: 1,
      prepTimeMin: 20,
      tags: ["Baixo carboidrato", "Rico em proteína", "Sem glúten", "Sem lactose"],
      bodyMd: "Cozimento no vapor do próprio papelote preserva textura macia sem precisar de excesso de óleo.",
      visual: { subtitle: "JANTAR", bgA: "#CADBE6", bgB: "#3D6278", plateColor: "#FFFDF9", primaryColor: "#E5CEAA", secondaryColor: "#E28B44", accentColor: "#F2D15B", herbColor: "#4A8854", style: "plate" },
      ingredients: [{ food: fTilapia, grams: 160, qty: 1.5 }, { food: fBrocolis, grams: 100, qty: 1 }, { food: fAzeite, grams: 8, qty: 1 }],
    },
    // SUPPER (3)
    {
      key: "dish-su-1",
      slot: MealSlot.SUPPER,
      pinned: true,
      title: "Taça Calmante de Iogurte Natural com Canela, Chia e Maçã Assada",
      portionLabel: "1 taça leve (200g)",
      servings: 1,
      prepTimeMin: 6,
      tags: ["Alta saciedade", "Vegetariano", "Rápido", "Rico em fibras"],
      bodyMd: "Leve, quentinha e rica em triptofano — excelente opção caso sinta fome antes de dormir.",
      visual: { subtitle: "CEIA", bgA: "#DDD5EB", bgB: "#5C4E7D", plateColor: "#FFFDF9", primaryColor: "#F8F3E8", secondaryColor: "#D97F4A", accentColor: "#9B6A44", herbColor: "#508456", style: "bowl" },
      ingredients: [{ food: fIogurte, grams: 130, qty: 0.8 }, { food: fMaca, grams: 90, qty: 0.7 }],
    },
    {
      key: "dish-su-2",
      slot: MealSlot.SUPPER,
      title: "Leite Dourado (Golden Milk) com Cúrcuma, Canela e Baunilha",
      portionLabel: "1 caneca 220ml",
      servings: 1,
      prepTimeMin: 5,
      tags: ["Rápido", "Sem glúten", "Vegetariano"],
      bodyMd: "Bebida reconfortante com propriedades anti-inflamatórias para desacelerar antes do sono.",
      visual: { subtitle: "CEIA", bgA: "#F1DFB5", bgB: "#9A6B2F", plateColor: "#FFFDF8", primaryColor: "#E9B643", secondaryColor: "#F4D680", accentColor: "#A6652A", herbColor: "#4A7D50", style: "cup" },
      ingredients: [{ food: fSkyr, grams: 100, qty: 0.7 }, { food: fCastanha, grams: 10, qty: 2 }],
    },
    {
      key: "dish-su-3",
      slot: MealSlot.SUPPER,
      title: "Mousse Rápida de Abacate com Cacau 100% (Porção Individual)",
      portionLabel: "1 potinho 110g",
      servings: 1,
      prepTimeMin: 4,
      tags: ["Baixo carboidrato", "Sem lactose", "Sem glúten", "Rápido"],
      bodyMd: "Bata 1/3 de abacate gelado com 1 colher de cacau 100% e gotas de extrato de baunilha.",
      visual: { subtitle: "CEIA", bgA: "#DFD3CC", bgB: "#593E36", plateColor: "#FFFDF8", primaryColor: "#5B3629", secondaryColor: "#78A458", accentColor: "#C88B55", herbColor: "#4D8A57", style: "bowl" },
      ingredients: [{ food: fAbacate, grams: 80, qty: 1 }],
    },
    // ARQUIVADOS (2) e RASCUNHOS (2) para estressar abas do admin!
    {
      key: "dish-arch-1",
      slot: MealSlot.LUNCH,
      archived: true,
      title: "Prato de Inverno (Arquivado): Risoto Integral de Cogumelos com Filé",
      portionLabel: "1 prato 420g",
      servings: 1,
      prepTimeMin: 35,
      tags: ["Alta saciedade"],
      bodyMd: "Prato sazonal de inverno mantido no arquivo para reutilização futura.",
      visual: { subtitle: "ARQUIVADO · ALMOÇO", bgA: "#DCD7CE", bgB: "#6E675F", plateColor: "#FFFDF8", primaryColor: "#B38E6B", secondaryColor: "#DDD1BE", accentColor: "#7D5A3F", herbColor: "#4D8A57", style: "plate" },
      ingredients: [{ food: fArroz, grams: 140, qty: 4 }, { food: fPatinho, grams: 130, qty: 1 }],
    },
    {
      key: "dish-arch-2",
      slot: MealSlot.BREAKFAST,
      archived: true,
      title: "Mingau Quente de Aveia com Maçã Caramelizada (Sazonal Arquivado)",
      portionLabel: "1 tigela",
      servings: 1,
      prepTimeMin: 12,
      tags: ["Rico em fibras", "Vegetariano"],
      bodyMd: "Receita sazonal arquivada para o próximo outono.",
      visual: { subtitle: "ARQUIVADO · CAFÉ", bgA: "#E6DDD3", bgB: "#877667", plateColor: "#FFFDF8", primaryColor: "#E0CEB0", secondaryColor: "#C9724B", accentColor: "#A66A3E", herbColor: "#4D8A57", style: "bowl" },
      ingredients: [{ food: fAveia, grams: 40, qty: 3 }, { food: fMaca, grams: 110, qty: 1 }],
    },
    {
      key: "dish-draft-1",
      slot: MealSlot.AFTERNOON_SNACK,
      published: false,
      title: "[Rascunho] Muffin Salgado de Frango com Legumes na AirFryer",
      portionLabel: "2 unidades",
      servings: 2,
      prepTimeMin: 18,
      tags: ["Rico em proteína", "Rápido"],
      bodyMd: "Testando proporção de farinha de aveia e fermento antes de publicar aos pacientes.",
      visual: { subtitle: "RASCUNHO · LANCHE", bgA: "#EFE4D0", bgB: "#9A7E57", plateColor: "#FFFDF8", primaryColor: "#D4A359", secondaryColor: "#C27549", accentColor: "#E06D4F", herbColor: "#4D8A57", style: "board" },
      ingredients: [{ food: fOvo, grams: 100, qty: 2 }, { food: fFrango, grams: 100, qty: 1 }, { food: fAveia, grams: 30, qty: 2 }],
    },
  ];

  const createdFeedPosts = [];
  for (let idx = 0; idx < dishSpecs.length; idx++) {
    const d = dishSpecs[idx];
    const ingRows = d.ingredients.map((it, sIdx) => {
      const f = it.food;
      const factor = it.grams / 100;
      const defMeasure = f.measures.find((m) => m.isDefault) || f.measures[0];
      return {
        foodId: f.id,
        measureId: defMeasure?.id ?? null,
        label: f.name,
        measureLabel: defMeasure?.label ?? null,
        quantity: it.qty,
        grams: it.grams,
        energyKcal: round1(f.energyKcal * factor),
        proteinG: round1(f.proteinG * factor),
        carbsG: round1(f.carbsG * factor),
        fatG: round1(f.fatG * factor),
        fiberG: round1(f.fiberG * factor),
        sodiumMg: f.sodiumMg != null ? round1(f.sodiumMg * factor) : null,
        sortOrder: sIdx,
      };
    });

    const totalGrams = round1(ingRows.reduce((a, b) => a + b.grams, 0) / d.servings);
    const energyKcal = Math.round(ingRows.reduce((a, b) => a + b.energyKcal, 0) / d.servings);
    const proteinG = round1(ingRows.reduce((a, b) => a + b.proteinG, 0) / d.servings);
    const carbsG = round1(ingRows.reduce((a, b) => a + b.carbsG, 0) / d.servings);
    const fatG = round1(ingRows.reduce((a, b) => a + b.fatG, 0) / d.servings);
    const fiberG = round1(ingRows.reduce((a, b) => a + b.fiberG, 0) / d.servings);

    const coverPath = await createDishImage("feed", {
      key: d.key,
      title: d.title,
      kcal: energyKcal,
      proteinG: Math.round(proteinG),
      ...d.visual,
    });

    const post = await prisma.feedPost.create({
      data: {
        id: detId("feed", d.key),
        authorId: idx % 3 === 0 ? adminUser.id : nutriUser.id,
        title: d.title,
        bodyMd: d.bodyMd,
        kind: FeedPostKind.DISH,
        mealSlot: d.slot,
        coverPath,
        pinned: Boolean(d.pinned),
        published: d.published ?? true,
        archived: Boolean(d.archived),
        portionLabel: d.portionLabel,
        servings: d.servings,
        prepTimeMin: d.prepTimeMin,
        totalGrams,
        energyKcal,
        proteinG,
        carbsG,
        fatG,
        fiberG,
        tags: d.tags,
        createdAt: daysFromNow(-idx),
        ingredients: { create: ingRows },
      },
    });
    createdFeedPosts.push(post);
  }

  // Posts editoriais (NOTICE, TIP, RECIPE, VIDEO)
  const editorialPosts: Array<{
    key: string;
    kind: FeedPostKind;
    pinned?: boolean;
    title: string;
    bodyMd: string;
    videoUrl?: string;
    tags: string[];
    bgA: string;
    bgB: string;
    primary: string;
    secondary: string;
    accent: string;
  }> = [
    {
      key: "ed-notice-1",
      kind: FeedPostKind.NOTICE,
      pinned: true,
      title: "Bem-vindo ao novo Cardápio Diário & App da Clínica Apnutri!",
      bodyMd:
        "Agora você conta com recomendações visuais para cada refeição do dia, lista de compras offline, diário com foto do prato e chat direto com a nutricionista.\n\nToque em qualquer prato recomendado para ver a ficha nutricional completa e registrar no seu diário com 1 clique!",
      tags: ["Aviso", "Novidade"],
      bgA: "#2E573C",
      bgB: "#1D3626",
      primary: "#6AA378",
      secondary: "#C4785A",
      accent: "#E5B45B",
    },
    {
      key: "ed-tip-1",
      kind: FeedPostKind.TIP,
      title: "Como montar um prato equilibrado no restaurante por quilo sem neura",
      bodyMd:
        "1. **Comece pela salada:** preencha metade do prato com folhas + 2 cores de legumes.\n2. **Escolha 1 proteína grelhada/assada:** frango, peixe, carne magra ou ovos.\n3. **Escolha 1 ou 2 fontes de carboidrato:** arroz + feijão OU batata/mandioca + feijão.\n4. **Azeite por último:** 1 fio generoso equivale a ~1 colher de sobremesa.",
      tags: ["Rotina", "Fora de casa", "Alta saciedade"],
      bgA: "#416B54",
      bgB: "#294737",
      primary: "#8CC49B",
      secondary: "#E2A15F",
      accent: "#E06D4F",
    },
    {
      key: "ed-tip-2",
      kind: FeedPostKind.TIP,
      title: "Hidratação na prática: 4 gatilhos simples para bater 2,5 L/dia",
      bodyMd:
        "- 1 copo grande (300 ml) ao acordar antes do café.\n- Garrafa visível na mesa de trabalho (meta: 1 garrafa até o almoço, outra até 18h).\n- Água saborizada com rodelas de limão, hortelã ou gengibre nos dias frios.\n- Use o botão rápido de +250 ml na tela inicial do app!",
      tags: ["Hidratação", "Hábitos"],
      bgA: "#2B6987",
      bgB: "#1D4459",
      primary: "#6FC2DF",
      secondary: "#94D6C8",
      accent: "#F2C14E",
    },
    {
      key: "ed-recipe-1",
      kind: FeedPostKind.RECIPE,
      title: "Molho de Iogurte com Limão e Ervas para Transformar Qualquer Salada",
      bodyMd:
        "**Ingredientes:**\n- 1 pote de iogurte natural desnatado\n- Suco de 1/2 limão tahiti\n- 1 colher de sopa de azeite extravirgem\n- 1 colher de chá de mostarda Dijon\n- Hortelã, cebolinha, sal e pimenta-do-reino\n\nMisture tudo em um potinho de vidro com tampa. Dura 5 dias na geladeira!",
      tags: ["Receita", "Rápido", "Baixo carboidrato"],
      bgA: "#5F8A5B",
      bgB: "#365436",
      primary: "#EFE9D8",
      secondary: "#A2C973",
      accent: "#E8B64C",
    },
    {
      key: "ed-recipe-2",
      kind: FeedPostKind.RECIPE,
      title: "Guia de Meal Prep de Domingo: 4 Marmitas Prontas em 50 Minutos",
      bodyMd:
        "Organize o cozimento em paralelo: panela de pressão para o frango, forno para legumes e batata-doce, panela comum para arroz integral.\n\n**Dica de ouro:** deixe as folhas lavadas e secas em pote forrado com papel-toalha — duram até 6 dias crocantes!",
      tags: ["Organização", "Marmita", "Rotina"],
      bgA: "#B56A49",
      bgB: "#78422B",
      primary: "#E5B67C",
      secondary: "#5B9462",
      accent: "#F2D06B",
    },
    {
      key: "ed-video-1",
      kind: FeedPostKind.VIDEO,
      title: "Vídeo: Como ler rótulos nutricionais em 30 segundos no supermercado",
      bodyMd:
        "Aprenda a identificar a ordem dos ingredientes, comparar fibras por porção e fugir de armadilhas nos produtos 'fit' e 'integrais'.",
      videoUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
      tags: ["Educação nutricional", "Supermercado"],
      bgA: "#4E557D",
      bgB: "#2D314F",
      primary: "#8A94CC",
      secondary: "#E09165",
      accent: "#6BC497",
    },
    {
      key: "ed-notice-2",
      kind: FeedPostKind.NOTICE,
      title: "Horários especiais de atendimento aos sábados pela manhã",
      bodyMd:
        "Agora também atendemos aos sábados das 08h às 13h para retornos presenciais e exames de bioimpedância express. Confira os horários livres na aba Agenda!",
      tags: ["Clínica", "Agenda"],
      bgA: "#8E5C42",
      bgB: "#5B3928",
      primary: "#DFA67B",
      secondary: "#6EA37B",
      accent: "#F2C96B",
    },
  ];

  for (let i = 0; i < editorialPosts.length; i++) {
    const ep = editorialPosts[i];
    const coverPath = await createDishImage("feed", {
      key: ep.key,
      title: ep.title,
      subtitle: ep.kind,
      kcal: 0,
      proteinG: 0,
      bgA: ep.bgA,
      bgB: ep.bgB,
      plateColor: "#FFFDF8",
      primaryColor: ep.primary,
      secondaryColor: ep.secondary,
      accentColor: ep.accent,
      herbColor: "#4D8A57",
      style: "editorial",
    });
    const post = await prisma.feedPost.create({
      data: {
        id: detId("feed", ep.key),
        authorId: nutriUser.id,
        title: ep.title,
        bodyMd: ep.bodyMd,
        kind: ep.kind,
        coverPath,
        videoUrl: ep.videoUrl ?? null,
        pinned: Boolean(ep.pinned),
        published: true,
        tags: ep.tags,
        createdAt: daysFromNow(-i * 2),
      },
    });
    createdFeedPosts.push(post);
  }

  // Reações, bookmarks e comentários no Feed
  const commentSamples = [
    "Fiz essa opção hoje cedo antes da academia e ficou maravilhosa! Super prática.",
    "Posso trocar o morango por manga picada quando estiver fora de época?",
    "Salvando aqui para preparar no meu meal prep de domingo!",
    "Adorei a dica do limão siciliano, deixou o peixe com outro nível de sabor.",
    "Testei com tofu grelhado no lugar do frango e funcionou super bem também.",
    "Comentário mais longo para testar quebra de linha no card: comecei a aplicar essa organização de marmitas há três semanas e minha constância no diário saltou de 40% para mais de 85%, além de economizar bastante no restaurante perto do escritório!",
  ];

  for (let i = 0; i < createdFeedPosts.length; i++) {
    const post = createdFeedPosts[i];
    if (!post.published || post.archived) continue;
    const reactors = activePatients.slice(0, 3 + (i % 6));
    for (const u of reactors) {
      await prisma.feedReaction.create({
        data: { postId: post.id, userId: u.id, emoji: "heart" },
      });
    }
    if (i % 2 === 0) {
      await prisma.feedBookmark.create({ data: { postId: post.id, userId: mainPatient.id } });
    }
    if (i < 12) {
      await prisma.feedComment.create({
        data: {
          postId: post.id,
          userId: activePatients[(i + 1) % activePatients.length].id,
          body: commentSamples[i % commentSamples.length],
          createdAt: hoursAgo(4 + i * 3),
        },
      });
      if (i % 3 === 0) {
        await prisma.feedComment.create({
          data: {
            postId: post.id,
            userId: mainPatient.id,
            body: "Amei! Já incluí no meu diário de hoje.",
            createdAt: hoursAgo(2 + i),
          },
        });
      }
    }
  }
  // 1 comentário oculto para testar moderação
  await prisma.feedComment.create({
    data: {
      postId: createdFeedPosts[0].id,
      userId: activePatients[5].id,
      body: "Comentário oculto de teste para moderação administrativa.",
      hidden: true,
    },
  });

  // 13. Diário Alimentar (30 dias de histórico + fotos de prato!) & Hidratação
  console.log("📸 Criando 30 dias de Diário Alimentar com fotos WebP e logs de hidratação...");
  const mealPhotoTemplates: Array<{ key: string; mealName: string; title: string; kcal: number; prot: number; bgA: string; bgB: string; style: "plate" | "bowl" | "board" | "cup" }> = [
    { key: "meal-1", mealName: "Café da manhã", title: "Crepioca com Queijo & Mamão", kcal: 390, prot: 24, bgA: "#F2D5AE", bgB: "#C98D58", style: "plate" },
    { key: "meal-2", mealName: "Almoço", title: "Frango Grelhado, Arroz, Feijão e Salada", kcal: 560, prot: 46, bgA: "#CDE2D0", bgB: "#4B7D56", style: "plate" },
    { key: "meal-3", mealName: "Lanche da tarde", title: "Skyr com Morangos e Castanhas", kcal: 270, prot: 21, bgA: "#F2D4DA", bgB: "#B55F72", style: "bowl" },
    { key: "meal-4", mealName: "Jantar", title: "Tilápia Assada com Batata-Doce", kcal: 440, prot: 38, bgA: "#CEDFE8", bgB: "#49798F", style: "plate" },
    { key: "meal-5", mealName: "Café da manhã", title: "Toast de Abacate com Ovos Mexidos", kcal: 410, prot: 21, bgA: "#DAE9D3", bgB: "#638F65", style: "board" },
    { key: "meal-6", mealName: "Almoço", title: "Salmão com Purê e Brócolis", kcal: 585, prot: 41, bgA: "#F1D4C8", bgB: "#AE5D48", style: "plate" },
    { key: "meal-7", mealName: "Lanche da tarde", title: "Wrap Integral de Frango Desfiado", kcal: 365, prot: 32, bgA: "#F2DAC0", bgB: "#BC7B48", style: "board" },
    { key: "meal-8", mealName: "Jantar", title: "Creme de Abóbora com Frango", kcal: 310, prot: 29, bgA: "#F0CCA8", bgB: "#A4552F", style: "bowl" },
    { key: "meal-9", mealName: "Lanche da manhã", title: "Shake Whey com Banana e Canela", kcal: 225, prot: 27, bgA: "#EFE5CE", bgB: "#A88F5E", style: "cup" },
    { key: "meal-10", mealName: "Almoço", title: "Bowl Mediterrâneo de Quinoa e Patinho", kcal: 540, prot: 39, bgA: "#D8E4CE", bgB: "#5C7E5C", style: "bowl" },
  ];

  const mealPhotoUrls: string[] = [];
  for (const mp of mealPhotoTemplates) {
    const url = await createDishImage("meals", {
      key: mp.key,
      title: mp.title,
      subtitle: `DIÁRIO · ${mp.mealName.toUpperCase()}`,
      kcal: mp.kcal,
      proteinG: mp.prot,
      bgA: mp.bgA,
      bgB: mp.bgB,
      plateColor: "#FFFDF8",
      primaryColor: "#C57C47",
      secondaryColor: "#E5D8BC",
      accentColor: "#DF6D4A",
      herbColor: "#3F7E4C",
      style: mp.style,
    });
    mealPhotoUrls.push(url);
  }

  // 26 dias ativos nos últimos 30 dias para Mariana (inclui HOJE completo com fotos e fontes variadas!)
  const foodLogBatch = [];
  const hydrationBatch = [];

  for (let d = 29; d >= 0; d--) {
    // Pula 4 dias espaçados para o heatmap ficar realista (26/30 = 87% constância)
    if (d === 24 || d === 17 || d === 11 || d === 6) continue;

    const dayMeals: Array<{
      mealName: string;
      hour: number;
      food: typeof fArroz;
      grams: number;
      source: FoodLogSource;
      photo?: string;
      notes?: string;
    }> = [
      {
        mealName: "Café da manhã",
        hour: 7,
        food: d % 2 === 0 ? fCrepioca : fPanqueca,
        grams: d % 2 === 0 ? 155 : 120,
        source: d === 0 ? FoodLogSource.AI_PHOTO : FoodLogSource.PLAN,
        photo: d % 3 === 0 ? mealPhotoUrls[d % 2 === 0 ? 0 : 4] : undefined,
        notes: d === 0 ? "Foto analisada no café pré-treino" : undefined,
      },
      {
        mealName: "Lanche da manhã",
        hour: 10,
        food: fWhey,
        grams: 30,
        source: d === 0 ? FoodLogSource.BARCODE : FoodLogSource.PLAN,
        photo: d === 0 ? mealPhotoUrls[8] : undefined,
      },
      {
        mealName: "Almoço",
        hour: 13,
        food: d % 3 === 0 ? fSalmao : fFrango,
        grams: 145,
        source: d % 2 === 0 ? FoodLogSource.AI_PHOTO : FoodLogSource.PLAN,
        photo: d % 2 === 0 ? mealPhotoUrls[d % 3 === 0 ? 5 : 1] : undefined,
        notes: d === 0 ? "Marmita da semana + salada verde + arroz e feijão" : undefined,
      },
      {
        mealName: "Lanche da tarde",
        hour: 16,
        food: d % 2 === 0 ? fSkyr : fWrap,
        grams: d % 2 === 0 ? 150 : 180,
        source: d === 0 ? FoodLogSource.SEARCH : FoodLogSource.PLAN,
        photo: d % 4 === 0 ? mealPhotoUrls[d % 2 === 0 ? 2 : 6] : undefined,
      },
    ];

    if (d === 0 || d % 2 === 1) {
      dayMeals.push({
        mealName: "Jantar",
        hour: 19,
        food: d % 3 === 0 ? fCaldo : fTilapia,
        grams: d % 3 === 0 ? 300 : 155,
        source: d === 1 ? FoodLogSource.RECALL_24H : FoodLogSource.PLAN,
        photo: d <= 2 ? mealPhotoUrls[d % 3 === 0 ? 7 : 3] : undefined,
      });
    }

    // Para hoje (d === 0), adiciona também acompanhamentos no almoço para total calórico realista (~1620 / 1940 kcal)
    if (d === 0) {
      dayMeals.push(
        { mealName: "Almoço", hour: 13, food: fArroz, grams: 130, source: FoodLogSource.PLAN },
        { mealName: "Almoço", hour: 13, food: fFeijao, grams: 90, source: FoodLogSource.PLAN },
        { mealName: "Café da manhã", hour: 7, food: fMamao, grams: 140, source: FoodLogSource.PLAN },
        { mealName: "Lanche da tarde", hour: 16, food: fMorango, grams: 120, source: FoodLogSource.SEARCH },
      );
    }

    for (const dm of dayMeals) {
      const f = dm.food;
      const factor = dm.grams / 100;
      const defMeasure = f.measures.find((m) => m.isDefault) || f.measures[0];
      foodLogBatch.push({
        patientId: mainPatient.id,
        loggedAt: daysFromNow(-d, dm.hour, 15),
        mealName: dm.mealName,
        foodId: f.id,
        measureId: defMeasure?.id ?? null,
        customLabel: f.name,
        quantity: 1,
        grams: dm.grams,
        energyKcal: round1(f.energyKcal * factor),
        proteinG: round1(f.proteinG * factor),
        carbsG: round1(f.carbsG * factor),
        fatG: round1(f.fatG * factor),
        fiberG: round1(f.fiberG * factor),
        photoPath: dm.photo ?? null,
        source: dm.source,
        confirmed: true,
        notes: dm.notes ?? null,
      });
    }

    // Hidratação dos últimos 14 dias
    if (d <= 14) {
      const slots = d === 0 ? [350, 300, 400, 300, 250, 250] : [500, 600, 700, 600]; // Hoje = 1850 ml / 2400 ml
      for (let s = 0; s < slots.length; s++) {
        hydrationBatch.push({
          patientId: mainPatient.id,
          loggedAt: daysFromNow(-d, 7 + s * 2, 20),
          amountMl: slots[s],
        });
      }
    }
  }

  // Logs de outros pacientes
  for (let i = 1; i < 9; i++) {
    const p = activePatients[i];
    for (let d = 0; d < 4; d++) {
      const f = [fFrango, fCrepioca, fSkyr, fSalmao][d % 4];
      foodLogBatch.push({
        patientId: p.id,
        loggedAt: daysFromNow(-d, 12, 30),
        mealName: ["Almoço", "Café da manhã", "Lanche da tarde", "Jantar"][d % 4],
        foodId: f.id,
        customLabel: f.name,
        quantity: 1,
        grams: 150,
        energyKcal: round1(f.energyKcal * 1.5),
        proteinG: round1(f.proteinG * 1.5),
        carbsG: round1(f.carbsG * 1.5),
        fatG: round1(f.fatG * 1.5),
        fiberG: round1(f.fiberG * 1.5),
        source: FoodLogSource.PLAN,
        confirmed: true,
      });
      hydrationBatch.push({
        patientId: p.id,
        loggedAt: daysFromNow(-d, 14, 0),
        amountMl: 500,
      });
    }
  }

  await prisma.foodLogEntry.createMany({ data: foodLogBatch });
  await prisma.hydrationLog.createMany({ data: hydrationBatch });

  // 14. Desafios & Comunidade (5 desafios, participações, 18 posts com fotos e reações)
  console.log("🏆 Criando desafios coletivos e mural da comunidade com fotos...");
  const challenges = await Promise.all([
    prisma.challenge.create({
      data: {
        id: detId("chg", "hidratacao-14d"),
        title: "Desafio Hidratação 14 Dias",
        description: "Bata sua meta diária de água por 14 dias e sinta a diferença na disposição, foco e intestino!",
        kind: ChallengeKind.HYDRATION,
        targetValue: 14,
        unit: "dias",
        startDate: daysFromNow(-10),
        endDate: daysFromNow(20),
        active: true,
      },
    }),
    prisma.challenge.create({
      data: {
        id: detId("chg", "prato-colorido"),
        title: "Prato Colorido 5x na Semana",
        description: "Inclua pelo menos 3 cores de vegetais no almoço ou jantar e registre a foto no diário.",
        kind: ChallengeKind.ADHERENCE,
        targetValue: 20,
        unit: "pratos",
        startDate: daysFromNow(-12),
        endDate: daysFromNow(18),
        active: true,
      },
    }),
    prisma.challenge.create({
      data: {
        id: detId("chg", "receita-da-semana"),
        title: "Chef em Casa: 4 Receitas do Feed",
        description: "Teste 4 receitas ou pratos do Cardápio Diário da clínica neste mês e compartilhe no mural!",
        kind: ChallengeKind.RECIPE,
        targetValue: 4,
        unit: "receitas",
        startDate: daysFromNow(-8),
        endDate: daysFromNow(22),
        active: true,
      },
    }),
    prisma.challenge.create({
      data: {
        id: detId("chg", "passos-constancia"),
        title: "Constância de Movimento 21 Dias",
        description: "Complete ao menos 30 minutos de caminhada, musculação ou pedal em 21 dias do mês.",
        kind: ChallengeKind.CUSTOM,
        targetValue: 21,
        unit: "treinos",
        startDate: daysFromNow(-5),
        endDate: daysFromNow(25),
        active: true,
      },
    }),
    prisma.challenge.create({
      data: {
        id: detId("chg", "encerrado"),
        title: "Desafio Janeiro Sem Refrigerante (Encerrado)",
        description: "Ciclo concluído com 92% de adesão da comunidade!",
        kind: ChallengeKind.CUSTOM,
        targetValue: 30,
        unit: "dias",
        startDate: daysFromNow(-75),
        endDate: daysFromNow(-45),
        active: false,
      },
    }),
  ]);

  // Participações (Mariana está ativa nos 3 primeiros e pode testar entrar no 4º!)
  await prisma.challengeParticipation.createMany({
    data: [
      { challengeId: challenges[0].id, patientId: mainPatient.id, progress: 11, streakDays: 7 },
      { challengeId: challenges[1].id, patientId: mainPatient.id, progress: 14, streakDays: 5 },
      { challengeId: challenges[2].id, patientId: mainPatient.id, progress: 3, streakDays: 3 },
      ...activePatients.slice(1, 12).flatMap((p, idx) => [
        { challengeId: challenges[0].id, patientId: p.id, progress: 4 + (idx % 10), streakDays: 2 + (idx % 6) },
        ...(idx % 2 === 0 ? [{ challengeId: challenges[1].id, patientId: p.id, progress: 5 + idx, streakDays: 3 }] : []),
        ...(idx % 3 === 0 ? [{ challengeId: challenges[2].id, patientId: p.id, progress: 1 + (idx % 3), streakDays: 1 }] : []),
        ...(idx % 2 === 1 ? [{ challengeId: challenges[3].id, patientId: p.id, progress: 6 + idx, streakDays: 4 }] : []),
      ]),
    ],
  });

  const communityPhotos = await Promise.all([
    createDishImage("community", {
      key: "comm-1",
      title: "Meal Prep de Domingo Concluído!",
      subtitle: "COMUNIDADE · CONQUISTA",
      kcal: 0,
      proteinG: 0,
      bgA: "#D2E4D4",
      bgB: "#3F6B4B",
      plateColor: "#FFFDF8",
      primaryColor: "#C57C47",
      secondaryColor: "#E5D8BC",
      accentColor: "#DF6D4A",
      herbColor: "#3F7E4C",
      style: "plate",
    }),
    createDishImage("community", {
      key: "comm-2",
      title: "7 Dias Batendo a Meta de Água!",
      subtitle: "DESAFIO HIDRATAÇÃO",
      kcal: 0,
      proteinG: 0,
      bgA: "#CCE2EC",
      bgB: "#2D6A85",
      plateColor: "#FFFDF8",
      primaryColor: "#7AC6E0",
      secondaryColor: "#A5DFD2",
      accentColor: "#F2C94C",
      herbColor: "#4A8B57",
      style: "cup",
    }),
    createDishImage("community", {
      key: "comm-3",
      title: "Overnight Oats Pronto na Geladeira",
      subtitle: "CHEF EM CASA",
      kcal: 0,
      proteinG: 0,
      bgA: "#F1D4DA",
      bgB: "#9E4D62",
      plateColor: "#FFFDF8",
      primaryColor: "#EDE2D1",
      secondaryColor: "#C9435A",
      accentColor: "#7E3B5A",
      herbColor: "#4D8A57",
      style: "bowl",
    }),
    createDishImage("community", {
      key: "comm-4",
      title: "Prato Colorido Pós-Plantão 12h",
      subtitle: "PRATO COLORIDO",
      kcal: 0,
      proteinG: 0,
      bgA: "#E4EBD2",
      bgB: "#5C8249",
      plateColor: "#FFFDF8",
      primaryColor: "#C97D47",
      secondaryColor: "#E6C775",
      accentColor: "#DE5947",
      herbColor: "#3E7A4B",
      style: "plate",
    }),
  ]);

  const communityPostSpecs = [
    { patient: mainPatient, challenge: challenges[0], photo: communityPhotos[1], body: "11 dias seguidos batendo 2,4L de água! A dica da garrafinha visível na mesa fez toda a diferença nos dias de visita a obra.", hours: 5 },
    { patient: activePatients[2], challenge: challenges[3], photo: communityPhotos[0], body: "Domingo de meal prep garantido: 5 almoços e 3 wraps proteicos prontos na geladeira para a semana de treinos fortes!", hours: 14 },
    { patient: activePatients[3], challenge: challenges[1], photo: communityPhotos[3], body: "Mesmo depois de um plantão de 12h consegui manter o prato colorido com 4 cores de vegetais. Orgulho dessa constância!", hours: 26 },
    { patient: activePatients[5], challenge: challenges[2], photo: communityPhotos[2], body: "Testei o Overnight Oats de Frutas Vermelhas do Feed da clínica e virou vício! Zero glúten e super cremoso.", hours: 38 },
    { patient: activePatients[1], challenge: challenges[0], photo: null, body: "Primeira semana completa sem crises de estufamento seguindo o ajuste de jantar mais cedo e hidratação fracionada.", hours: 52 },
    { patient: activePatients[6], challenge: challenges[3], photo: null, body: "Subi 1,2 kg de massa magra no último retorno mantendo o percentual de gordura estável. Consistência vence tudo!", hours: 68 },
    { patient: activePatients[7], challenge: challenges[2], photo: null, body: "Fiz o creme de abóbora cabotiá com gengibre do cardápio hoje no jantar, a família inteira repetiu!", hours: 80 },
    { patient: activePatients[9], challenge: challenges[0], photo: null, body: "Na 22ª semana de gestação e me sentindo com muito mais energia desde que organizei os lanches intermediários.", hours: 96 },
    { patient: activePatients[11], challenge: challenges[3], photo: null, body: "Longão de 24km concluído sem nenhum desconforto gástrico com o protocolo novo de carboidrato pré-treino!", hours: 115 },
    { patient: activePatients[13], challenge: challenges[1], photo: null, body: "Prova que dá para comer super bem com orçamento de estudante: arroz, feijão, ovo, frango e legumes da estação!", hours: 140 },
    { patient: activePatients[15], challenge: challenges[0], photo: null, body: "Exames de rotina voltaram lindos depois de 4 meses de acompanhamento. Muito grata à equipe!", hours: 168 },
    { patient: activePatients[17], challenge: challenges[1], photo: null, body: "Bati a meta de proteína em todas as refeições desta semana e meu sono melhorou muito.", hours: 200 },
    { patient: activePatients[4], challenge: null, photo: null, body: "Post oculto de teste para validar moderação na tela /admin/comunidade.", hours: 210, hidden: true },
  ];

  for (let i = 0; i < communityPostSpecs.length; i++) {
    const cp = communityPostSpecs[i];
    const post = await prisma.communityPost.create({
      data: {
        patientId: cp.patient.id,
        challengeId: cp.challenge?.id ?? null,
        body: cp.body,
        photoPath: cp.photo,
        hidden: Boolean(cp.hidden),
        createdAt: hoursAgo(cp.hours),
      },
    });
    if (!cp.hidden) {
      const supporters = activePatients.slice(0, 3 + (i % 6));
      for (const s of supporters) {
        await prisma.communityReaction.create({
          data: { postId: post.id, userId: s.id, emoji: "clap" },
        });
      }
    }
  }

  // 15. Chat Direto 1:1 (11 conversas, 75+ mensagens incluindo TEXT, MEAL_PHOTO, IMAGE e AUDIO WAV!)
  console.log("💬 Criando 11 threads de chat 1:1 com fotos e áudios WAV reproduzíveis...");
  const [chatPhoto1, chatPhoto2, chatLabelImg, audioNutri, audioPatient] = await Promise.all([
    createDishImage("chat-media", {
      key: "chat-meal-1",
      title: "Foto do Almoço de Hoje (Marmita)",
      subtitle: "CHAT · FOTO DO PRATO",
      kcal: 540,
      proteinG: 44,
      bgA: "#CFE4D3",
      bgB: "#3F6B4B",
      plateColor: "#FFFDF8",
      primaryColor: "#C57C47",
      secondaryColor: "#EAE1C9",
      accentColor: "#7E4B32",
      herbColor: "#3D7E4A",
      style: "plate",
    }),
    createDishImage("chat-media", {
      key: "chat-meal-2",
      title: "Jantar Leve de Tilápia + Legumes",
      subtitle: "CHAT · FOTO DO PRATO",
      kcal: 420,
      proteinG: 37,
      bgA: "#D0E3EC",
      bgB: "#3E6F85",
      plateColor: "#FFFDF8",
      primaryColor: "#E0C496",
      secondaryColor: "#E28B44",
      accentColor: "#DF5947",
      herbColor: "#4A8854",
      style: "plate",
    }),
    createDishImage("chat-media", {
      key: "chat-label-1",
      title: "Rótulo: Granola Zero Açúcar (Comparativo)",
      subtitle: "CHAT · RÓTULO",
      kcal: 120,
      proteinG: 4,
      bgA: "#EFE4D0",
      bgB: "#8A6D48",
      plateColor: "#FFFDF8",
      primaryColor: "#D8A657",
      secondaryColor: "#8C5A3C",
      accentColor: "#4D8A57",
      herbColor: "#3F6B4B",
      style: "editorial",
    }),
    createVoiceNoteWav("nutri-feedback-1", 2.6, 440),
    createVoiceNoteWav("patient-question-1", 2.1, 349),
  ]);

  const marianaThread = await prisma.directThread.create({
    data: {
      patientId: mainPatient.id,
      mode: ThreadMode.HUMAN,
      lastMessageAt: minsAgo(18),
      unreadByAdmin: 2,
      unreadByPatient: 0,
    },
  });

  const marianaMessages: Array<{
    role: string;
    senderId: string;
    type: DirectMessageType;
    text?: string;
    mediaPath?: string;
    dur?: number;
    minsAgoVal: number;
    read: boolean;
  }> = [
    { role: "ADMIN", senderId: nutriUser.id, type: DirectMessageType.TEXT, text: "Oi Mariana! Seu plano da Fase 3 já está publicado no app com todas as substituições e a lista de compras offline. Conseguiu dar uma olhada?", minsAgoVal: 9600, read: true },
    { role: "PATIENT", senderId: mainPatient.id, type: DirectMessageType.TEXT, text: "Oi Dra. Ângela! Vi sim e amei demais!! Especialmente as receitas de overnight oats e panqueca de banana.", minsAgoVal: 9420, read: true },
    { role: "PATIENT", senderId: mainPatient.id, type: DirectMessageType.TEXT, text: "Uma dúvida rápida: nos dias de visita a obra posso levar o Skyr em bolsinha térmica com gelo reutilizável?", minsAgoVal: 9410, read: true },
    { role: "ADMIN", senderId: nutriUser.id, type: DirectMessageType.TEXT, text: "Perfeito! Aguenta tranquilamente 4 a 5 horas na térmica com gelo rígido. E se algum dia esquecer a térmica, use o shake de whey + banana ou o mix de castanhas sem amendoim.", minsAgoVal: 9200, read: true },
    { role: "PATIENT", senderId: mainPatient.id, type: DirectMessageType.MEAL_PHOTO, text: "Olha meu almoço de hoje seguindo o plano — 130g de arroz, feijão, frango com ervas e bastante brócolis!", mediaPath: chatPhoto1, minsAgoVal: 4320, read: true },
    { role: "ADMIN", senderId: nutriUser.id, type: DirectMessageType.AUDIO, text: "Áudio da nutricionista elogiando a proporção do prato", mediaPath: audioNutri, dur: 3, minsAgoVal: 4260, read: true },
    { role: "ADMIN", senderId: nutriUser.id, type: DirectMessageType.TEXT, text: "Prato impecável, Mari! Proporção excelente de proteína e vegetais. Continua assim!", minsAgoVal: 4255, read: true },
    { role: "PATIENT", senderId: mainPatient.id, type: DirectMessageType.IMAGE, text: "Achei essa granola no mercado sem açúcar adicionado e sem amendoim nos ingredientes. Posso usar às vezes no lugar da aveia?", mediaPath: chatLabelImg, minsAgoVal: 2880, read: true },
    { role: "ADMIN", senderId: nutriUser.id, type: DirectMessageType.TEXT, text: "Boa escolha! Pode sim: 2 colheres de sopa (25g) substituem bem a aveia do lanche. Só confere sempre a linha de alergênicos no rodapé por causa de traços de amendoim.", minsAgoVal: 2790, read: true },
    { role: "PATIENT", senderId: mainPatient.id, type: DirectMessageType.TEXT, text: "Conferi! Livre de amendoim e camarão. Obrigada pela atenção de sempre!", minsAgoVal: 2760, read: true },
    { role: "PATIENT", senderId: mainPatient.id, type: DirectMessageType.MEAL_PHOTO, text: "Jantar de ontem: tilápia no papelote com batata-doce. Ficou super leve e dormi muito melhor!", mediaPath: chatPhoto2, minsAgoVal: 1200, read: true },
    { role: "ADMIN", senderId: nutriUser.id, type: DirectMessageType.TEXT, text: "Que maravilha ler isso! O horário do jantar mais leve impacta muito na qualidade do sono profundo.", minsAgoVal: 1140, read: true },
    { role: "PATIENT", senderId: mainPatient.id, type: DirectMessageType.AUDIO, text: "Áudio sobre treino de 10km no sábado", mediaPath: audioPatient, dur: 2, minsAgoVal: 45, read: false },
    { role: "PATIENT", senderId: mainPatient.id, type: DirectMessageType.TEXT, text: "Dra., já enviei o comprovante Pix da consulta de retorno desta semana! Sábado vou fazer um treino de 8km — mantenho o mesmo pré-treino ou aumento meia banana?", minsAgoVal: 18, read: false },
  ];

  for (const m of marianaMessages) {
    await prisma.directMessage.create({
      data: {
        threadId: marianaThread.id,
        senderId: m.senderId,
        senderRole: m.role,
        type: m.type,
        text: m.text ?? null,
        mediaPath: m.mediaPath ?? null,
        mediaDurationSec: m.dur ?? null,
        readAt: m.read ? minsAgo(m.minsAgoVal - 5) : null,
        createdAt: minsAgo(m.minsAgoVal),
      },
    });
  }

  // Mais 10 conversas no inbox do Admin/Nutricionista (com unread badges variados!)
  const otherChats = [
    { idx: 1, unread: 3, lastMin: 35, msg: "Dra., na fase de reintrodução do FODMAP posso testar meia maçã hoje à tarde ou espero o retorno?" },
    { idx: 2, unread: 1, lastMin: 90, msg: "Fechei o treino de 2h de bike + 40min corrida hoje! O protocolo de carbo intra-treino funcionou perfeitamente." },
    { idx: 3, unread: 2, lastMin: 150, msg: "Enviei o comprovante do Pix da consulta online de hoje às 11h15! Obrigada." },
    { idx: 4, unread: 0, lastMin: 360, msg: "Combinado Dra., vou levar os últimos exames de pressão e colesterol amanhã." },
    { idx: 5, unread: 1, lastMin: 520, msg: "Olá! Solicitei o horário de primeira consulta hoje às 15h15. Preciso levar algum exame impresso?" },
    { idx: 6, unread: 0, lastMin: 890, msg: "Valeu pelo ajuste dos macros, já senti bem mais energia no treino de pernas!" },
    { idx: 7, unread: 2, lastMin: 1200, msg: "Vi que o comprovante anterior ficou cortado, vou subir a foto inteira agora." },
    { idx: 9, unread: 0, lastMin: 1800, msg: "Obrigada pelas orientações de ferro e ácido fólico, super tranquilizadoras!" },
    { idx: 11, unread: 1, lastMin: 2400, msg: "Testei o gel neutro nos 18km e não tive nada de enjoo!" },
    { idx: 15, unread: 0, lastMin: 3100, msg: "Recebi os resultados dos exames hormonais, vou anexar antes da consulta." },
  ];

  for (const oc of otherChats) {
    const p = activePatients[oc.idx];
    const th = await prisma.directThread.create({
      data: {
        patientId: p.id,
        mode: oc.idx % 4 === 0 ? ThreadMode.BOT : ThreadMode.HUMAN,
        lastMessageAt: minsAgo(oc.lastMin),
        unreadByAdmin: oc.unread,
        unreadByPatient: 0,
      },
    });
    await prisma.directMessage.createMany({
      data: [
        {
          threadId: th.id,
          senderId: nutriUser.id,
          senderRole: "ADMIN",
          type: DirectMessageType.TEXT,
          text: `Olá ${p.name.split(" ")[0]}! Como foi sua semana com o plano alimentar?`,
          readAt: minsAgo(oc.lastMin + 120),
          createdAt: minsAgo(oc.lastMin + 180),
        },
        {
          threadId: th.id,
          senderId: p.id,
          senderRole: "PATIENT",
          type: DirectMessageType.TEXT,
          text: oc.msg,
          readAt: oc.unread === 0 ? minsAgo(oc.lastMin - 5) : null,
          createdAt: minsAgo(oc.lastMin),
        },
      ],
    });
  }

  // 16. Follow-ups pós-consulta (pendentes + concluídos)
  console.log("📝 Criando acompanhamentos (follow-ups)...");
  await prisma.followUp.createMany({
    data: [
      {
        patientId: mainPatient.id,
        appointmentId: createdMainAppts[2].id,
        dueAt: daysFromNow(2),
        kind: "CHECKIN_SEMANAL",
        title: "Check-in Pré-Retorno Trimestral",
        status: "pending",
        sentAt: daysFromNow(-1),
        questions: [
          { id: "adesao", label: "De 0 a 10, como avalia sua adesão ao plano nas últimas 2 semanas?" },
          { id: "dificuldade", label: "Em qual refeição ou horário sentiu mais dificuldade?" },
          { id: "energia", label: "Como está sua energia nos treinos e disposição ao acordar?" },
          { id: "desejo_ajuste", label: "Há algum alimento ou receita nova que gostaria de incluir no próximo plano?" },
        ],
      },
      {
        patientId: mainPatient.id,
        dueAt: daysFromNow(9),
        kind: "PRE_PROVA",
        title: "Check-in Preparação Prova 10km",
        status: "pending",
        questions: [
          { id: "longao", label: "Como foi a tolerância do café da manhã no seu último treino longo?" },
          { id: "hidratacao", label: "Conseguiu manter a hidratação acima de 2,4L nos dias de treino?" },
        ],
      },
      {
        patientId: mainPatient.id,
        appointmentId: createdMainAppts[1].id,
        dueAt: daysFromNow(-30),
        kind: "D15",
        title: "Acompanhamento 15 dias pós-retorno",
        status: "completed",
        sentAt: daysFromNow(-32),
        completedAt: daysFromNow(-31),
        questions: [
          { id: "adesao", label: "Como foi a adaptação ao novo lanche da tarde?" },
          { id: "sono", label: "Notou diferença no sono após adiantar o jantar?" },
          { id: "duvidas", label: "Ficou alguma dúvida sobre substituições?" },
        ],
        answers: {
          adesao: "Nota 9! O wrap de frango e o Skyr com frutas seguraram muito bem minha fome até as 20h.",
          sono: "Sim, acordo bem mais disposta às 06h para treinar.",
          duvidas: "Nenhuma, o app com as trocas facilitou demais!",
        },
      },
      {
        patientId: mainPatient.id,
        appointmentId: createdMainAppts[0].id,
        dueAt: daysFromNow(-95),
        kind: "D7",
        title: "Adaptação da Primeira Semana",
        status: "completed",
        sentAt: daysFromNow(-97),
        completedAt: daysFromNow(-96),
        questions: [
          { id: "rotina", label: "As quantidades do plano pareceram confortáveis?" },
          { id: "agua", label: "Como está a meta de água?" },
        ],
        answers: {
          rotina: "Sim! Zero sensação de dieta restritiva, só precisei me organizar com as marmitas no domingo.",
          agua: "Subi de 1,4L para 2,1L essa semana.",
        },
      },
      ...activePatients.slice(1, 9).map((p, idx) => ({
        patientId: p.id,
        dueAt: daysFromNow(idx % 2 === 0 ? 3 + idx : -5 - idx),
        kind: "D15",
        title: `Check-in 15 dias — ${p.name.split(" ")[0]}`,
        status: idx % 2 === 0 ? "pending" : "completed",
        completedAt: idx % 2 === 0 ? null : daysFromNow(-4 - idx),
        questions: [
          { id: "adesao", label: "Como está a adaptação ao plano?" },
          { id: "sintomas", label: "Alguma dificuldade com horários ou compras?" },
        ],
        answers:
          idx % 2 === 0
            ? undefined
            : {
                adesao: "Adaptação muito boa, seguindo ~85% na semana.",
                sintomas: "Nenhuma dificuldade, lista de compras ajudou bastante.",
              },
      })),
    ],
  });

  // 17. FlowSessions & ChatMessages (histórico do assistente automático Web + WhatsApp)
  console.log("🤖 Criando sessões de fluxos automáticos (Web & WhatsApp)...");
  const welcomeFlow = await prisma.flow.findUnique({ where: { slug: "welcome" } });
  const bookingFlow = await prisma.flow.findUnique({ where: { slug: "booking" } });
  if (welcomeFlow && bookingFlow) {
    const sess1 = await prisma.flowSession.create({
      data: {
        channel: Channel.WEB,
        userId: mainPatient.id,
        phone: mainPatient.phone,
        flowId: bookingFlow.id,
        currentNodeId: "confirm",
        status: FlowSessionStatus.COMPLETED,
        data: { appointmentTypeSlug: "retorno" },
      },
    });
    await prisma.chatMessage.createMany({
      data: [
        { sessionId: sess1.id, direction: MessageDirection.OUT, type: "buttons", text: "Olá! Sou o assistente da Clínica Apnutri. Como posso ajudar?", createdAt: daysFromNow(-4, 14, 0) },
        { sessionId: sess1.id, direction: MessageDirection.IN, type: "text", text: "Agendar consulta", createdAt: daysFromNow(-4, 14, 1) },
        { sessionId: sess1.id, direction: MessageDirection.OUT, type: "buttons", text: "Qual tipo de consulta você precisa?", createdAt: daysFromNow(-4, 14, 1) },
        { sessionId: sess1.id, direction: MessageDirection.IN, type: "text", text: "Retorno presencial + BIA", createdAt: daysFromNow(-4, 14, 2) },
        { sessionId: sess1.id, direction: MessageDirection.OUT, type: "message", text: "Solicitação registrada! Você já pode confirmar seu horário via Pix.", createdAt: daysFromNow(-4, 14, 3) },
      ],
    });

    const sess2 = await prisma.flowSession.create({
      data: {
        channel: Channel.WHATSAPP,
        userId: activePatients[3].id,
        phone: activePatients[3].phone,
        flowId: welcomeFlow.id,
        currentNodeId: "hi",
        status: FlowSessionStatus.ACTIVE,
        data: {},
      },
    });
    await prisma.chatMessage.createMany({
      data: [
        { sessionId: sess2.id, direction: MessageDirection.IN, type: "text", text: "Oi! Quero enviar o comprovante da minha consulta de hoje", createdAt: hoursAgo(3) },
        { sessionId: sess2.id, direction: MessageDirection.OUT, type: "message", text: "Comprovante recebido! Seu horário está reservado enquanto a nutricionista valida.", createdAt: hoursAgo(3) },
      ],
    });
  }

  // 18. Webhooks, Consentimentos LGPD e Logs de Auditoria
  console.log("🔐 Criando webhooks mock, registros LGPD e trilha de auditoria...");
  await prisma.webhookEndpoint.createMany({
    data: [
      {
        name: "n8n — Notificações & CRM Clínico (Dev Mock)",
        url: "https://webhook.exemplo.apnutri.local/crm",
        secret: encryptSecret("dev-webhook-secret-crm-001"),
        events: ["appointment.created", "appointment.confirmed", "payment.paid", "meal_plan.published"],
        active: true,
        lastStatus: 200,
      },
      {
        name: "Automação Planilha Financeira (Pausado)",
        url: "https://webhook.exemplo.apnutri.local/financeiro",
        secret: encryptSecret("dev-webhook-secret-fin-002"),
        events: ["payment.submitted", "payment.paid"],
        active: false,
        lastStatus: 500,
        lastError: "Exemplo de falha para testar estado de alerta na interface",
      },
    ],
  });

  const ipMock = hashIp("127.0.0.1");
  await prisma.consentRecord.createMany({
    data: activePatients.flatMap((p) => [
      { userId: p.id, purpose: "clinical_data", version: "1.0", granted: true, ipHash: ipMock, userAgent: "SeedDev/1.0" },
      { userId: p.id, purpose: "terms_of_service", version: "1.0", granted: true, ipHash: ipMock, userAgent: "SeedDev/1.0" },
      { userId: p.id, purpose: "whatsapp_reminders", version: "1.0", granted: true, ipHash: ipMock, userAgent: "SeedDev/1.0" },
    ]),
  });

  await prisma.auditLog.createMany({
    data: [
      { userId: adminUser.id, actorRole: "ADMIN", ipHash: ipMock, action: "settings.updated", entity: "SiteSettings", entityId: "default", meta: { section: "pix" }, createdAt: hoursAgo(72) },
      { userId: nutriUser.id, actorRole: "NUTRITIONIST", ipHash: ipMock, action: "meal_plan.published", entity: "MealPlan", entityId: detId("plan", "mariana-active"), meta: { patient: mainPatient.email }, createdAt: hoursAgo(48) },
      { userId: nutriUser.id, actorRole: "NUTRITIONIST", ipHash: ipMock, action: "measurement.recorded", entity: "Measurement", entityId: latestMarianaMeasurementId || "bia", meta: { source: "INBODY_CSV" }, createdAt: hoursAgo(36) },
      { userId: adminUser.id, actorRole: "ADMIN", ipHash: ipMock, action: "user.role_updated", entity: "User", entityId: nutriUser.id, meta: { role: "NUTRITIONIST" }, createdAt: hoursAgo(24) },
      { userId: nutriUser.id, actorRole: "NUTRITIONIST", ipHash: ipMock, action: "feed_post.published", entity: "FeedPost", entityId: createdFeedPosts[0].id, meta: { kind: "DISH" }, createdAt: hoursAgo(12) },
      { userId: mainPatient.id, actorRole: "PATIENT", ipHash: ipMock, action: "payment_proof.uploaded", entity: "Appointment", entityId: createdMainAppts[4].id, meta: { channel: "WEB" }, createdAt: hoursAgo(2) },
    ],
  });

  // Resumo final
  const counts = await Promise.all([
    prisma.user.count(),
    prisma.food.count(),
    prisma.food.count({ where: { imagePath: { not: null } } }),
    prisma.appointment.count(),
    prisma.mealPlan.count(),
    prisma.feedPost.count(),
    prisma.foodLogEntry.count(),
    prisma.measurement.count(),
    prisma.directMessage.count(),
    prisma.communityPost.count(),
  ]);

  console.log("\n✅ Seed de desenvolvimento concluído com sucesso!");
  console.log("────────────────────────────────────────────────────────");
  console.log(`👥 Usuários:              ${counts[0]} (1 Admin, 2 Nutricionistas, 19 Pacientes)`);
  console.log(`🥗 Alimentos no catálogo: ${counts[1]} (${counts[2]} com miniatura WebP)`);
  console.log(`📅 Consultas:             ${counts[3]} (todos os status + Pix + comprovantes)`);
  console.log(`🍽️  Planos & Templates:    ${counts[4]} (planos ativos, rascunhos + 6 templates)`);
  console.log(`📰 Posts do Feed:         ${counts[5]} (6 refeições, dicas, receitas, vídeos, avisos)`);
  console.log(`📸 Diário alimentar:      ${counts[6]} registros (30 dias + fotos de pratos)`);
  console.log(`📏 Medidas & BIA:         ${counts[7]} registros (com gráficos e laudos PDF)`);
  console.log(`💬 Mensagens 1:1:         ${counts[8]} mensagens (texto, fotos e áudios WAV)`);
  console.log(`🏆 Mural Comunidade:      ${counts[9]} posts + desafios ativos`);
  console.log("────────────────────────────────────────────────────────");
  console.log("🔑 Contas principais para login:");
  console.log(`   Admin:         ${adminUser.email}  /  ${process.env.ADMIN_PASSWORD?.trim() || "Admin@123456"}`);
  console.log(`   Nutricionista: ${nutriUser.email}  /  Nutri@123456`);
  console.log(`   Paciente:      ${mainPatient.email}  /  Paciente@123456`);
  console.log("────────────────────────────────────────────────────────\n");
}

main()
  .catch((e) => {
    console.error("❌ Erro no seed-dev:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
