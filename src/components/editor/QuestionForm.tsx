"use client";

import { useState } from "react";
import {
  convertQuestion,
  isSafeImageUrl,
  isScoredType,
  LIMITS,
  newId,
  QUESTION_TYPE_LABELS,
  QUESTION_TYPES,
  type Issue,
  type Question,
  type QuestionType,
} from "@/lib/quiz/schema";
import { Button, cx, Field, Input, Select, Textarea, Toggle } from "@/components/ui";
import { MarkerBadge } from "@/components/live/parts";

type Props = { q: Question; onChange: (q: Question) => void; issues: Issue[]; idPrefix?: string };

export function QuestionForm({ q, onChange, issues, idPrefix = "qf" }: Props) {
  const err = (field: string) =>
    issues
      .filter((i) => i.field === field || i.field.startsWith(field + "."))
      .map((i) => i.message)
      .join(" ") || undefined;
  const set = <K extends keyof Question>(k: K, v: Question[K]) => onChange({ ...q, [k]: v } as Question);
  const [imgError, setImgError] = useState(false);

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-[1fr_auto]">
        <Field label="Type de question" id={`${idPrefix}-type`}>
          {(p) => (
            <Select {...p} value={q.type} onChange={(e) => onChange(convertQuestion(q, e.target.value as QuestionType))}>
              {QUESTION_TYPES.map((t) => (
                <option key={t} value={t}>
                  {QUESTION_TYPE_LABELS[t]}
                  {isScoredType(t) ? "" : " (sans points)"}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Temps de réponse" id={`${idPrefix}-time`}>
          {(p) => (
            <Select {...p} value={q.timeLimit ?? ""} onChange={(e) => set("timeLimit", e.target.value ? Number(e.target.value) : null)}>
              <option value="">Durée de la session</option>
              {[5, 10, 15, 20, 30, 45, 60, 90, 120, 180, 240, 300].map((s) => (
                <option key={s} value={s}>
                  {s < 60 ? `${s} secondes` : `${s / 60} min${s % 60 ? ` ${s % 60} s` : ""}`}
                </option>
              ))}
            </Select>
          )}
        </Field>
      </div>

      <Field label="Énoncé" error={err("prompt")} hint={`${q.prompt.length}/${LIMITS.prompt}`} id={`${idPrefix}-prompt`}>
        {(p) => <Textarea {...p} value={q.prompt} maxLength={LIMITS.prompt} onChange={(e) => set("prompt", e.target.value)} placeholder="Saisissez la question…" className="min-h-20 text-lg" />}
      </Field>

      <TypeFields q={q} onChange={onChange} err={err} idPrefix={idPrefix} />

      <details className="group rounded-xl border border-line bg-paper/60 p-4" open={!!q.imageUrl || !!q.explanation || undefined}>
        <summary className="cursor-pointer text-sm font-semibold">Visuel, explication et barème</summary>
        <div className="mt-4 space-y-4">
          <Field
            label="Image (facultative)"
            id={`${idPrefix}-img`}
            hint="Adresse https d'une image publique. Elle est chargée directement par les navigateurs, jamais par le serveur."
            error={q.imageUrl && !isSafeImageUrl(q.imageUrl) ? "L'image doit être une URL https valide." : imgError ? "Impossible d'afficher cette image (lien cassé ou non public)." : undefined}
          >
            {(p) => (
              <Input
                {...p}
                type="url"
                inputMode="url"
                value={q.imageUrl}
                maxLength={LIMITS.imageUrl}
                placeholder="https://…"
                onChange={(e) => {
                  setImgError(false);
                  set("imageUrl", e.target.value.trim());
                }}
              />
            )}
          </Field>
          {q.imageUrl && isSafeImageUrl(q.imageUrl) && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={q.imageUrl} alt="Aperçu du visuel" referrerPolicy="no-referrer" onError={() => setImgError(true)} className="max-h-40 rounded-xl object-contain" />
          )}
          <Field label="Explication affichée à la correction" hint={`${q.explanation.length}/${LIMITS.explanation}`} id={`${idPrefix}-expl`}>
            {(p) => <Textarea {...p} value={q.explanation} maxLength={LIMITS.explanation} onChange={(e) => set("explanation", e.target.value)} placeholder="Pourquoi est-ce la bonne réponse ?" />}
          </Field>
          {"points" in q && (
            <Field label="Barème" id={`${idPrefix}-points`} hint="Standard : jusqu'à 1 000 points (700 + bonus de rapidité si activé).">
              {(p) => (
                <Select {...p} value={q.points} onChange={(e) => onChange({ ...q, points: Number(e.target.value) as 0 | 1 | 2 })}>
                  <option value={1}>Standard (1 000 pts)</option>
                  <option value={2}>Double (2 000 pts)</option>
                  <option value={0}>Sans points</option>
                </Select>
              )}
            </Field>
          )}
        </div>
      </details>
    </div>
  );
}

function TypeFields({ q, onChange, err, idPrefix }: { q: Question; onChange: (q: Question) => void; err: (f: string) => string | undefined; idPrefix: string }) {
  switch (q.type) {
    case "single":
    case "multiple": {
      const choices = q.choices;
      const update = (i: number, patch: Partial<(typeof choices)[number]>) =>
        onChange({
          ...q,
          choices: choices.map((c, k) => (k === i ? { ...c, ...patch } : q.type === "single" && patch.correct ? { ...c, correct: false } : c)),
        });
      return (
        <fieldset className="space-y-3">
          <legend className="mb-2 text-sm font-semibold">
            Choix {q.type === "single" ? "— cochez la bonne réponse" : "— cochez toutes les bonnes réponses"}
          </legend>
          {choices.map((c, i) => (
            <div key={c.id} className="flex items-center gap-2">
              <MarkerBadge index={i} size="sm" />
              <label className="sr-only" htmlFor={`${idPrefix}-c-${c.id}`}>
                Libellé du choix {String.fromCharCode(65 + i)}
              </label>
              <Input
                id={`${idPrefix}-c-${c.id}`}
                value={c.text}
                maxLength={LIMITS.choice}
                aria-invalid={!!err(`choices.${i}`) || undefined}
                onChange={(e) => update(i, { text: e.target.value })}
                placeholder={`Choix ${String.fromCharCode(65 + i)}`}
              />
              <label className={cx("flex h-11 shrink-0 cursor-pointer items-center gap-2 rounded-xl border px-3 text-sm font-semibold", c.correct ? "border-ok bg-ok-soft text-ok" : "border-line bg-white")}>
                <input
                  type={q.type === "single" ? "radio" : "checkbox"}
                  name={`${idPrefix}-correct`}
                  checked={c.correct}
                  onChange={(e) => update(i, { correct: q.type === "single" ? true : e.target.checked })}
                  className="h-4 w-4 accent-[#15803d]"
                />
                Correcte
              </label>
              <Button
                variant="ghost"
                size="sm"
                disabled={choices.length <= 2}
                onClick={() => onChange({ ...q, choices: choices.filter((_, k) => k !== i) })}
                aria-label={`Supprimer le choix ${String.fromCharCode(65 + i)}`}
              >
                ✕
              </Button>
            </div>
          ))}
          <IssueText text={err("choices") ?? err("correct")} />
          {choices.length < 6 && (
            <Button variant="secondary" size="sm" onClick={() => onChange({ ...q, choices: [...choices, { id: newId("c"), text: "", correct: false }] })}>
              + Ajouter un choix
            </Button>
          )}
        </fieldset>
      );
    }
    case "truefalse":
      return (
        <fieldset>
          <legend className="mb-2 text-sm font-semibold">Bonne réponse</legend>
          <div className="flex gap-3">
            {[true, false].map((v) => (
              <label key={String(v)} className={cx("flex h-12 flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl border-2 font-bold", q.answer === v ? "border-ok bg-ok-soft text-ok" : "border-line bg-white")}>
                <input type="radio" name={`${idPrefix}-tf`} checked={q.answer === v} onChange={() => onChange({ ...q, answer: v })} className="h-4 w-4 accent-[#15803d]" />
                {v ? "Vrai" : "Faux"}
              </label>
            ))}
          </div>
        </fieldset>
      );
    case "shorttext":
      return (
        <fieldset className="space-y-3">
          <legend className="mb-2 text-sm font-semibold">Réponses acceptées</legend>
          <p className="text-xs text-muted">La casse et les espaces superflus sont ignorés. Ajoutez les variantes d&apos;orthographe acceptables.</p>
          {q.acceptedAnswers.map((a, i) => (
            <div key={i} className="flex gap-2">
              <label className="sr-only" htmlFor={`${idPrefix}-acc-${i}`}>
                Réponse acceptée {i + 1}
              </label>
              <Input
                id={`${idPrefix}-acc-${i}`}
                value={a}
                maxLength={LIMITS.acceptedAnswer}
                onChange={(e) => onChange({ ...q, acceptedAnswers: q.acceptedAnswers.map((x, k) => (k === i ? e.target.value : x)) })}
                placeholder="Ex. Paris"
              />
              <Button variant="ghost" size="sm" disabled={q.acceptedAnswers.length <= 1} onClick={() => onChange({ ...q, acceptedAnswers: q.acceptedAnswers.filter((_, k) => k !== i) })} aria-label={`Supprimer la réponse ${i + 1}`}>
                ✕
              </Button>
            </div>
          ))}
          <IssueText text={err("acceptedAnswers")} />
          {q.acceptedAnswers.length < 20 && (
            <Button variant="secondary" size="sm" onClick={() => onChange({ ...q, acceptedAnswers: [...q.acceptedAnswers, ""] })}>
              + Ajouter une variante
            </Button>
          )}
          <Toggle checked={q.accentSensitive} onChange={(v) => onChange({ ...q, accentSensitive: v })} label="Les accents comptent" description="Désactivé : « eleve » est accepté pour « élève »." />
        </fieldset>
      );
    case "poll":
      return (
        <fieldset className="space-y-3">
          <legend className="mb-2 text-sm font-semibold">Options du sondage</legend>
          {q.choices.map((c, i) => (
            <div key={c.id} className="flex items-center gap-2">
              <MarkerBadge index={i} size="sm" />
              <label className="sr-only" htmlFor={`${idPrefix}-p-${c.id}`}>
                Option {String.fromCharCode(65 + i)}
              </label>
              <Input
                id={`${idPrefix}-p-${c.id}`}
                value={c.text}
                maxLength={LIMITS.choice}
                onChange={(e) => onChange({ ...q, choices: q.choices.map((x, k) => (k === i ? { ...x, text: e.target.value } : x)) })}
                placeholder={`Option ${String.fromCharCode(65 + i)}`}
              />
              <Button variant="ghost" size="sm" disabled={q.choices.length <= 2} onClick={() => onChange({ ...q, choices: q.choices.filter((_, k) => k !== i) })} aria-label={`Supprimer l'option ${String.fromCharCode(65 + i)}`}>
                ✕
              </Button>
            </div>
          ))}
          <IssueText text={err("choices")} />
          {q.choices.length < 8 && (
            <Button variant="secondary" size="sm" onClick={() => onChange({ ...q, choices: [...q.choices, { id: newId("c"), text: "" }] })}>
              + Ajouter une option
            </Button>
          )}
          <Toggle checked={q.allowMultiple} onChange={(v) => onChange({ ...q, allowMultiple: v })} label="Plusieurs choix possibles" />
        </fieldset>
      );
    case "scale":
      return (
        <fieldset className="grid gap-4 sm:grid-cols-2">
          <legend className="mb-2 text-sm font-semibold">Échelle</legend>
          <Field label="Valeur minimale" id={`${idPrefix}-min`}>
            {(p) => (
              <Select {...p} value={q.min} onChange={(e) => onChange({ ...q, min: Number(e.target.value) })}>
                {[0, 1].map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="Valeur maximale" id={`${idPrefix}-max`} error={err("scale")}>
            {(p) => (
              <Select {...p} value={q.max} onChange={(e) => onChange({ ...q, max: Number(e.target.value) })}>
                {[3, 4, 5, 6, 7, 10].map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="Libellé du minimum" id={`${idPrefix}-minl`}>
            {(p) => <Input {...p} value={q.minLabel} maxLength={LIMITS.scaleLabel} onChange={(e) => onChange({ ...q, minLabel: e.target.value })} />}
          </Field>
          <Field label="Libellé du maximum" id={`${idPrefix}-maxl`}>
            {(p) => <Input {...p} value={q.maxLabel} maxLength={LIMITS.scaleLabel} onChange={(e) => onChange({ ...q, maxLabel: e.target.value })} />}
          </Field>
        </fieldset>
      );
    case "wordcloud":
      return (
        <Field label="Contributions par participant" id={`${idPrefix}-wc`} hint="Les contributions passent par votre file de modération avant d'apparaître sur la projection.">
          {(p) => (
            <Select {...p} value={q.maxEntries} onChange={(e) => onChange({ ...q, maxEntries: Number(e.target.value) })}>
              {[1, 2, 3].map((v) => (
                <option key={v} value={v}>
                  {v} mot{v > 1 ? "s" : ""}
                </option>
              ))}
            </Select>
          )}
        </Field>
      );
    case "open":
      return <p className="rounded-xl bg-lagoon-soft p-3 text-sm text-lagoon-dark">Réponse libre ({LIMITS.openAnswer} caractères max). Vous choisissez en direct les réponses affichées sur la projection.</p>;
    case "ordering": {
      const move = (i: number, d: -1 | 1) => {
        const j = i + d;
        if (j < 0 || j >= q.items.length) return;
        const items = q.items.slice();
        [items[i], items[j]] = [items[j]!, items[i]!];
        onChange({ ...q, items });
      };
      return (
        <fieldset className="space-y-3">
          <legend className="mb-2 text-sm font-semibold">Éléments, dans l&apos;ordre correct</legend>
          <p className="text-xs text-muted">Les participants les recevront mélangés.</p>
          {q.items.map((it, i) => (
            <div key={it.id} className="flex items-center gap-2">
              <span className="tabular grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-ink font-black text-white">{i + 1}</span>
              <label className="sr-only" htmlFor={`${idPrefix}-o-${it.id}`}>
                Élément {i + 1}
              </label>
              <Input id={`${idPrefix}-o-${it.id}`} value={it.text} maxLength={LIMITS.choice} onChange={(e) => onChange({ ...q, items: q.items.map((x, k) => (k === i ? { ...x, text: e.target.value } : x)) })} />
              <Button variant="ghost" size="sm" disabled={i === 0} onClick={() => move(i, -1)} aria-label={`Monter l'élément ${i + 1}`}>
                ↑
              </Button>
              <Button variant="ghost" size="sm" disabled={i === q.items.length - 1} onClick={() => move(i, 1)} aria-label={`Descendre l'élément ${i + 1}`}>
                ↓
              </Button>
              <Button variant="ghost" size="sm" disabled={q.items.length <= 3} onClick={() => onChange({ ...q, items: q.items.filter((_, k) => k !== i) })} aria-label={`Supprimer l'élément ${i + 1}`}>
                ✕
              </Button>
            </div>
          ))}
          <IssueText text={err("items")} />
          {q.items.length < 6 && (
            <Button variant="secondary" size="sm" onClick={() => onChange({ ...q, items: [...q.items, { id: newId("i"), text: "" }] })}>
              + Ajouter un élément
            </Button>
          )}
        </fieldset>
      );
    }
  }
}

function IssueText({ text }: { text?: string }) {
  if (!text) return null;
  return <p className="text-sm font-medium text-danger">{text}</p>;
}
