import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireUser } from "@/server/session-user";
import { prisma } from "@/server/db";
import { QuestionListSchema } from "@/lib/quiz/schema";
import { Editor } from "./Editor";

export const metadata: Metadata = { title: "Éditeur" };

export default async function EditorPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser(`/animateur/questionnaires/${id}`);
  const quiz = await prisma.quiz.findFirst({ where: { id, ownerId: user.id } });
  if (!quiz) notFound();
  const questions = QuestionListSchema.safeParse(quiz.questions);
  return (
    <Editor
      quizId={quiz.id}
      initialRevision={quiz.revision}
      archived={quiz.status === "ARCHIVED"}
      initial={{ title: quiz.title, description: quiz.description, questions: questions.success ? questions.data : [] }}
    />
  );
}
