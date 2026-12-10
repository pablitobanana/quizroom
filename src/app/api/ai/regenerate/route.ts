import { NextResponse } from "next/server";
import { z } from "zod";
import { AiRequestSchema } from "@/lib/ai/format";
import { QuestionSchema } from "@/lib/quiz/schema";
import { regenerateQuestion } from "@/server/ai";
import { aiErrorResponse } from "@/server/ai-http";
import { readJson, requireApiUser } from "@/server/http";
import { rateLimit } from "@/server/ratelimit";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const Body = z.object({ request: AiRequestSchema, question: QuestionSchema, others: z.array(z.string().max(300)).max(100).default([]) });

export async function POST(req: Request) {
  try {
    const user = await requireApiUser(req);
    if (!rateLimit(`ai-q:${user.id}`, 30, 10 * 60_000).ok)
      return NextResponse.json({ error: "Limite atteinte : patientez quelques minutes.", code: "rate_limited" }, { status: 429 });
    const body = await readJson(req, Body, 64 * 1024);
    const question = await regenerateQuestion(body.request, body.question, body.others);
    return NextResponse.json({ question });
  } catch (e) {
    return aiErrorResponse(e);
  }
}
