import Link from "next/link";
import { requireUser } from "@/server/session-user";
import { Logo } from "@/components/ui";
import { SignOutButton } from "./SignOutButton";

export const dynamic = "force-dynamic";

export default async function HostLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  return (
    <div className="min-h-dvh">
      <header className="border-b border-line bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-6">
            <Link href="/animateur" aria-label="Tableau de bord Quizroom">
              <Logo />
            </Link>
            <nav aria-label="Espace animateur" className="hidden gap-4 text-sm font-semibold sm:flex">
              <Link href="/animateur" className="text-ink-soft hover:text-ink">
                Tableau de bord
              </Link>
              <Link href="/animateur/generer" className="text-ink-soft hover:text-ink">
                Générer avec l&apos;IA
              </Link>
            </nav>
          </div>
          <div className="flex items-center gap-3 text-sm">
            <span className="hidden text-muted sm:inline">{user.name}</span>
            <SignOutButton />
          </div>
        </div>
      </header>
      <main id="contenu" className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        {children}
      </main>
    </div>
  );
}
