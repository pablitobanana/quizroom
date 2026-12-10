import { NextResponse } from "next/server";
import { deleteSession } from "@/server/engine";
import { handler, requireApiUser } from "@/server/http";

type Ctx = { params: Promise<{ id: string }> };

/** Supprime une session et tous ses résultats (participants, manches, réponses). */
export const DELETE = handler(async (req: Request, { params }: Ctx) => {
  const user = await requireApiUser(req);
  await deleteSession((await params).id, user.id);
  return NextResponse.json({ ok: true });
});
