import type { Metadata } from "next";
import { mailConfigured } from "@/server/mailer";
import { ForgotForm } from "../AuthForms";

export const metadata: Metadata = { title: "Mot de passe oublié" };
export const dynamic = "force-dynamic";

export default function Page() {
  return <ForgotForm mailConfigured={mailConfigured()} />;
}
