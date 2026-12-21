import { PrismaClient, Role } from "@prisma/client";
import { hash } from "bcryptjs";
import { randomBytes } from "crypto";

const prisma = new PrismaClient();

/**
 * Seed sintético exclusivo para ambiente de homologação (staging).
 * Garante que staging nunca dependa de dumps de produção com PII real (LGPD).
 * Idempotente e bloqueado fora de APP_ENV=staging.
 */
async function main() {
  if (process.env.APP_ENV !== "staging") {
    console.log("[seed-staging] Ignorado porque APP_ENV !== 'staging'.");
    return;
  }

  const demoEmail = "paciente.staging@apnutri.local";
  const configuredDemoPassword = process.env.STAGING_DEMO_PATIENT_PASSWORD?.trim();
  const demoPassword = configuredDemoPassword || randomBytes(16).toString("base64url");

  const existing = await prisma.user.findUnique({ where: { email: demoEmail } });
  if (!existing) {
    const userId = randomBytes(16).toString("hex");
    const accountId = randomBytes(16).toString("hex");
    const password = await hash(demoPassword, 12);

    await prisma.user.create({
      data: {
        id: userId,
        name: "Paciente Sintético (Staging)",
        email: demoEmail,
        emailVerified: true,
        phone: "5511999990001",
        role: Role.PATIENT,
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
        profile: {
          create: {
            activityLevel: "moderate",
            occupation: "QA / Homologação",
            region: "Sudeste",
            adminNotes: "Conta sintética gerada automaticamente para validação em staging (sem PII real).",
          },
        },
      },
    });
    console.log(`[seed-staging] Paciente sintético criado: ${demoEmail}`);
  } else {
    console.log(`[seed-staging] Paciente sintético já existe: ${demoEmail}`);
  }

  console.log("[seed-staging] Concluído.");
}

main()
  .catch((err) => {
    console.error("[seed-staging] Erro:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
