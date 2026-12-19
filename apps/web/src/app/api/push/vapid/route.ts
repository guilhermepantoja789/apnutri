import { NextResponse } from "next/server";
import { vapidPublic } from "@/lib/push";

export async function GET() {
  return NextResponse.json({ key: vapidPublic() });
}
