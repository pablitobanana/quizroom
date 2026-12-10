import { NextResponse } from "next/server";
import { AiRequestSchema } from "@/lib/ai/format";
import { generateQuiz } from "@/server/ai";
import { aiErrorResponse } from "@/server/ai-http";
import { readJson, requireApiUser } from "@/server/http";
import { rateLimit } from "@/server/ratelimit";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

export async function POST(req: Request) {
  try {
    const user = await requireApiUser(req);
    if (!rateLimit(`ai:${user.id}`, 10, 10 * 60_000).ok)
      return NextResponse.json({ error: "Limite atteinte : 10 générations par tranche de 10 minutes.", code: "rate_limited" }, { status: 429 });
    const body = await readJson(req, AiRequestSchema, 64 * 1024);
    const result = await generateQuiz(body);
    return NextResponse.json(result);
  } catch (e) {
    return aiErrorResponse(e);
  }
}
