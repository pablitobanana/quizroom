import { NextResponse } from "next/server";
import { z } from "zod";
import { findSessionByCode, joinSession, LiveError } from "@/server/engine";
import { env } from "@/server/env";
import { handler, limit, readJson } from "@/server/http";
import { PLAYER_COOKIE_MAX_AGE, PLAYER_COOKIE_PREFIX } from "@/lib/session/constants";
import { SessionSettingsSchema } from "@/lib/session/settings";

export const dynamic = "force-dynamic";

/** Vérifie un code de salle avant la saisie du pseudo. */
export const GET = handler(async (req: Request) => {
  limit(req, "code", 30, 60_000);
  const code = new URL(req.url).searchParams.get("code") ?? "";
  const s = await findSessionByCode(code);
  if (!s) throw new LiveError("invalid_code", "Code de salle inconnu. Vérifiez les caractères saisis.");
  const settings = SessionSettingsSchema.parse(s.settings);
  const open = !s.locked && (s.phase === "LOBBY" || settings.lateJoin);
  return NextResponse.json({ code: s.code, title: s.title, open, started: s.phase !== "LOBBY" });
});

const Body = z.object({ code: z.string().max(20), nickname: z.string().max(60), avatar: z.string().max(24).optional() });

export const POST = handler(async (req: Request) => {
  limit(req, "join", 20, 60_000);
  const body = await readJson(req, Body, 2048);
  const r = await joinSession(body.code, body.nickname, body.avatar);
  const res = NextResponse.json({ sessionId: r.sessionId, nickname: r.nickname });
  res.cookies.set(`${PLAYER_COOKIE_PREFIX}${r.sessionId}`, r.token, {
    httpOnly: true,
    sameSite: "lax",
    secure: env.secureCookies,
    path: "/",
    maxAge: PLAYER_COOKIE_MAX_AGE,
  });
  return res;
});
