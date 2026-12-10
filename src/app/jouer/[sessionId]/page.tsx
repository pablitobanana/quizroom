import type { Metadata } from "next";
import { PlayerApp } from "./PlayerApp";

export const metadata: Metadata = { title: "En direct", robots: { index: false } };

export default async function PlayerPage({ params }: { params: Promise<{ sessionId: string }> }) {
  const { sessionId } = await params;
  return <PlayerApp sessionId={sessionId} />;
}
