import type { Metadata } from "next";
import { ProjectionApp } from "./ProjectionApp";

export const metadata: Metadata = { title: "Projection", robots: { index: false } };

export default async function ProjectionPage({ params, searchParams }: { params: Promise<{ sessionId: string }>; searchParams: Promise<{ k?: string }> }) {
  const { sessionId } = await params;
  const { k } = await searchParams;
  return <ProjectionApp sessionId={sessionId} projectionKey={k ?? ""} />;
}
