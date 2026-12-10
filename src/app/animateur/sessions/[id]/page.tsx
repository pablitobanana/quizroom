import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { prisma } from "@/server/db";
import { requireUser } from "@/server/session-user";
import { HostApp, HostBackLink } from "./HostApp";

export const metadata: Metadata = { title: "Pilotage de session" };

export default async function HostSessionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser(`/animateur/sessions/${id}`);
  const s = await prisma.liveSession.findFirst({ where: { id, hostId: user.id }, select: { id: true } });
  if (!s) notFound();
  return (
    <div className="space-y-4">
      <HostBackLink />
      <HostApp sessionId={id} />
    </div>
  );
}
