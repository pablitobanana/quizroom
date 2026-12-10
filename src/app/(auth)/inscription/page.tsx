import type { Metadata } from "next";
import { SignUpForm } from "../AuthForms";

export const metadata: Metadata = { title: "Créer un compte" };

export default function Page() {
  return <SignUpForm />;
}
