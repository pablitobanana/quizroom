"use client";

import { avatarEmoji } from "@/lib/avatars";
import { useEffect, useState } from "react";
import type { ProjectionView, PublicQuestion, Reveal } from "@/lib/session/views";
import { useLive, useRemaining } from "@/hooks/useLive";
import { ChoiceResults, ConnectionBanner, Countdown, Leaderboard, MarkerBadge, Podium, QrCode, ScaleResults, TextWall, WordCloud, ResultsFootnote } from "@/components/live/parts";
import { cx, Logo, Spinner } from "@/components/ui";

export function ProjectionApp({ sessionId, projectionKey }: { sessionId: string; projectionKey: string }) {
  const { view, status, error, ended, offset } = useLive<ProjectionView>({ role: "projection", sessionId, projectionKey });
  const [isFull, setIsFull] = useState(false);
  useEffect(() => {
    const on = () => setIsFull(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", on);
    return () => document.removeEventListener("fullscreenchange", on);
  }, []);
  const toggleFull = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {});

  if (error === "projection_revoked" || ended === "revoked" || ended === "deleted" || error === "not_found")
    return (
      <Center>
        <h1 className="text-5xl font-black">Lien de projection inactif</h1>
        <p className="mt-4 text-2xl text-muted">Ce lien a été révoqué ou la session n&apos;existe plus. Demandez le nouveau lien à l&apos;animateur.</p>
      </Center>
    );
  if (!view)
    return (
      <Center>
        <Spinner label="Connexion à la session…" />
      </Center>
    );

  const host = view.joinUrl.replace(/^https?:\/\//, "").replace(/\?.*$/, "");

  return (
    <div className="bg-dots flex min-h-dvh flex-col">
      <ConnectionBanner status={status} />
      <header className="flex items-center justify-between gap-6 px-10 py-5">
        <Logo className="scale-125 origin-left" />
        {view.phase !== "LOBBY" && view.phase !== "ENDED" && (
          <p className="text-2xl">
            Rejoindre : <strong>{host}</strong> · code <strong className="tracking-widest text-ember">{view.code}</strong>
          </p>
        )}
        <button type="button" onClick={toggleFull} className="rounded-xl border border-line bg-white px-4 py-2 text-base font-semibold hover:border-ink-soft">
          {isFull ? "Quitter le plein écran" : "Plein écran"}
        </button>
      </header>
      <main id="contenu" className="flex flex-1 flex-col px-10 pb-10">
        <Stage view={view} offset={offset} host={host} />
      </main>
    </div>
  );
}

function Stage({ view, offset, host }: { view: ProjectionView; offset: number; host: string }) {
  const remaining = useRemaining(view.round?.endsAt, offset, view.phase === "QUESTION_OPEN");

  if (view.phase === "LOBBY")
    return (
      <div className="grid flex-1 grid-cols-[1fr_auto] items-center gap-12">
        <div className="space-y-8">
          <h1 className="text-5xl font-black leading-tight">{view.title}</h1>
          <div className="space-y-3 text-3xl">
            <p>
              1. Allez sur <strong className="text-lagoon">{host}</strong>
            </p>
            <p>2. Saisissez le code</p>
          </div>
          <p className="inline-block rounded-3xl bg-ink px-10 py-6 font-black tracking-[0.25em] text-white" style={{ fontSize: "clamp(4rem, 9vw, 8rem)" }}>
            {view.code}
          </p>
          <div>
            <p className="mb-3 text-2xl font-bold">
              {view.playerCount} / {view.capacity} participant{view.playerCount > 1 ? "s" : ""}
              {view.locked && <span className="ml-3 rounded-full bg-warn px-3 py-1 text-lg text-white">Entrées verrouillées</span>}
            </p>
            <ul className="flex flex-wrap gap-3" aria-label="Participants présents">
              {view.lobbyPlayers.map((n) => (
                <li key={n.nickname} className="flex animate-pop items-center gap-2 rounded-full bg-white px-5 py-2 text-2xl font-bold shadow-sm ring-1 ring-line">
                  {avatarEmoji(n.avatar) && <span aria-hidden className="text-3xl">{avatarEmoji(n.avatar)}</span>}
                  {n.nickname}
                </li>
              ))}
              {view.lobbyPlayers.length === 0 && <li className="text-2xl text-muted">En attente des premiers participants…</li>}
            </ul>
          </div>
        </div>
        <div className="flex flex-col items-center gap-3">
          <QrCode value={view.joinUrl} size={340} className="shadow-xl" />
          <p className="text-xl text-muted">Scannez pour rejoindre</p>
        </div>
      </div>
    );

  if (view.phase === "ENDED" && view.final)
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-10">
        <h1 className="text-6xl font-black">{view.final.podium ? "Le podium" : "Merci à toutes et à tous !"}</h1>
        {view.final.podium ? (
          <>
            <Podium entries={view.final.podium} />
            {view.final.leaderboard && view.final.leaderboard.length > 3 && (
              <div className="w-full max-w-3xl">
                <Leaderboard entries={view.final.leaderboard.filter((e) => e.rank > 3)} big />
              </div>
            )}
          </>
        ) : (
          <p className="text-3xl text-muted">
            {view.final.respondents} participant{view.final.respondents > 1 ? "s ont" : " a"} contribué à cette session.
          </p>
        )}
      </div>
    );

  if (view.phase === "LEADERBOARD" && view.leaderboard)
    return (
      <div className="mx-auto flex w-full max-w-4xl flex-1 flex-col justify-center gap-6">
        <h1 className="text-5xl font-black">Classement</h1>
        <Leaderboard entries={view.leaderboard} big />
      </div>
    );

  const q = view.question;
  if (!q || !view.round) return <div className="flex-1" />;
  return (
    <div className="flex flex-1 flex-col gap-6">
      <div className="flex items-start justify-between gap-8">
        <div className="space-y-3">
          <p className="text-2xl font-semibold text-muted">
            Question {q.index + 1} / {q.total}
            {!q.scored && " · sans points"}
            {q.points === 2 && " · points doublés"}
          </p>
          <h1 className="font-black leading-tight" style={{ fontSize: "clamp(2.25rem, 4.2vw, 4.5rem)" }}>
            {q.prompt}
          </h1>
        </div>
        {view.phase === "QUESTION_OPEN" ? (
          <div className="flex shrink-0 flex-col items-center gap-2">
            <Countdown remainingMs={remaining} durationMs={view.round.durationMs} size="xl" />
            <p className="tabular text-3xl font-bold" aria-live="polite">
              {view.answeredCount} / {view.expectedCount} réponses
            </p>
          </div>
        ) : view.phase === "QUESTION_CLOSED" ? (
          <p className="shrink-0 rounded-2xl bg-ink px-6 py-4 text-3xl font-bold text-white">
            Temps écoulé · {view.answeredCount} / {view.expectedCount}
          </p>
        ) : null}
      </div>
      {view.reveal ? (
        <RevealPanel q={q} reveal={view.reveal} />
      ) : (
        <div className="grid flex-1 grid-cols-[minmax(0,1fr)_auto] gap-8">
          <QuestionBody q={q} />
          {q.imageUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={q.imageUrl} alt="" referrerPolicy="no-referrer" className="max-h-[45vh] max-w-[35vw] rounded-3xl object-contain" />
          )}
        </div>
      )}
    </div>
  );
}

function QuestionBody({ q }: { q: PublicQuestion }) {
  if (q.choices.length && q.type !== "ordering")
    return (
      <ul className={cx("grid content-start gap-4", q.choices.length > 2 ? "grid-cols-2" : "grid-cols-1")}>
        {q.choices.map((c, i) => (
          <li key={c.id} className="flex items-center gap-5 rounded-3xl bg-white p-5 shadow-sm ring-1 ring-line">
            <MarkerBadge index={i} size="lg" />
            <span className="text-4xl font-bold leading-tight">{c.text}</span>
          </li>
        ))}
      </ul>
    );
  if (q.type === "ordering")
    return (
      <ul className="grid content-start gap-3">
        {q.choices.map((c) => (
          <li key={c.id} className="rounded-2xl bg-white px-6 py-4 text-3xl font-bold shadow-sm ring-1 ring-line">
            {c.text}
          </li>
        ))}
        <li className="text-2xl text-muted">Remettez ces éléments dans l&apos;ordre sur votre téléphone.</li>
      </ul>
    );
  const hints: Record<string, string> = {
    shorttext: "Tapez votre réponse sur votre téléphone.",
    open: "Répondez librement depuis votre téléphone.",
    wordcloud: "Envoyez un mot depuis votre téléphone.",
    scale: q.scale ? `Choisissez une valeur de ${q.scale.min} (${q.scale.minLabel}) à ${q.scale.max} (${q.scale.maxLabel}).` : "",
  };
  return <p className="self-center text-4xl text-muted">{hints[q.type]}</p>;
}

function RevealPanel({ q, reveal }: { q: PublicQuestion; reveal: Reveal }) {
  const r = reveal.results;
  const label = (id: string) => q.choices.find((c) => c.id === id)?.text ?? "";
  return (
    <div className="grid flex-1 grid-cols-[minmax(0,2fr)_minmax(0,1fr)] gap-10">
      <div className="space-y-6">
        {r.choices && <ChoiceResults results={r} correctIds={reveal.correctChoiceIds} big />}
        {r.scale && <ScaleResults results={r} big />}
        {r.words && (
          <div className="space-y-4">
            <WordCloud words={r.words} big />
            <ResultsFootnote results={r} big />
          </div>
        )}
        {!r.words && r.texts && (
          <div className="space-y-4">
            <TextWall texts={r.texts} big />
            <ResultsFootnote results={r} big />
          </div>
        )}
        {q.type === "shorttext" && (
          <div className="space-y-2 text-3xl">
            <p>
              Réponse attendue : <strong className="text-ok">{reveal.acceptedAnswers.join(" / ")}</strong>
            </p>
            <ResultsFootnote results={r} big />
          </div>
        )}
        {q.type === "ordering" && (
          <div className="space-y-4">
            <ol className="space-y-2">
              {reveal.correctOrder.map((id, i) => (
                <li key={id} className="flex items-center gap-4 rounded-2xl bg-ok-soft px-6 py-3 text-3xl font-bold">
                  <span className="tabular text-ok">{i + 1}.</span> {label(id)}
                </li>
              ))}
            </ol>
            <ResultsFootnote results={r} big />
          </div>
        )}
      </div>
      <aside className="space-y-6">
        {r.correctCount !== null && (
          <div className="rounded-3xl bg-ok p-6 text-white">
            <p className="text-xl font-semibold opacity-90">Bonnes réponses</p>
            <p className="tabular text-6xl font-black">
              {r.correctCount}
              <span className="text-3xl font-bold opacity-80"> / {r.eligible}</span>
            </p>
          </div>
        )}
        {reveal.explanation && (
          <div className="rounded-3xl bg-white p-6 shadow-sm ring-1 ring-line">
            <p className="text-lg font-bold uppercase tracking-wide text-lagoon">Explication</p>
            <p className="mt-2 text-2xl leading-snug">{reveal.explanation}</p>
          </div>
        )}
      </aside>
    </div>
  );
}

function Center({ children }: { children: React.ReactNode }) {
  return <div className="bg-dots grid min-h-dvh place-items-center p-10 text-center text-2xl">{<div>{children}</div>}</div>;
}
