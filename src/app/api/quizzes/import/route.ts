import { NextResponse } from "next/server";
import { MAX_IMPORT_BYTES, parseImport } from "@/lib/quiz/io";
import { handler, HttpError, limit, requireApiUser } from "@/server/http";
import { createQuiz } from "@/server/quizzes";

/** Import d'un fichier JSON (corps brut). ?dryRun=1 : validation seule. */
export const POST = handler(async (req: Request) => {
  const user = await requireApiUser(req);
  limit(req, "import", 30, 60_000);
  const text = await req.text();
  if (text.length > MAX_IMPORT_BYTES) throw new HttpError(413, "Fichier trop volumineux (512 Ko maximum).");
  const r = parseImport(text);
  if (!r.ok) return NextResponse.json({ error: r.error, issues: r.issues }, { status: 422 });
  if (new URL(req.url).searchParams.get("dryRun") === "1") return NextResponse.json({ ok: true, content: r.content, warnings: r.warnings });
  const quiz = await createQuiz(user.id, r.content);
  return NextResponse.json({ id: quiz.id, warnings: r.warnings }, { status: 201 });
});
