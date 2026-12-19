import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@apnutri/db";
import { requireUser } from "@/lib/session";
import { digitsPhone } from "@/lib/utils";

export async function POST(req: NextRequest) {
  const session = await requireUser();
  const body = await req.json();
  const phone = body.phone ? digitsPhone(body.phone) : undefined;
  await prisma.user.update({
    where: { id: session.user.id },
    data: {
      phone: phone || undefined,
      lgpdConsentAt: body.consent ? new Date() : undefined,
    },
  });
  await prisma.patientProfile.upsert({
    where: { userId: session.user.id },
    update: {},
    create: { userId: session.user.id },
  });
  return NextResponse.json({ ok: true });
}
