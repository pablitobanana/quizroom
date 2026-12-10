import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "./auth";

/** Utilisateur connecté (composants serveur et route handlers), ou null. */
export async function currentUser() {
  const s = await auth.api.getSession({ headers: await headers() });
  return s?.user ?? null;
}

export async function requireUser(next = "/animateur") {
  const u = await currentUser();
  if (!u) redirect(`/connexion?suite=${encodeURIComponent(next)}`);
  return u;
}
