import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireUser } from "@/server/session-user";
import { prisma } from "@/server/db";
import { isScoredType, lintQuiz, QuestionListSchema } from "@/lib/quiz/schema";
import { LaunchForm } from "./LaunchForm";

export const metadata: Metadata = { title: "Lancer une session" };

export default async function LaunchPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser(`/animateur/questionnaires/${id}/lancer`);
  const quiz = await prisma.quiz.findFirst({ where: { id, ownerId: user.id } });
  if (!quiz) notFound();
  const parsed = QuestionListSchema.safeParse(quiz.questions);
  const questions = parsed.success ? parsed.data : [];
  const issues = lintQuiz({ title: quiz.title, questions });
  return (
    <LaunchForm
      quiz={{ id: quiz.id, title: quiz.title, archived: quiz.status === "ARCHIVED", count: questions.length }}
      issues={issues}
      hasScored={questions.some((q) => isScoredType(q.type))}
      customTimes={questions.filter((q) => q.timeLimit !== null).length}
    />
  );
}
