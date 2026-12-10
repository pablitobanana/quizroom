import { buildCsv } from "@/lib/session/report";
import { assertHost, loadContext } from "@/server/engine";
import { handler, HttpError, requireApiUser } from "@/server/http";

type Ctx = { params: Promise<{ id: string }> };

export const GET = handler(async (req: Request, { params }: Ctx) => {
  const user = await requireApiUser(req);
  const id = (await params).id;
  await assertHost(id, user.id);
  const ctx = await loadContext(id);
  if (!ctx) throw new HttpError(404, "Session introuvable.");
  const date = new Date(ctx.session.createdAt).toISOString().slice(0, 10);
  return new Response(buildCsv(ctx), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="quizroom-${ctx.session.code}-${date}.csv"`,
      "Cache-Control": "no-store",
    },
  });
});
