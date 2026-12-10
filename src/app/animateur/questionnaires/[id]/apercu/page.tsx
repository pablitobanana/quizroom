import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireUser } from "@/server/session-user";
import { prisma } from "@/server/db";
import { QuestionListSchema } from "@/lib/quiz/schema";
import { Simulation } from "./Simulation";

export const metadata: Metadata = { title: "Simulation" };

export default async function PreviewPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser(`/animateur/questionnaires/${id}/apercu`);
  const quiz = await prisma.quiz.findFirst({ where: { id, ownerId: user.id } });
  if (!quiz) notFound();
  const parsed = QuestionListSchema.safeParse(quiz.questions);
  return <Simulation quizId={quiz.id} title={quiz.title} questions={parsed.success ? parsed.data : []} />;
}
