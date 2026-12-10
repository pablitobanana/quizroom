"use client";

import { useState } from "react";
import type { PublicQuestion } from "@/lib/session/views";
import type { AnswerValue } from "@/lib/session/answers";
import { LIMITS } from "@/lib/quiz/schema";
import { Button, cx, Input, Textarea } from "@/components/ui";
import { marker, Shape } from "./parts";

/**
 * Saisie de réponse sur téléphone, pour tous les types de questions.
 * Utilisé en direct et dans l'aperçu participant de l'éditeur.
 */
export function AnswerPad({ q, disabled, busy, onSubmit }: { q: PublicQuestion; disabled?: boolean; busy?: boolean; onSubmit: (v: AnswerValue) => void }) {
  const [selected, setSelected] = useState<string[]>([]);
  const [text, setText] = useState("");
  const [words, setWords] = useState<string[]>(() => Array.from({ length: q.maxEntries }, () => ""));
  const [scale, setScale] = useState<number | null>(null);
  const [order, setOrder] = useState<string[]>(() => q.choices.map((c) => c.id));
  const off = disabled || busy;

  if (q.type === "single" || q.type === "truefalse" || (q.type === "poll" && !q.allowMultiple)) {
    return (
      <div className={cx("grid gap-3", q.choices.length > 2 || q.textHidden ? "grid-cols-2" : "grid-cols-1")} role="group" aria-label="Choix de réponse">
        {q.choices.map((c, i) => (
          <ChoiceButton key={c.id} index={i} text={c.text} hidden={q.textHidden} disabled={off} onClick={() => onSubmit(q.type === "poll" ? { choiceIds: [c.id] } : { choiceId: c.id })} />
        ))}
      </div>
    );
  }

  if (q.type === "multiple" || q.type === "poll") {
    const toggle = (id: string) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
    return (
      <div className="space-y-4">
        <p className="text-sm font-semibold text-muted">Plusieurs réponses possibles — sélectionnez puis validez.</p>
        <div className="grid grid-cols-2 gap-3" role="group" aria-label="Choix de réponse">
          {q.choices.map((c, i) => (
            <ChoiceButton key={c.id} index={i} text={c.text} hidden={q.textHidden} disabled={off} pressed={selected.includes(c.id)} onClick={() => toggle(c.id)} />
          ))}
        </div>
        <Button size="lg" className="w-full" disabled={off || selected.length === 0} busy={busy} onClick={() => onSubmit({ choiceIds: selected })}>
          Valider {selected.length > 0 && `(${selected.length})`}
        </Button>
      </div>
    );
  }

  if (q.type === "shorttext" || q.type === "open") {
    const max = q.type === "shorttext" ? LIMITS.acceptedAnswer : LIMITS.openAnswer;
    return (
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (text.trim()) onSubmit({ text });
        }}
      >
        <label htmlFor="pad-text" className="sr-only">
          Votre réponse
        </label>
        {q.type === "open" ? (
          <Textarea id="pad-text" value={text} maxLength={max} onChange={(e) => setText(e.target.value)} placeholder="Votre réponse…" disabled={off} className="text-lg" />
        ) : (
          <Input id="pad-text" value={text} maxLength={max} onChange={(e) => setText(e.target.value)} placeholder="Votre réponse…" disabled={off} autoComplete="off" className="h-14 text-lg" />
        )}
        <div className="flex items-center justify-between text-xs text-muted">
          <span>
            {text.length}/{max}
          </span>
        </div>
        <Button type="submit" size="lg" className="w-full" disabled={off || !text.trim()} busy={busy}>
          Envoyer
        </Button>
      </form>
    );
  }

  if (q.type === "wordcloud") {
    return (
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          const w = words.map((x) => x.trim()).filter(Boolean);
          if (w.length) onSubmit({ words: w });
        }}
      >
        {words.map((w, i) => (
          <div key={i}>
            <label htmlFor={`pad-word-${i}`} className="sr-only">
              Mot {i + 1}
            </label>
            <Input
              id={`pad-word-${i}`}
              value={w}
              maxLength={LIMITS.wordcloudEntry}
              disabled={off}
              autoComplete="off"
              placeholder={q.maxEntries > 1 ? `Mot ${i + 1}${i > 0 ? " (facultatif)" : ""}` : "Un mot ou une courte expression"}
              className="h-14 text-lg"
              onChange={(e) => setWords((ws) => ws.map((x, k) => (k === i ? e.target.value : x)))}
            />
          </div>
        ))}
        <Button type="submit" size="lg" className="w-full" disabled={off || !words.some((x) => x.trim())} busy={busy}>
          Envoyer
        </Button>
      </form>
    );
  }

  if (q.type === "scale" && q.scale) {
    const values = Array.from({ length: q.scale.max - q.scale.min + 1 }, (_, i) => q.scale!.min + i);
    return (
      <div className="space-y-4">
        <div role="radiogroup" aria-label="Valeur sur l'échelle" className="grid grid-cols-6 gap-2 sm:grid-cols-11">
          {values.map((v) => (
            <button
              key={v}
              type="button"
              role="radio"
              aria-checked={scale === v}
              disabled={off}
              onClick={() => setScale(v)}
              className={cx(
                "tabular h-14 rounded-xl border-2 text-xl font-black transition-colors",
                scale === v ? "border-lagoon bg-lagoon text-white" : "border-line bg-white hover:border-lagoon",
              )}
            >
              {v}
            </button>
          ))}
        </div>
        <div className="flex justify-between text-sm text-muted">
          <span>
            {q.scale.min} : {q.scale.minLabel}
          </span>
          <span>
            {q.scale.max} : {q.scale.maxLabel}
          </span>
        </div>
        <Button size="lg" className="w-full" disabled={off || scale === null} busy={busy} onClick={() => scale !== null && onSubmit({ value: scale })}>
          Valider
        </Button>
      </div>
    );
  }

  if (q.type === "ordering") {
    const byId = new Map(q.choices.map((c) => [c.id, c]));
    const move = (i: number, d: -1 | 1) =>
      setOrder((o) => {
        const j = i + d;
        if (j < 0 || j >= o.length) return o;
        const n = o.slice();
        [n[i], n[j]] = [n[j]!, n[i]!];
        return n;
      });
    return (
      <div className="space-y-4">
        <p className="text-sm font-semibold text-muted">Utilisez les flèches pour placer les éléments dans le bon ordre (1 = premier).</p>
        <ol className="space-y-2" aria-label="Ordre proposé">
          {order.map((id, i) => (
            <li key={id} className="flex items-center gap-2 rounded-xl border border-line bg-white p-2">
              <span className="tabular grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-ink text-white font-black">{i + 1}</span>
              <span className="min-w-0 flex-1 font-semibold">{byId.get(id)?.text}</span>
              <button type="button" className="h-11 w-11 rounded-lg border border-line text-lg disabled:opacity-30" disabled={off || i === 0} onClick={() => move(i, -1)} aria-label={`Monter « ${byId.get(id)?.text} »`}>
                ↑
              </button>
              <button
                type="button"
                className="h-11 w-11 rounded-lg border border-line text-lg disabled:opacity-30"
                disabled={off || i === order.length - 1}
                onClick={() => move(i, 1)}
                aria-label={`Descendre « ${byId.get(id)?.text} »`}
              >
                ↓
              </button>
            </li>
          ))}
        </ol>
        <Button size="lg" className="w-full" disabled={off} busy={busy} onClick={() => onSubmit({ order })}>
          Valider cet ordre
        </Button>
      </div>
    );
  }
  return null;
}

function ChoiceButton({ index, text, hidden, disabled, pressed, onClick }: { index: number; text: string; hidden: boolean; disabled?: boolean; pressed?: boolean; onClick: () => void }) {
  const m = marker(index);
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={pressed}
      aria-label={hidden ? `Réponse ${m.letter} (${m.name})` : `${m.letter} : ${text}`}
      className={cx(
        "relative flex min-h-24 items-center gap-3 overflow-hidden rounded-2xl p-4 text-left text-lg font-bold text-white shadow-md transition-transform active:scale-[0.97] disabled:opacity-60",
        m.bg,
        pressed && "ring-4 ring-amber-400 ring-offset-2",
        hidden && "min-h-32 justify-center",
      )}
    >
      <Shape shape={m.shape} className="absolute -right-3 -bottom-3 h-20 w-20 opacity-15" />
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white/20 font-black">{m.letter}</span>
      {!hidden && <span className="relative leading-snug">{text}</span>}
      {pressed && (
        <span aria-hidden className="absolute right-3 top-3 grid h-7 w-7 place-items-center rounded-full bg-white text-sm text-ink">
          ✓
        </span>
      )}
    </button>
  );
}

export function QuestionTypeHint({ q }: { q: PublicQuestion }) {
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-muted">
      <span>
        Question {q.index + 1}/{q.total}
      </span>
      {q.scored ? <span>· {q.points === 2 ? "Points doublés" : "Avec points"}</span> : <span>· Sans points</span>}
      {q.textHidden && <span>· Lisez la question à l&apos;écran</span>}
    </div>
  );
}
