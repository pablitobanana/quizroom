import type { Metadata } from "next";
import { cookies } from "next/headers";
import { findSessionByCode, playerFromToken } from "@/server/engine";
import { PLAYER_COOKIE_PREFIX } from "@/lib/session/constants";
import { JoinForm } from "./JoinForm";

export const metadata: Metadata = { title: "Rejoindre une session" };
export const dynamic = "force-dynamic";

export default async function JoinPage({ searchParams }: { searchParams: Promise<{ code?: string }> }) {
  const code = ((await searchParams).code ?? "").slice(0, 12);
  let resume: { sessionId: string; nickname: string; title: string } | null = null;
  if (code) {
    const s = await findSessionByCode(code);
    if (s) {
      const token = (await cookies()).get(`${PLAYER_COOKIE_PREFIX}${s.id}`)?.value;
      const p = await playerFromToken(s.id, token);
      if (p && p.status === "ACTIVE") resume = { sessionId: s.id, nickname: p.nickname, title: s.title };
    }
  }
  return <JoinForm initialCode={code} resume={resume} />;
}
