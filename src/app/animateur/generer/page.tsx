import type { Metadata } from "next";
import { AiGenerator } from "./AiGenerator";
import { aiConfigured } from "@/server/ai";

export const metadata: Metadata = { title: "Générer avec l'IA" };
export const dynamic = "force-dynamic";

export default function GeneratePage() {
  return <AiGenerator configured={aiConfigured()} />;
}
