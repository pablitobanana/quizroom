import { NextResponse } from "next/server";
import { z } from "zod";
import { createSession } from "@/server/engine";
import { handler, limit, readJson, requireApiUser } from "@/server/http";

const Body = z.object({ quizId: z.string().min(1).max(40), settings: z.unknown() });

export const POST = handler(async (req: Request) => {
  const user = await requireApiUser(req);
  limit(req, "session-create", 20, 60_000);
  const body = await readJson(req, Body, 8192);
  const s = await createSession(user.id, body.quizId, body.settings);
  return NextResponse.json({ id: s.id, code: s.code }, { status: 201 });
});
