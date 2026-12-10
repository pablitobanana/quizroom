"use client";

import { Button } from "@/components/ui";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <main id="contenu" className="grid min-h-dvh place-items-center p-6 text-center">
      <div className="space-y-4">
        <h1 className="text-3xl font-black">Un problème est survenu</h1>
        <p className="text-ink-soft">Cette page n&apos;a pas pu s&apos;afficher. Vos données ne sont pas perdues.</p>
        <Button onClick={reset}>Réessayer</Button>
      </div>
    </main>
  );
}
