import { NextResponse } from "next/server";
import { prisma } from "@apnutri/db";
import { getAppEnvironment } from "@/lib/env";

export async function GET() {
  try {
    await prisma.$queryRaw`SELECT 1`;
    return NextResponse.json({ ok: true, env: getAppEnvironment() });
  } catch {
    return NextResponse.json({ ok: false, env: getAppEnvironment() }, { status: 503 });
  }
}
