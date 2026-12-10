import type { Metadata } from "next";
import { prisma } from "@/server/db";
import { requireUser } from "@/server/session-user";
import { Dashboard, type SessionRow } from "./Dashboard";

export const metadata: Metadata = { title: "Tableau de bord" };

export default async function DashboardPage() {
  const user = await requireUser();
  const sessions = await prisma.liveSession.findMany({
    where: { hostId: user.id },
    orderBy: { createdAt: "desc" },
    take: 100,
    select: {
      id: true,
      title: true,
      code: true,
      phase: true,
      createdAt: true,
      endedAt: true,
      currentIndex: true,
      questions: true,
      _count: { select: { players: { where: { status: "ACTIVE" } } } },
    },
  });
  const rows: SessionRow[] = sessions.map((s) => ({
    id: s.id,
    title: s.title,
    code: s.code,
    phase: s.phase,
    createdAt: s.createdAt.toISOString(),
    endedAt: s.endedAt?.toISOString() ?? null,
    players: s._count.players,
    questionCount: Array.isArray(s.questions) ? s.questions.length : 0,
    currentIndex: s.currentIndex,
  }));
  return <Dashboard userName={user.name} sessions={rows} />;
}
