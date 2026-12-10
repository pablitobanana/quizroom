"use client";

import Link from "next/link";
import { useState } from "react";
import type { HostView } from "@/lib/session/views";
import { QUESTION_TYPE_LABELS } from "@/lib/quiz/schema";
import { describeCorrect } from "@/lib/session/answers";
import { avatarEmoji } from "@/lib/avatars";
import { useLive, useRemaining } from "@/hooks/useLive";
import { ChoiceResults, ConnectionBanner, Countdown, Leaderboard, PHASE_LABEL, QrCode, ResultsFootnote, ScaleResults, WordCloud } from "@/components/live/parts";
import { Badge, Button, ButtonLink, Card, ConfirmDialog, cx, Spinner, Toggle } from "@/components/ui";
import { useToast } from "@/components/toast";

const ACTION_LABEL: Record<NonNullable<HostView["nextAction"]>, string> = {
  start: "Démarrer la session",
  close: "Clore les réponses",
  reveal: "Afficher les résultats",
  leaderboard: "Afficher le classement",
  next: "Question suivante",
  finish: "Résultats finaux",
};

type Cmd =
  | { type: "start" | "close" | "reveal" | "leaderboard" | "next" | "finish" }
  | { type: "kick"; playerId: string }
  | { type: "lock"; locked: boolean }
  | { type: "moderate"; answerIds: string[]; status: "APPROVED" | "REJECTED" | "PENDING" }
  | { type: "rotateProjection" };

export function HostApp({ sessionId }: { sessionId: string }) {
  const { view, status, error, offset, emit } = useLive<HostView>({ role: "host", sessionId });
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<null | { kind: "finish" } | { kind: "kick"; id: string; nickname: string } | { kind: "rotate" }>(null);
  const [liveResults, setLiveResults] = useState(false);
  const [showAnswer, setShowAnswer] = useState(false);

  if (error)
    return (
      <Card className="p-8 text-center">
        <h1 className="text-xl font-bold">{error === "forbidden" ? "Cette session appartient à un autre animateur." : error === "unauthorized" ? "Session expirée : reconnectez-vous." : "Session introuvable."}</h1>
        <ButtonLink href="/animateur" className="mt-4">
          Retour au tableau de bord
        </ButtonLink>
      </Card>
    );
  if (!view)
    return (
      <div className="grid min-h-[50vh] place-items-center">
        <Spinner label="Connexion à la session…" />
      </div>
    );

  const send = async (cmd: Cmd, key: string = cmd.type) => {
    setBusy(key);
    const transition = ["start", "close", "reveal", "leaderboard", "next", "finish"].includes(cmd.type);
    const ack = await emit("command", transition ? { ...cmd, expectedVersion: view.stateVersion } : cmd, transition ? 0 : 1);
    setBusy(null);
    if (!ack.ok) toast(ack.message, ack.code === "stale" ? "info" : "error");
    return ack.ok;
  };

  const copy = async (text: string, what: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast(`${what} copié`, "ok");
    } catch {
      toast("Copie impossible : sélectionnez le texte manuellement.", "error");
    }
  };

  const ended = view.phase === "ENDED";
  const activePlayers = view.players.filter((p) => p.status === "ACTIVE");

  return (
    <div className="space-y-6">
      <ConnectionBanner status={status} />
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-sm font-semibold text-muted">
            Session en direct · {view.mode === "quiz" ? "Quiz compétitif" : "Mode interaction"}
          </p>
          <h1 className="text-2xl font-black">{view.title}</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={ended ? "neutral" : "lagoon"}>{PHASE_LABEL[view.phase]}</Badge>
          {!ended && (
            <>
              <a href={view.projectionUrl} target="_blank" rel="noopener" className="inline-flex h-11 items-center gap-2 rounded-xl bg-lagoon px-4 font-semibold text-white hover:bg-lagoon-dark">
                Ouvrir la projection <span aria-hidden>↗</span>
                <span className="sr-only">(nouvel onglet)</span>
              </a>
              <Button variant="secondary" onClick={() => copy(view.projectionUrl, "Lien de projection")}>
                Copier le lien de projection
              </Button>
              <Button variant="ghost" onClick={() => setConfirm({ kind: "rotate" })}>
                Révoquer ce lien
              </Button>
            </>
          )}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-6">
          {/* Barre de pilotage */}
          {!ended && (
            <Card className="flex flex-wrap items-center gap-3 p-4">
              {view.nextAction && (
                <Button
                  size="lg"
                  variant={view.nextAction === "start" ? "primary" : "dark"}
                  busy={busy === view.nextAction}
                  disabled={!!busy || (view.nextAction === "start" && activePlayers.length === 0)}
                  onClick={() => send({ type: view.nextAction! })}
                >
                  {ACTION_LABEL[view.nextAction]} <span aria-hidden>→</span>
                </Button>
              )}
              {view.phase === "QUESTION_OPEN" && (
                <Button variant="secondary" disabled={!!busy} busy={busy === "reveal"} onClick={() => send({ type: "reveal" })}>
                  Clore et afficher les résultats
                </Button>
              )}
              {view.phase === "REVEAL" && view.nextAction === "leaderboard" && !view.isLastQuestion && (
                <Button variant="secondary" disabled={!!busy} onClick={() => send({ type: "next" }, "next")}>
                  Passer le classement
                </Button>
              )}
              <div className="ml-auto flex items-center gap-3">
                {view.phase === "LOBBY" && activePlayers.length === 0 && <span className="text-sm text-muted">En attente d&apos;au moins un participant.</span>}
                <Button variant="ghost" onClick={() => setConfirm({ kind: "finish" })} disabled={!!busy}>
                  Terminer la session
                </Button>
              </div>
            </Card>
          )}

          <Stage view={view} offset={offset} liveResults={liveResults} setLiveResults={setLiveResults} showAnswer={showAnswer} setShowAnswer={setShowAnswer} onModerate={(ids, st) => send({ type: "moderate", answerIds: ids, status: st }, `mod-${ids.join()}`)} copy={copy} />
        </div>

        <aside className="space-y-4">
          {!ended && (
            <Card className="space-y-3 p-4">
              <div className="flex items-baseline justify-between">
                <p className="text-sm font-semibold text-muted">Code de la salle</p>
                <button type="button" className="text-xs font-semibold text-lagoon underline" onClick={() => copy(view.joinUrl, "Lien participant")}>
                  Copier le lien
                </button>
              </div>
              <p className="text-4xl font-black tracking-[0.2em]" aria-label={`Code ${view.code.split("").join(" ")}`}>
                {view.code}
              </p>
              <Toggle
                checked={view.locked}
                onChange={(v) => send({ type: "lock", locked: v }, "lock")}
                label="Verrouiller les entrées"
                description={view.phase === "LOBBY" ? "Plus personne ne peut rejoindre." : view.settings.lateJoin ? "Les arrivées tardives sont autorisées." : "Entrées fermées depuis le démarrage."}
              />
            </Card>
          )}
          <Card className="p-4">
            <h2 className="mb-3 flex items-center justify-between font-bold">
              Participants
              <span className="tabular text-sm font-semibold text-muted">
                {activePlayers.length} / {view.capacity}
              </span>
            </h2>
            {view.players.length === 0 ? (
              <p className="text-sm text-muted">Personne pour l&apos;instant. Partagez le code ou le QR code.</p>
            ) : (
              <ul className="max-h-[50vh] space-y-1 overflow-y-auto">
                {view.players.map((p) => (
                  <li key={p.id} className={cx("flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm", p.status === "KICKED" && "opacity-50")}>
                    <span className={cx("h-2.5 w-2.5 shrink-0 rounded-full", p.connected ? "bg-ok" : "bg-ink/25")} aria-hidden />
                    {avatarEmoji(p.avatar) && <span aria-hidden>{avatarEmoji(p.avatar)}</span>}
                    <span className="min-w-0 flex-1 truncate font-semibold">
                      {p.nickname}
                      <span className="sr-only">{p.connected ? " (connecté)" : " (déconnecté)"}</span>
                    </span>
                    {p.status === "KICKED" ? (
                      <Badge tone="danger">exclu</Badge>
                    ) : (
                      <>
                        {p.waitingNextRound && <Badge>arrive</Badge>}
                        {view.phase === "QUESTION_OPEN" && (p.answered ? <Badge tone="ok">✓ répondu</Badge> : <Badge>en attente</Badge>)}
                        {view.mode === "quiz" && view.phase !== "LOBBY" && <span className="tabular text-xs text-muted">{p.score}</span>}
                        {!ended && (
                          <button
                            type="button"
                            className="rounded px-1.5 text-xs font-semibold text-danger hover:bg-danger-soft"
                            onClick={() => setConfirm({ kind: "kick", id: p.id, nickname: p.nickname })}
                            aria-label={`Exclure ${p.nickname}`}
                          >
                            Exclure
                          </button>
                        )}
                      </>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </aside>
      </div>

      <ConfirmDialog
        open={confirm?.kind === "finish"}
        title="Terminer la session ?"
        confirmLabel="Terminer"
        danger
        busy={busy === "finish"}
        onCancel={() => setConfirm(null)}
        onConfirm={async () => {
          await send({ type: "finish" });
          setConfirm(null);
        }}
      >
        Les questions restantes ne seront pas jouées. Les réponses déjà reçues sont conservées et les résultats finaux s&apos;affichent sur tous les écrans.
      </ConfirmDialog>
      <ConfirmDialog
        open={confirm?.kind === "kick"}
        title="Exclure ce participant ?"
        confirmLabel="Exclure"
        danger
        onCancel={() => setConfirm(null)}
        onConfirm={async () => {
          if (confirm?.kind === "kick") await send({ type: "kick", playerId: confirm.id }, "kick");
          setConfirm(null);
        }}
      >
        {confirm?.kind === "kick" && (
          <>
            <strong>{confirm.nickname}</strong> sera déconnecté immédiatement et ne pourra plus répondre. Ses réponses restent dans le rapport (marquées « exclu ») mais ne comptent plus dans
            le classement ni dans les statistiques publiques. Sa place est libérée.
          </>
        )}
      </ConfirmDialog>
      <ConfirmDialog
        open={confirm?.kind === "rotate"}
        title="Révoquer le lien de projection ?"
        confirmLabel="Révoquer et créer un nouveau lien"
        onCancel={() => setConfirm(null)}
        onConfirm={async () => {
          if (await send({ type: "rotateProjection" }, "rotate")) toast("Nouveau lien de projection créé : rouvrez la projection.", "ok");
          setConfirm(null);
        }}
      >
        Les écrans ouverts avec l&apos;ancien lien seront déconnectés. Un nouveau lien sera disponible via « Ouvrir la projection ».
      </ConfirmDialog>
    </div>
  );
}

function Stage({
  view,
  offset,
  liveResults,
  setLiveResults,
  showAnswer,
  setShowAnswer,
  onModerate,
  copy,
}: {
  view: HostView;
  offset: number;
  liveResults: boolean;
  setLiveResults: (v: boolean) => void;
  showAnswer: boolean;
  setShowAnswer: (v: boolean) => void;
  onModerate: (ids: string[], status: "APPROVED" | "REJECTED" | "PENDING") => void;
  copy: (t: string, w: string) => void;
}) {
  const remaining = useRemaining(view.round?.endsAt, offset, view.phase === "QUESTION_OPEN");

  if (view.phase === "LOBBY")
    return (
      <Card className="grid gap-6 p-6 md:grid-cols-[1fr_auto]">
        <div className="space-y-4">
          <h2 className="text-xl font-bold">Salle d&apos;attente</h2>
          <p className="text-ink-soft">
            Les participants rejoignent sur <strong>{view.joinUrl.replace(/^https?:\/\//, "").replace(/\?.*$/, "")}</strong> avec le code{" "}
            <strong className="tracking-widest text-ember">{view.code}</strong>, ou en scannant le QR code.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" size="sm" onClick={() => copy(view.joinUrl, "Lien participant")}>
              Copier le lien participant
            </Button>
          </div>
          <dl className="grid grid-cols-2 gap-3 text-sm">
            <Setting label="Questions" value={String(view.totalQuestions)} />
            <Setting label="Durée par défaut" value={`${view.settings.defaultTimeLimit} s`} />
            <Setting label="Classement" value={{ each: "Après chaque manche", end: "À la fin", never: "Jamais" }[view.settings.leaderboard]} />
            <Setting label="Bonus de rapidité" value={view.settings.speedBonus ? "Activé" : "Désactivé"} />
            <Setting label="Arrivées tardives" value={view.settings.lateJoin ? "Autorisées" : "Refusées"} />
            <Setting label="Texte sur téléphones" value={view.settings.showOnPhones ? "Affiché" : "Masqué"} />
          </dl>
        </div>
        <QrCode value={view.joinUrl} size={200} className="ring-1 ring-line" />
      </Card>
    );

  if (view.phase === "ENDED")
    return (
      <Card className="space-y-5 p-6">
        <h2 className="text-xl font-bold">Session terminée</h2>
        <div className="flex flex-wrap gap-2">
          <ButtonLink href={`/animateur/sessions/${view.sessionId}/rapport`}>Voir le rapport détaillé</ButtonLink>
          <a className="inline-flex h-11 items-center rounded-xl border border-line bg-white px-4 font-semibold hover:border-ink-soft" href={`/api/sessions/${view.sessionId}/export`}>
            Exporter en CSV
          </a>
          <ButtonLink href="/animateur" variant="ghost">
            Tableau de bord
          </ButtonLink>
        </div>
        {view.mode === "quiz" && (
          <section>
            <h3 className="mb-2 font-bold">Classement final</h3>
            <Leaderboard entries={view.leaderboard} />
          </section>
        )}
      </Card>
    );

  if (view.phase === "LEADERBOARD")
    return (
      <Card className="space-y-4 p-6">
        <h2 className="text-xl font-bold">Classement après la question {view.round ? view.round.index + 1 : ""}</h2>
        <p className="text-sm text-muted">La projection affiche les 5 premiers ; vous voyez le classement complet.</p>
        <Leaderboard entries={view.leaderboard} />
        {view.nextQuestion && <NextUp view={view} />}
      </Card>
    );

  const q = view.question;
  if (!q || !view.round) return null;
  const full = q.full;
  const results = view.results;
  const showResults = view.phase === "REVEAL" || liveResults;
  const moderated = full.type === "wordcloud" || full.type === "open";

  return (
    <div className="space-y-6">
      <Card className="space-y-4 p-6">
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1">
            <p className="text-sm font-semibold text-muted">
              Question {q.index + 1}/{q.total} · {QUESTION_TYPE_LABELS[full.type]}
              {q.scored && (q.points === 2 ? " · points doublés" : " · avec points")}
            </p>
            <h2 className="text-2xl font-black">{full.prompt}</h2>
          </div>
          {view.phase === "QUESTION_OPEN" && <Countdown remainingMs={remaining} durationMs={view.round.durationMs} />}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <p className="tabular rounded-xl bg-ink px-4 py-2 text-lg font-bold text-white" aria-live="polite">
            {view.answeredCount} / {view.expectedCount} réponses
          </p>
          {view.phase === "QUESTION_CLOSED" && <Badge tone="warn">Réponses closes</Badge>}
        </div>
        {(describeCorrect(full) || full.explanation) &&
          (showAnswer || view.phase === "REVEAL" ? (
            <div className="space-y-2">
              {describeCorrect(full) && (
                <p className="rounded-xl bg-ok-soft px-4 py-2 text-sm">
                  <span className="font-bold text-ok">Bonne réponse :</span> {describeCorrect(full)}
                </p>
              )}
              {full.explanation && <p className="text-sm text-muted">Explication prévue : {full.explanation}</p>}
              {view.phase !== "REVEAL" && (
                <Button size="sm" variant="ghost" onClick={() => setShowAnswer(false)}>
                  Masquer la bonne réponse
                </Button>
              )}
            </div>
          ) : (
            <Button size="sm" variant="secondary" onClick={() => setShowAnswer(true)}>
              Afficher la bonne réponse
            </Button>
          ))}
      </Card>

      {results && (
        <Card className="space-y-4 p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="font-bold">{view.phase === "REVEAL" ? "Résultats de la manche" : "Réponses reçues"}</h3>
            {view.phase !== "REVEAL" && !moderated && (
              <div className="w-72">
                <Toggle checked={liveResults} onChange={setLiveResults} label="Voir la répartition en direct" description="Sur votre écran uniquement." />
              </div>
            )}
          </div>
          {showResults && results.choices && <ChoiceResults results={results} correctIds={view.reveal?.correctChoiceIds ?? []} showCorrect={view.phase === "REVEAL"} />}
          {showResults && results.scale && <ScaleResults results={results} />}
          {showResults && results.groups && (
            <>
              <ul className="space-y-1 text-sm">
                {results.groups.map((g) => (
                  <li key={g.text} className="flex justify-between rounded-lg bg-paper px-3 py-1.5">
                    <span className={cx("font-semibold", g.correct ? "text-ok" : "text-ink")}>
                      {g.correct ? "✓ " : "✗ "}
                      {g.text}
                    </span>
                    <span className="tabular">{g.count}</span>
                  </li>
                ))}
              </ul>
              <ResultsFootnote results={results} />
            </>
          )}
          {showResults && full.type === "ordering" && <ResultsFootnote results={results} />}
          {moderated && <ModerationQueue results={results} onModerate={onModerate} wordcloud={full.type === "wordcloud"} />}
          {!showResults && !moderated && <p className="text-sm text-muted">La répartition reste masquée jusqu&apos;à l&apos;affichage des résultats.</p>}
        </Card>
      )}
      {(view.phase === "REVEAL" || view.phase === "QUESTION_CLOSED") && view.nextQuestion && <NextUp view={view} />}
    </div>
  );
}

function ModerationQueue({ results, onModerate, wordcloud }: { results: NonNullable<HostView["results"]>; onModerate: (ids: string[], s: "APPROVED" | "REJECTED" | "PENDING") => void; wordcloud: boolean }) {
  const texts = results.texts ?? [];
  const pending = texts.filter((t) => t.moderation === "PENDING");
  const approved = texts.filter((t) => t.moderation === "APPROVED");
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-ink-soft">
          Modération : <strong>{pending.length}</strong> en attente · <strong>{approved.length}</strong> approuvée{approved.length > 1 ? "s" : ""} (visibles sur la projection après la clôture).
        </p>
        {pending.length > 0 && (
          <Button size="sm" variant="live" onClick={() => onModerate(pending.map((t) => t.answerId), "APPROVED")}>
            Tout approuver ({pending.length})
          </Button>
        )}
      </div>
      {texts.length === 0 ? (
        <p className="text-sm text-muted">Aucune contribution pour l&apos;instant.</p>
      ) : (
        <ul className="max-h-96 space-y-2 overflow-y-auto">
          {texts.map((t) => (
            <li key={t.answerId} className={cx("flex items-start gap-3 rounded-xl border px-3 py-2", t.moderation === "APPROVED" ? "border-ok/40 bg-ok-soft" : t.moderation === "REJECTED" ? "border-line bg-paper opacity-60" : "border-line bg-white")}>
              <div className="min-w-0 flex-1">
                <p className={cx("break-words", t.moderation === "REJECTED" && "line-through")}>{t.text}</p>
                <p className="text-xs text-muted">
                  {t.nickname} · {t.moderation === "APPROVED" ? "approuvée" : t.moderation === "REJECTED" ? "masquée" : "en attente"}
                </p>
              </div>
              <div className="flex shrink-0 gap-1">
                {t.moderation !== "APPROVED" && (
                  <Button size="sm" variant="secondary" onClick={() => onModerate([t.answerId], "APPROVED")} aria-label={`Approuver « ${t.text} »`}>
                    Approuver
                  </Button>
                )}
                {t.moderation !== "REJECTED" && (
                  <Button size="sm" variant="ghost" onClick={() => onModerate([t.answerId], "REJECTED")} aria-label={`Masquer « ${t.text} »`}>
                    Masquer
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {wordcloud && results.words && results.words.length > 0 && (
        <div className="rounded-xl bg-paper p-4">
          <p className="mb-2 text-xs font-semibold text-muted">Aperçu (contributions non masquées)</p>
          <WordCloud words={results.words} />
        </div>
      )}
    </div>
  );
}

function NextUp({ view }: { view: HostView }) {
  if (!view.nextQuestion) return null;
  return (
    <p className="rounded-xl border border-dashed border-line px-4 py-3 text-sm text-muted">
      Ensuite : <strong className="text-ink">Q{view.nextQuestion.index + 1}</strong> · {view.nextQuestion.prompt} ({QUESTION_TYPE_LABELS[view.nextQuestion.type]})
    </p>
  );
}

function Setting({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-paper px-3 py-2">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="font-semibold">{value}</dd>
    </div>
  );
}

export function HostBackLink() {
  return (
    <Link href="/animateur" className="text-sm font-semibold text-muted hover:text-ink">
      ← Tableau de bord
    </Link>
  );
}
