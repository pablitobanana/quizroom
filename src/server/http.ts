import { NextResponse } from "next/server";
import type { z } from "zod";
import { auth } from "./auth";
import { LiveError } from "./engine";
import { clientIp, rateLimit } from "./ratelimit";

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
    public extra?: Record<string, unknown>,
  ) {
    super(message);
  }
}

const LIVE_STATUS: Record<string, number> = {
  not_found: 404,
  forbidden: 403,
  invalid_code: 404,
  full: 409,
  closed: 409,
  nickname_taken: 409,
  nickname_invalid: 400,
  invalid_quiz: 422,
  stale: 409,
  bad_state: 409,
};

export function jsonError(e: unknown) {
  if (e instanceof HttpError) return NextResponse.json({ error: e.message, ...e.extra }, { status: e.status });
  if (e instanceof LiveError) return NextResponse.json({ error: e.message, code: e.code, issues: e.issues }, { status: LIVE_STATUS[e.code] ?? 400 });
  console.error("[http] erreur", (e as Error)?.message);
  return NextResponse.json({ error: "Erreur du serveur. Réessayez dans un instant." }, { status: 500 });
}

/** Encapsule un handler : toute erreur devient une réponse JSON propre. */
export function handler<A extends unknown[]>(fn: (...args: A) => Promise<Response>) {
  return async (...args: A) => {
    try {
      return await fn(...args);
    } catch (e) {
      return jsonError(e);
    }
  };
}

export async function requireApiUser(req: Request) {
  const s = await auth.api.getSession({ headers: req.headers });
  if (!s) throw new HttpError(401, "Connectez-vous pour continuer.");
  return s.user;
}

/** Lit et valide un corps JSON avec une taille maximale. */
export async function readJson<T>(req: Request, schema: z.ZodType<T>, maxBytes = 256 * 1024): Promise<T> {
  const len = Number(req.headers.get("content-length") ?? 0);
  if (len > maxBytes) throw new HttpError(413, "Requête trop volumineuse.");
  const text = await req.text();
  if (text.length > maxBytes) throw new HttpError(413, "Requête trop volumineuse.");
  let data: unknown;
  try {
    data = JSON.parse(text || "{}");
  } catch {
    throw new HttpError(400, "Corps JSON invalide.");
  }
  const parsed = schema.safeParse(data);
  if (!parsed.success) {
    throw new HttpError(400, "Données invalides.", {
      issues: parsed.error.issues.slice(0, 20).map((i) => ({ path: i.path.join("."), message: i.message })),
    });
  }
  return parsed.data;
}

export function limit(req: Request, bucket: string, max: number, windowMs: number) {
  const ip = clientIp(req.headers);
  const r = rateLimit(`${bucket}:${ip}`, max, windowMs);
  if (!r.ok) throw new HttpError(429, `Trop de tentatives. Réessayez dans ${Math.ceil(r.retryAfterMs / 1000)} s.`);
}
