import { ButtonLink, Logo } from "@/components/ui";

export default function NotFound() {
  return (
    <main id="contenu" className="bg-dots grid min-h-dvh place-items-center p-6 text-center">
      <div className="space-y-4">
        <Logo />
        <h1 className="text-3xl font-black">Page introuvable</h1>
        <p className="text-ink-soft">Le lien est peut-être erroné, ou la ressource n&apos;est pas accessible avec votre compte.</p>
        <ButtonLink href="/">Retour à l&apos;accueil</ButtonLink>
      </div>
    </main>
  );
}
