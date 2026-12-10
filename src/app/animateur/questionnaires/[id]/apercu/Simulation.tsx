"use client";

import Link from "next/link";
import { useState } from "react";
import { QUESTION_TYPE_LABELS, type Question } from "@/lib/quiz/schema";
import { describeAnswer, describeCorrect, isAnswerCorrect, scoreAnswer, type AnswerValue } from "@/lib/session/answers";
import { publicQuestion } from "@/lib/session/views";
import { AnswerPad, QuestionTypeHint } from "@/components/live/AnswerPad";
import { MarkerBadge } from "@/components/live/parts";
import { Badge, Button, ButtonLink, Card, EmptyState, Toggle } from "@/components/ui";

/** Répétition à blanc : déroulé côté animateur/projection et réponse côté téléphone, sans session réelle ni participants. */
export function Simulation({ quizId, title, questions }: { quizId: string; title: string; questions: Question[] }) {
  const [i, setI] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [hideText, setHideText] = useState(false);
  const [answer, setAnswer] = useState<AnswerValue | null>(null);
  const [shown, setShown] = useState(0);
  if (shown !== i) {
    setShown(i);
    setRevealed(false);
    setAnswer(null);
  }

  if (!questions.length)
    return (
      <EmptyState title="Aucune question à simuler" action={<ButtonLink href={`/animateur/questionnaires/${quizId}`}>Ouvrir l&apos;éditeur</ButtonLink>}>
        Ajoutez des questions pour répéter votre session.
      </EmptyState>
    );

  const q = questions[i]!;
  const pq = publicQuestion(q, i, questions.length, [], hideText);
  const full = publicQuestion(q, i, questions.length, []);
  const correct = describeCorrect(q);
  const verdict = answer ? isAnswerCorrect(q, answer) : null;
  const points = answer ? scoreAnswer(q, answer, { elapsedMs: 3000, durationMs: (q.timeLimit ?? 20) * 1000, speedBonus: true, competitive: true }) : null;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link href={`/animateur/questionnaires/${quizId}`} className="text-sm font-semibold text-muted hover:text-ink">
          ← Retour à l&apos;éditeur
        </Link>
        <Badge tone="lagoon">Simulation — aucune donnée enregistrée</Badge>
      </div>
      <h1 className="text-2xl font-black">{title}</h1>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <Card className="space-y-5 p-6">
          <div className="flex items-center justify-between text-sm text-muted">
            <span>
              Question {i + 1}/{questions.length} · {QUESTION_TYPE_LABELS[q.type]} · {q.timeLimit ? `${q.timeLimit} s` : "durée de la session"}
            </span>
            <span>Vue animateur / projection</span>
          </div>
          <h2 className="text-3xl font-black">{q.prompt || <em className="text-muted">Sans énoncé</em>}</h2>
          {q.imageUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={q.imageUrl} alt="" referrerPolicy="no-referrer" className="max-h-56 rounded-2xl object-contain" />
          )}
          {full.choices.length > 0 && (
            <ul className="grid gap-3 sm:grid-cols-2">
              {full.choices.map((c, k) => {
                const ok = revealed && correct && (q.type === "ordering" ? false : correct.split(" | ").includes(c.text));
                return (
                  <li key={c.id} className={"flex items-center gap-3 rounded-2xl border-2 p-3 text-lg font-semibold " + (ok ? "border-ok bg-ok-soft" : "border-line bg-white")}>
                    <MarkerBadge index={k} />
                    {c.text || <em className="text-muted">vide</em>}
                    {ok && <span className="ml-auto text-ok">✓</span>}
                  </li>
                );
              })}
            </ul>
          )}
          {revealed && (
            <div className="space-y-2 rounded-2xl bg-paper p-4">
              {correct ? (
                <p>
                  <strong className="text-ok">Bonne réponse :</strong> {correct}
                </p>
              ) : (
                <p className="text-muted">Question sans bonne réponse : les résultats (répartition, nuage, réponses modérées) s&apos;afficheront ici en direct.</p>
              )}
              {q.explanation && (
                <p>
                  <strong>Explication :</strong> {q.explanation}
                </p>
              )}
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" disabled={i === 0} onClick={() => setI(i - 1)}>
              ← Précédente
            </Button>
            {!revealed ? (
              <Button variant="dark" onClick={() => setRevealed(true)}>
                Afficher la correction
              </Button>
            ) : (
              <Button variant="dark" disabled={i === questions.length - 1} onClick={() => setI(i + 1)}>
                Question suivante →
              </Button>
            )}
          </div>
        </Card>
        <div className="space-y-3">
          <Toggle checked={hideText} onChange={setHideText} label="Masquer le texte sur les téléphones" />
          <div className="rounded-[2.5rem] border-[10px] border-ink bg-paper p-4 shadow-xl">
            <div className="space-y-3">
              <QuestionTypeHint q={pq} />
              {pq.prompt && <p className="font-black">{pq.prompt}</p>}
              {answer ? (
                <div className="space-y-2 py-4 text-center">
                  <p className="text-sm font-semibold">Réponse : « {describeAnswer(q, answer)} »</p>
                  {verdict !== null && <p className={verdict ? "font-bold text-ok" : "font-bold text-danger"}>{verdict ? "✓ Correcte" : "✗ Incorrecte"}</p>}
                  {points && points.points > 0 && <p className="text-xs text-muted">≈ {points.points} pts si répondu en 3 s</p>}
                  <button type="button" className="text-xs underline" onClick={() => setAnswer(null)}>
                    Recommencer
                  </button>
                </div>
              ) : (
                <AnswerPad key={`${i}-${hideText}`} q={pq} onSubmit={setAnswer} />
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
