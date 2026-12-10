import type { Metadata } from "next";
import { Suspense } from "react";
import { ResetForm } from "../AuthForms";

export const metadata: Metadata = { title: "Nouveau mot de passe" };

export default function Page() {
  return (
    <Suspense>
      <ResetForm />
    </Suspense>
  );
}
