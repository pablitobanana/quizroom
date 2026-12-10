import { NextResponse } from "next/server";
import { z } from "zod";
import { QuizContentSchema } from "@/lib/quiz/schema";
import { handler, readJson, requireApiUser } from "@/server/http";
import { createQuiz, listQuizzes } from "@/server/quizzes";

export const dynamic = "force-dynamic";

export const GET = handler(async (req: Request) => {
  const user = await requireApiUser(req);
  const p = new URL(req.url).searchParams;
  const status = z.enum(["ALL", "ACTIVE", "DRAFT", "READY", "ARCHIVED"]).catch("ACTIVE").parse(p.get("status") ?? "ACTIVE");
  const quizzes = await listQuizzes(user.id, { q: p.get("q") ?? undefined, status });
  return NextResponse.json({ quizzes });
});

const Body = z.object({ content: QuizContentSchema.optional() });

export const POST = handler(async (req: Request) => {
  const user = await requireApiUser(req);
  const body = await readJson(req, Body, 512 * 1024);
  const quiz = await createQuiz(user.id, body.content ?? { title: "Nouveau questionnaire", description: "", questions: [] });
  return NextResponse.json({ id: quiz.id }, { status: 201 });
});
