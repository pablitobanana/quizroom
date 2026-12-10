import { Prisma } from "@/generated/prisma/client";
import { lintQuiz, QuestionListSchema, type Question, type QuizContent } from "@/lib/quiz/schema";
import { prisma } from "./db";
import { HttpError } from "./http";

export type QuizStatus = "DRAFT" | "READY" | "ARCHIVED";

function computeStatus(content: { title: string; questions: Question[] }, current?: QuizStatus): QuizStatus {
  if (current === "ARCHIVED") return "ARCHIVED";
  return lintQuiz(content).length === 0 ? "READY" : "DRAFT";
}

export async function listQuizzes(ownerId: string, opts: { q?: string; status?: QuizStatus | "ALL" | "ACTIVE" }) {
  const where: Prisma.QuizWhereInput = { ownerId };
  if (opts.q) where.title = { contains: opts.q.slice(0, 100), mode: "insensitive" };
  if (opts.status === "ACTIVE" || !opts.status) where.status = { not: "ARCHIVED" };
  else if (opts.status !== "ALL") where.status = opts.status;
  return prisma.quiz.findMany({
    where,
    orderBy: { updatedAt: "desc" },
    select: { id: true, title: true, description: true, status: true, questionCount: true, updatedAt: true, createdAt: true },
    take: 200,
  });
}

export async function getQuiz(ownerId: string, id: string) {
  const quiz = await prisma.quiz.findFirst({ where: { id, ownerId } });
  if (!quiz) throw new HttpError(404, "Questionnaire introuvable.");
  const questions = QuestionListSchema.safeParse(quiz.questions);
  return { ...quiz, questions: questions.success ? questions.data : [] };
}

export async function createQuiz(ownerId: string, content: QuizContent) {
  return prisma.quiz.create({
    data: {
      ownerId,
      title: content.title.trim() || "Questionnaire sans titre",
      description: content.description ?? "",
      questions: content.questions as unknown as Prisma.InputJsonValue,
      questionCount: content.questions.length,
      status: computeStatus({ title: content.title || "x", questions: content.questions }),
    },
    select: { id: true },
  });
}

/** Sauvegarde avec contrôle de révision : refuse d'écraser une version plus récente. */
export async function saveQuiz(ownerId: string, id: string, content: QuizContent, revision: number) {
  const existing = await prisma.quiz.findFirst({ where: { id, ownerId }, select: { status: true, revision: true } });
  if (!existing) throw new HttpError(404, "Questionnaire introuvable.");
  const status = computeStatus(content, existing.status);
  const r = await prisma.quiz.updateMany({
    where: { id, ownerId, revision },
    data: {
      title: content.title,
      description: content.description,
      questions: content.questions as unknown as Prisma.InputJsonValue,
      questionCount: content.questions.length,
      status,
      revision: { increment: 1 },
    },
  });
  if (r.count === 0)
    throw new HttpError(409, "Ce questionnaire a été modifié ailleurs (autre onglet ?). Rechargez la page pour récupérer la dernière version.", {
      code: "conflict",
      revision: existing.revision,
    });
  const updated = await prisma.quiz.findUniqueOrThrow({ where: { id }, select: { revision: true, updatedAt: true, status: true } });
  return updated;
}

export async function setArchived(ownerId: string, id: string, archived: boolean) {
  const quiz = await getQuiz(ownerId, id);
  const status: QuizStatus = archived ? "ARCHIVED" : computeStatus({ title: quiz.title, questions: quiz.questions });
  await prisma.quiz.update({ where: { id }, data: { status, revision: { increment: 1 } } });
  return status;
}

export async function renameQuiz(ownerId: string, id: string, title: string) {
  const quiz = await getQuiz(ownerId, id);
  const status = computeStatus({ title, questions: quiz.questions }, quiz.status);
  await prisma.quiz.update({ where: { id }, data: { title, status, revision: { increment: 1 } } });
}

export async function duplicateQuiz(ownerId: string, id: string) {
  const quiz = await getQuiz(ownerId, id);
  return createQuiz(ownerId, { title: `${quiz.title} (copie)`.slice(0, 150), description: quiz.description, questions: quiz.questions });
}

export async function deleteQuiz(ownerId: string, id: string) {
  const r = await prisma.quiz.deleteMany({ where: { id, ownerId } });
  if (r.count === 0) throw new HttpError(404, "Questionnaire introuvable.");
}
