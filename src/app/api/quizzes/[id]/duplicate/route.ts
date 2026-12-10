import { NextResponse } from "next/server";
import { handler, requireApiUser } from "@/server/http";
import { duplicateQuiz } from "@/server/quizzes";

type Ctx = { params: Promise<{ id: string }> };

export const POST = handler(async (req: Request, { params }: Ctx) => {
  const user = await requireApiUser(req);
  const q = await duplicateQuiz(user.id, (await params).id);
  return NextResponse.json({ id: q.id }, { status: 201 });
});
