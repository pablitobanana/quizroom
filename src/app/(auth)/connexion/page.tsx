import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { currentUser } from "@/server/session-user";
import { SignInForm } from "../AuthForms";

export const metadata: Metadata = { title: "Connexion" };
export const dynamic = "force-dynamic";

export default async function Page() {
  if (await currentUser()) redirect("/animateur");
  // L'encart de démonstration s'affiche hors production ou si DEMO_MODE=1.
  const demo = process.env.NODE_ENV !== "production" || process.env.DEMO_MODE === "1";
  return (
    <Suspense>
      <SignInForm demo={demo} />
    </Suspense>
  );
}
