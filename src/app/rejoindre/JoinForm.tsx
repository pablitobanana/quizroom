"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { api, Button, ButtonLink, Card, Field, Input, Logo } from "@/components/ui";
import { LIMITS } from "@/lib/quiz/schema";

type Room = { code: string; title: string; open: boolean; started: boolean };

export function JoinForm({ initialCode, resume }: { initialCode: string; resume: { sessionId: string; nickname: string; title: string } | null }) {
  const router = useRouter();
  const [code, setCode] = useState(initialCode.toUpperCase());
  const [room, setRoom] = useState<Room | null>(null);
  const [nickname, setNickname] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const nickRef = useRef<HTMLInputElement>(null);
  const checked = useRef(false);

  const check = async (c: string) => {
    setBusy(true);
    setError(null);
    try {
      const r = await api<Room>(`/api/join?code=${encodeURIComponent(c)}`);
      setRoom(r);
      setTimeout(() => nickRef.current?.focus(), 50);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (initialCode && !resume && !checked.current) {
      checked.current = true;
      void check(initialCode);
    }
  }, [initialCode, resume]);

  const join = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ sessionId: string }>("/api/join", { method: "POST", json: { code: room?.code ?? code, nickname } });
      router.push(`/jouer/${r.sessionId}`);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };

  return (
    <div className="bg-dots flex min-h-dvh flex-col">
      <header className="px-4 py-4">
        <Link href="/" aria-label="Accueil Quizroom">
          <Logo />
        </Link>
      </header>
      <main id="contenu" className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 pb-16">
        <Card className="p-6 sm:p-8">
          {resume ? (
            <div className="space-y-4 text-center">
              <h1 className="text-2xl font-black">Vous êtes déjà dans cette salle</h1>
              <p className="text-ink-soft">
                « {resume.title} » — pseudo <strong>{resume.nickname}</strong>
              </p>
              <ButtonLink href={`/jouer/${resume.sessionId}`} size="lg" className="w-full">
                Reprendre ma place
              </ButtonLink>
            </div>
          ) : !room ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void check(code);
              }}
              className="space-y-5"
            >
              <h1 className="text-2xl font-black">Rejoindre une session</h1>
              <Field label="Code de la salle" hint="6 caractères, affichés sur l'écran de l'animateur." error={error}>
                {(p) => (
                  <Input
                    {...p}
                    value={code}
                    onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8))}
                    inputMode="text"
                    autoCapitalize="characters"
                    autoComplete="off"
                    autoFocus
                    placeholder="EX. K7MPQX"
                    className="h-16 text-center text-3xl font-black tracking-[0.3em] uppercase"
                  />
                )}
              </Field>
              <Button type="submit" size="lg" className="w-full" disabled={code.length < 4} busy={busy}>
                Continuer
              </Button>
            </form>
          ) : (
            <form onSubmit={join} className="space-y-5">
              <div>
                <p className="text-sm font-semibold text-lagoon">Salle {room.code}</p>
                <h1 className="text-2xl font-black">{room.title}</h1>
              </div>
              {!room.open ? (
                <p role="alert" className="rounded-xl bg-warn-soft p-4 text-sm font-semibold text-warn">
                  {room.started ? "La session a déjà commencé et les entrées sont fermées." : "L'animateur a verrouillé les entrées pour le moment."}
                </p>
              ) : (
                <>
                  {room.started && <p className="rounded-xl bg-lagoon-soft p-3 text-sm text-lagoon-dark">La partie est en cours : vous entrerez à la question suivante.</p>}
                  <Field label="Votre pseudo" hint={`2 à ${LIMITS.nickname} caractères. Pas besoin de compte ni d'e-mail.`} error={error}>
                    {(p) => (
                      <Input {...p} ref={nickRef} value={nickname} maxLength={LIMITS.nickname} onChange={(e) => setNickname(e.target.value)} autoComplete="nickname" className="h-14 text-lg" />
                    )}
                  </Field>
                  <Button type="submit" size="lg" className="w-full" disabled={nickname.trim().length < 2} busy={busy}>
                    Entrer dans la salle
                  </Button>
                </>
              )}
              <button
                type="button"
                className="w-full text-sm font-semibold text-muted underline"
                onClick={() => {
                  setRoom(null);
                  setError(null);
                }}
              >
                Changer de code
              </button>
            </form>
          )}
        </Card>
      </main>
    </div>
  );
}
