"use client";

import { avatarEmoji } from "@/lib/avatars";
import Link from "next/link";
import { useRef, useState } from "react";
import type { PlayerView } from "@/lib/session/views";
import type { AnswerValue } from "@/lib/session/answers";
import { useLive, useRemaining } from "@/hooks/useLive";
import { AnswerPad, QuestionTypeHint } from "@/components/live/AnswerPad";
import { ChoiceResults, ConnectionBanner, Countdown, Leaderboard, ScaleResults, TextWall, WordCloud } from "@/components/live/parts";
import { ButtonLink, cx, Logo, Spinner } from "@/components/ui";

export function PlayerApp({ sessionId }: { sessionId: string }) {
  const { view, status, error, ended, offset, emit } = useLive<PlayerView>({ role: "player", sessionId });
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [pending, setPending] = useState<{ round: number; label: string } | null>(null);
  const live = useRef<HTMLParagraphElement>(null);

  const roundIndex = view?.round?.index ?? -1;
  const stepKey = `${roundIndex}:${view?.phase ?? ""}`;
  const [step, setStep] = useState(stepKey);
  if (step !== stepKey) {
    setStep(stepKey);
    setSendError(null);
    setPending(null);
  }

  if (error === "no_player")
    return (
      <Shell>
        <Message title="Vous n'êtes pas inscrit dans cette salle" tone="warn">
          Votre accès n&apos;a pas été retrouvé sur ce navigateur (session expirée ou ouverte sur un autre appareil).
          <div className="mt-6">
            <ButtonLink href="/rejoindre" size="lg">
              Rejoindre une session
            </ButtonLink>
          </div>
        </Message>
      </Shell>
    );
  if (error === "kicked" || ended === "kicked")
    return (
      <Shell>
        <Message title="Vous avez été retiré de la session" tone="danger">
          L&apos;animateur a retiré votre participation. Vos réponses ne comptent plus dans le classement.
        </Message>
      </Shell>
    );
  if (ended === "deleted" || error === "not_found")
    return (
      <Shell>
        <Message title="Session introuvable" tone="warn">
          Cette session a été supprimée par l&apos;animateur.
        </Message>
      </Shell>
    );
  if (!view)
    return (
      <Shell>
        <div className="grid min-h-[50dvh] place-items-center">
          <Spinner label="Connexion à la salle…" />
        </div>
      </Shell>
    );

  const submit = async (value: AnswerValue) => {
    if (!view.round || sending) return;
    setSending(true);
    setSendError(null);
    const ack = await emit("answer", { roundIndex: view.round.index, value });
    setSending(false);
    if (ack.ok) setPending({ round: view.round.index, label: "" });
    else setSendError(ack.message);
  };

  return (
    <Shell nickname={view.me.nickname} avatar={view.me.avatar} score={view.me.score} status={status}>
      <ConnectionBanner status={status} />
      <p ref={live} className="sr-only" aria-live="polite">
        {phaseAnnouncement(view)}
      </p>
      <Body view={view} offset={offset} sending={sending} sendError={sendError} pending={pending} onSubmit={submit} />
    </Shell>
  );
}

function phaseAnnouncement(v: PlayerView) {
  if (v.phase === "QUESTION_OPEN") return v.myAnswer ? "Réponse enregistrée." : `Question ${v.question ? v.question.index + 1 : ""} ouverte.`;
  if (v.phase === "QUESTION_CLOSED") return "Réponses closes.";
  if (v.phase === "REVEAL") return v.myAnswer?.isCorrect ? "Bonne réponse !" : "Résultats affichés.";
  if (v.phase === "ENDED") return "Session terminée.";
  return "";
}

function Body({
  view,
  offset,
  sending,
  sendError,
  pending,
  onSubmit,
}: {
  view: PlayerView;
  offset: number;
  sending: boolean;
  sendError: string | null;
  pending: { round: number } | null;
  onSubmit: (v: AnswerValue) => void;
}) {
  const remaining = useRemaining(view.round?.endsAt, offset, view.phase === "QUESTION_OPEN");

  if (view.phase === "ENDED") return <FinalSummary view={view} />;

  if (view.phase === "LOBBY")
    return (
      <Message title={`Bienvenue, ${view.me.nickname} !`} tone="ok">
        {avatarEmoji(view.me.avatar) && (
          <p aria-hidden className="mb-3 animate-pop text-7xl">
            {avatarEmoji(view.me.avatar)}
          </p>
        )}
        <p>Vous êtes dans la salle. La partie commence dès que l&apos;animateur la lance.</p>
        <div aria-hidden className="mx-auto mt-8 flex justify-center gap-2">
          {[0, 1, 2].map((i) => (
            <span key={i} className="h-3 w-3 animate-bounce rounded-full bg-lagoon" style={{ animationDelay: `${i * 0.15}s` }} />
          ))}
        </div>
        <p className="mt-6 text-sm text-muted">
          {view.playerCount} participant{view.playerCount > 1 ? "s" : ""} connecté{view.playerCount > 1 ? "s" : ""}
        </p>
      </Message>
    );

  if (view.me.waitingNextRound)
    return (
      <Message title="Vous entrez à la prochaine question" tone="info">
        La partie est en cours : vous pourrez répondre dès l&apos;ouverture de la question suivante.
      </Message>
    );

  const q = view.question;
  if (view.phase === "QUESTION_OPEN" && q && view.round) {
    const answered = view.myAnswer || pending?.round === view.round.index;
    if (answered)
      return (
        <div className="flex flex-col items-center gap-5 py-10 text-center">
          <div className="grid h-24 w-24 animate-pop place-items-center rounded-full bg-ok text-5xl text-white" aria-hidden>
            ✓
          </div>
          <h2 className="text-2xl font-black">Réponse enregistrée</h2>
          {view.myAnswer?.label && <p className="max-w-sm rounded-xl bg-white px-4 py-2 font-semibold ring-1 ring-line">« {view.myAnswer.label} »</p>}
          <p className="text-muted">Patientez jusqu&apos;à la fin du temps imparti…</p>
          <Countdown remainingMs={remaining} durationMs={view.round.durationMs} />
        </div>
      );
    const timeUp = remaining <= 0;
    return (
      <div className="space-y-5">
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-2">
            <QuestionTypeHint q={q} />
            {q.prompt ? <h2 className="text-xl font-black leading-snug sm:text-2xl">{q.prompt}</h2> : <h2 className="text-xl font-black">Regardez l&apos;écran partagé</h2>}
          </div>
          <Countdown remainingMs={remaining} durationMs={view.round.durationMs} />
        </div>
        {q.imageUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={q.imageUrl} alt="" referrerPolicy="no-referrer" className="max-h-48 w-full rounded-2xl object-contain" />
        )}
        {timeUp ? (
          <Message title="Temps écoulé" tone="warn">
            Les réponses sont en cours de clôture.
          </Message>
        ) : (
          <AnswerPad key={`${view.round.index}`} q={q} busy={sending} onSubmit={onSubmit} />
        )}
        {sendError && (
          <p role="alert" className="rounded-xl bg-danger-soft px-4 py-3 text-sm font-semibold text-danger">
            {sendError}
          </p>
        )}
      </div>
    );
  }

  if (view.phase === "QUESTION_CLOSED")
    return (
      <Message title="Réponses closes" tone="info">
        {view.myAnswer ? (
          <>
            Votre réponse : <strong>« {view.myAnswer.label} »</strong>
          </>
        ) : (
          "Vous n'avez pas répondu à cette question."
        )}
        <p className="mt-3 text-sm text-muted">Les résultats arrivent…</p>
      </Message>
    );

  if (view.phase === "REVEAL" && view.reveal && q) return <RoundResult view={view} />;

  if (view.phase === "LEADERBOARD")
    return (
      <div className="space-y-5">
        <h2 className="text-2xl font-black">Classement</h2>
        {view.me.rank !== null && (
          <p className="rounded-2xl bg-ink p-5 text-center text-white">
            <span className="block text-sm uppercase tracking-wide opacity-80">Votre rang</span>
            <span className="text-5xl font-black">{view.me.rank}</span>
            <span className="block text-sm opacity-80">{view.me.score?.toLocaleString("fr-FR")} points</span>
          </p>
        )}
        {view.leaderboard && <Leaderboard entries={view.leaderboard} highlight={view.me.id} />}
      </div>
    );

  return <Message title="Patientez…" tone="info" />;
}

function RoundResult({ view }: { view: PlayerView }) {
  const a = view.myAnswer;
  const q = view.question!;
  const r = view.reveal!;
  const scored = q.scored && view.mode === "quiz";
  const verdict = !a ? "none" : a.isCorrect === null ? "neutral" : a.isCorrect ? "ok" : "ko";
  return (
    <div className="space-y-5">
      <div
        className={cx(
          "animate-pop rounded-3xl p-6 text-center text-white",
          verdict === "ok" ? "bg-ok" : verdict === "ko" ? "bg-danger" : verdict === "none" ? "bg-ink-soft" : "bg-lagoon",
        )}
      >
        <p className="text-5xl" aria-hidden>
          {verdict === "ok" ? "✓" : verdict === "ko" ? "✗" : verdict === "none" ? "…" : "✦"}
        </p>
        <h2 className="mt-2 text-2xl font-black">
          {verdict === "ok" ? "Bonne réponse !" : verdict === "ko" ? "Mauvaise réponse" : verdict === "none" ? "Pas de réponse" : "Merci pour votre réponse"}
        </h2>
        {a && <p className="mt-1 opacity-90">Votre réponse : « {a.label} »</p>}
        {scored && (
          <p className="tabular mt-3 text-lg font-bold">
            +{a?.points ?? 0} pts
            {a?.speedBonus ? <span className="font-normal opacity-90"> (dont {a.speedBonus} de bonus rapidité)</span> : null}
          </p>
        )}
        {view.me.score !== null && <p className="tabular text-sm opacity-90">Total : {view.me.score.toLocaleString("fr-FR")} pts</p>}
      </div>
      <CorrectAnswer view={view} />
      {r.explanation && (
        <div className="rounded-2xl bg-white p-4 ring-1 ring-line">
          <p className="text-xs font-bold uppercase tracking-wide text-lagoon">Explication</p>
          <p className="mt-1">{r.explanation}</p>
        </div>
      )}
      <PublicResults view={view} />
    </div>
  );
}

function CorrectAnswer({ view }: { view: PlayerView }) {
  const q = view.question!;
  const r = view.reveal!;
  const label = (id: string) => q.choices.find((c) => c.id === id)?.text ?? "";
  let text = "";
  if (r.correctChoiceIds.length) text = r.correctChoiceIds.map(label).filter(Boolean).join(", ");
  if (r.correctOrder.length) text = r.correctOrder.map((id, i) => `${i + 1}. ${label(id)}`).join("  ");
  if (r.acceptedAnswers.length) text = r.acceptedAnswers.join(" / ");
  if (!text) return null;
  return (
    <div className="rounded-2xl bg-ok-soft p-4">
      <p className="text-xs font-bold uppercase tracking-wide text-ok">Bonne réponse</p>
      <p className="mt-1 font-semibold">{text}</p>
    </div>
  );
}

function PublicResults({ view }: { view: PlayerView }) {
  const r = view.reveal!.results;
  if (r.choices) return <ChoiceResults results={r} correctIds={view.reveal!.correctChoiceIds} />;
  if (r.scale) return <ScaleResults results={r} />;
  if (r.words) return <WordCloud words={r.words} />;
  if (r.texts) return <TextWall texts={r.texts} />;
  return null;
}

function FinalSummary({ view }: { view: PlayerView }) {
  const f = view.final;
  if (!f) return null;
  return (
    <div className="space-y-5">
      <div className="rounded-3xl bg-ink p-6 text-center text-white">
        <p className="text-sm uppercase tracking-wide opacity-80">Session terminée</p>
        <h2 className="mt-1 text-2xl font-black">Merci {view.me.nickname} !</h2>
        {f.rank !== null && (
          <p className="mt-4">
            <span className="text-6xl font-black">{f.rank}</span>
            <span className="text-xl">{f.rank === 1 ? "er" : "e"}</span>
            <span className="block text-sm opacity-80">sur {view.playerCount}</span>
          </p>
        )}
        {f.score !== null && <p className="tabular mt-3 text-2xl font-bold">{f.score.toLocaleString("fr-FR")} points</p>}
        {f.scoredQuestions > 0 && (
          <p className="text-sm opacity-80">
            {f.correct} bonne{f.correct > 1 ? "s" : ""} réponse{f.correct > 1 ? "s" : ""}
          </p>
        )}
      </div>
      <section aria-labelledby="recap">
        <h3 id="recap" className="mb-2 font-bold">
          Votre récapitulatif
        </h3>
        <ol className="space-y-2">
          {f.recap.map((r) => (
            <li key={r.index} className="rounded-xl bg-white p-3 text-sm ring-1 ring-line">
              <div className="flex items-start justify-between gap-2">
                <p className="font-semibold">
                  {r.index + 1}. {r.prompt}
                </p>
                {r.isCorrect !== null && (
                  <span className={cx("shrink-0 font-bold", r.isCorrect ? "text-ok" : "text-danger")}>{r.isCorrect ? "✓ Juste" : "✗ Faux"}</span>
                )}
              </div>
              <p className="mt-1 text-muted">
                {r.answer ? `Votre réponse : ${r.answer}` : "Sans réponse"}
                {r.points !== null && r.points > 0 && ` · +${r.points} pts`}
              </p>
            </li>
          ))}
        </ol>
      </section>
      <p className="text-center text-xs text-muted">Ce récapitulatif reste consultable sur ce navigateur pendant 7 jours.</p>
    </div>
  );
}

function Message({ title, tone, children }: { title: string; tone: "ok" | "warn" | "danger" | "info"; children?: React.ReactNode }) {
  const icon = { ok: "✓", warn: "!", danger: "✗", info: "…" }[tone];
  const color = { ok: "bg-ok", warn: "bg-warn", danger: "bg-danger", info: "bg-lagoon" }[tone];
  return (
    <div className="flex flex-col items-center py-10 text-center">
      <div aria-hidden className={cx("grid h-16 w-16 place-items-center rounded-full text-3xl font-black text-white", color)}>
        {icon}
      </div>
      <h2 className="mt-4 text-2xl font-black">{title}</h2>
      {children && <div className="mt-2 max-w-sm text-ink-soft">{children}</div>}
    </div>
  );
}

function Shell({ children, nickname, avatar, score, status }: { children: React.ReactNode; nickname?: string; avatar?: string; score?: number | null; status?: string }) {
  return (
    <div className="bg-dots min-h-dvh">
      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-line bg-paper/90 px-4 py-3 backdrop-blur">
        <Link href="/" aria-label="Accueil Quizroom">
          <Logo />
        </Link>
        {nickname && (
          <div className="flex items-center gap-2 text-sm">
            <span className={cx("h-2.5 w-2.5 rounded-full", status === "connected" ? "bg-ok" : "bg-warn")} aria-hidden />
            {avatarEmoji(avatar) && <span aria-hidden className="text-lg">{avatarEmoji(avatar)}</span>}
            <span className="max-w-32 truncate font-bold">{nickname}</span>
            {score !== null && score !== undefined && <span className="tabular rounded-full bg-ink px-2 py-0.5 text-xs font-bold text-white">{score.toLocaleString("fr-FR")} pts</span>}
            <span className="sr-only">{status === "connected" ? "connecté" : "connexion interrompue"}</span>
          </div>
        )}
      </header>
      <main id="contenu" className="mx-auto w-full max-w-xl px-4 pb-16 pt-6">
        {children}
      </main>
    </div>
  );
}
