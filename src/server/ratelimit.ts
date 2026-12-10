/**
 * Limiteur de débit en mémoire (fenêtre glissante simple).
 * Suffisant pour une instance unique ; voir le README pour un déploiement multi-instances (Redis).
 */
type Bucket = { count: number; resetAt: number };
const g = globalThis as unknown as { __quizroomRate?: Map<string, Bucket> };
const buckets = g.__quizroomRate ?? (g.__quizroomRate = new Map());

export function rateLimit(key: string, limit: number, windowMs: number): { ok: boolean; retryAfterMs: number } {
  if (process.env.QUIZROOM_DISABLE_RATE_LIMIT === "1") return { ok: true, retryAfterMs: 0 };
  const now = Date.now();
  const b = buckets.get(key);
  if (!b || b.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    if (buckets.size > 10_000) for (const [k, v] of buckets) if (v.resetAt <= now) buckets.delete(k);
    return { ok: true, retryAfterMs: 0 };
  }
  b.count++;
  return b.count <= limit ? { ok: true, retryAfterMs: 0 } : { ok: false, retryAfterMs: b.resetAt - now };
}

export function clientIp(headers: Headers | Record<string, string | string[] | undefined>, fallback = "local"): string {
  const get = (k: string) => (headers instanceof Headers ? headers.get(k) : ([] as string[]).concat(headers[k] ?? [])[0]);
  // Derrière un proxy de confiance uniquement (TRUST_PROXY=1), on lit X-Forwarded-For.
  if (process.env.TRUST_PROXY === "1") {
    const fwd = get("x-forwarded-for");
    if (fwd) return fwd.split(",")[0]!.trim();
  }
  // Adresse posée par server.ts à partir de la socket TCP (écrase toute valeur fournie par le client).
  return get("x-quizroom-ip") || fallback;
}
