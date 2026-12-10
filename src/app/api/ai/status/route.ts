import { NextResponse } from "next/server";
import { aiConfigured } from "@/server/ai";
import { handler, requireApiUser } from "@/server/http";

export const dynamic = "force-dynamic";

export const GET = handler(async (req: Request) => {
  await requireApiUser(req);
  return NextResponse.json({ configured: aiConfigured() });
});
