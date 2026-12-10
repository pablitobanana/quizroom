import { NextResponse } from "next/server";
import { z } from "zod";
import { QuizContentSchema, LIMITS } from "@/lib/quiz/schema";
import { handler, HttpError, readJson, requireApiUser } from "@/server/http";
import { deleteQuiz, getQuiz, renameQuiz, saveQuiz, setArchived } from "@/server/quizzes";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

export const GET = handler(async (req: Request, { params }: Ctx) => {
  const user = await requireApiUser(req);
  const quiz = await getQuiz(user.id, (await params).id);
  return NextResponse.json({ quiz });
});

const SaveBody = z.object({ revision: z.number().int().min(0), content: QuizContentSchema });

/** Sauvegarde automatique de l'éditeur. */
export const PUT = handler(async (req: Request, { params }: Ctx) => {
  const user = await requireApiUser(req);
  const body = await readJson(req, SaveBody, 512 * 1024);
  const r = await saveQuiz(user.id, (await params).id, body.content, body.revision);
  return NextResponse.json(r);
});

const PatchBody = z.union([
  z.object({ archived: z.boolean() }),
  z.object({ title: z.string().trim().min(1, "Le titre est obligatoire.").max(LIMITS.title) }),
]);

export const PATCH = handler(async (req: Request, { params }: Ctx) => {
  const user = await requireApiUser(req);
  const id = (await params).id;
  const body = await readJson(req, PatchBody, 4096);
  if ("archived" in body) return NextResponse.json({ status: await setArchived(user.id, id, body.archived) });
  if ("title" in body) {
    await renameQuiz(user.id, id, body.title);
    return NextResponse.json({ ok: true });
  }
  throw new HttpError(400, "Action inconnue.");
});

export const DELETE = handler(async (req: Request, { params }: Ctx) => {
  const user = await requireApiUser(req);
  await deleteQuiz(user.id, (await params).id);
  return NextResponse.json({ ok: true });
});
