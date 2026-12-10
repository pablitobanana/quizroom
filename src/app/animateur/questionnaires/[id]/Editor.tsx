"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { cloneQuestion, createQuestion, lintQuiz, LIMITS, QUESTION_TYPE_LABELS, QUESTION_TYPES, isScoredType, type Issue, type Question, type QuizContent } from "@/lib/quiz/schema";
import { EXAMPLE_QUIZ, exportQuiz, parseImport } from "@/lib/quiz/io";
import { publicQuestion } from "@/lib/session/views";
import { QuestionForm } from "@/components/editor/QuestionForm";
import { AnswerPad, QuestionTypeHint } from "@/components/live/AnswerPad";
import { api, Badge, Button, ButtonLink, Card, ConfirmDialog, cx, Dialog, EmptyState, Input, Textarea } from "@/components/ui";
import { useToast } from "@/components/toast";

type SaveState = "saved" | "dirty" | "saving" | "error" | "conflict";

function download(name: string, data: unknown) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function Editor({ quizId, initial, initialRevision, archived }: { quizId: string; initial: QuizContent; initialRevision: number; archived: boolean }) {
  const toast = useToast();
  const [content, setContent] = useState<QuizContent>(initial);
  const [selected, setSelected] = useState(0);
  const [save, setSave] = useState<SaveState>("saved");
  const [saveError, setSaveError] = useState<string | null>(null);
  const [lastSaved, setLastSaved] = useState<Date | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<number | null>(null);
  const [showIssues, setShowIssues] = useState(false);
  const revision = useRef(initialRevision);
  const pending = useRef<QuizContent | null>(null);
  const saving = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const conflict = useRef(false);

  const issues = useMemo(() => lintQuiz(content), [content]);
  const issuesFor = (i: number) => issues.filter((x) => x.questionIndex === i);

  const flush = useCallback(async () => {
    if (saving.current || !pending.current || conflict.current) return;
    const toSave = pending.current;
    pending.current = null;
    saving.current = true;
    setSave("saving");
    try {
      const r = await api<{ revision: number; updatedAt: string }>(`/api/quizzes/${quizId}`, { method: "PUT", json: { revision: revision.current, content: toSave } });
      revision.current = r.revision;
      setLastSaved(new Date(r.updatedAt));
      setSaveError(null);
      setSave(pending.current ? "dirty" : "saved");
    } catch (e) {
      const err = e as Error & { status?: number };
      pending.current = pending.current ?? toSave;
      if (err.status === 409) conflict.current = true;
      setSave(err.status === 409 ? "conflict" : "error");
      setSaveError(err.message);
    } finally {
      saving.current = false;
      if (pending.current && !conflict.current) {
        if (timer.current) clearTimeout(timer.current);
        // Nouvelle tentative automatique (plus espacée après une erreur)
        timer.current = setTimeout(() => void flushRef.current(), 3000);
      }
    }
  }, [quizId]);
  const flushRef = useRef(flush);
  useEffect(() => {
    flushRef.current = flush;
  }, [flush]);

  const update = useCallback(
    (next: QuizContent) => {
      setContent(next);
      pending.current = next;
      setSave("dirty");
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => void flush(), 700);
    },
    [flush],
  );

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (pending.current || saving.current) {
        e.preventDefault();
      }
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, []);

  const questions = content.questions;
  const current = questions[selected];
  const setQuestion = (i: number, q: Question) => update({ ...content, questions: questions.map((x, k) => (k === i ? q : x)) });
  const move = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= questions.length) return;
    update({ ...content, questions: arrayMove(questions, i, j) });
    setSelected(j);
  };
  const add = (t: (typeof QUESTION_TYPES)[number]) => {
    if (questions.length >= LIMITS.questions) return toast(`${LIMITS.questions} questions maximum.`, "error");
    const q = createQuestion(t);
    update({ ...content, questions: [...questions, q] });
    setSelected(questions.length);
    setAddOpen(false);
  };
  const duplicate = (i: number) => {
    const copy = cloneQuestion(questions[i]!);
    const next = questions.slice();
    next.splice(i + 1, 0, copy);
    update({ ...content, questions: next });
    setSelected(i + 1);
  };
  const remove = (i: number) => {
    update({ ...content, questions: questions.filter((_, k) => k !== i) });
    setSelected(Math.max(0, Math.min(i, questions.length - 2)));
  };

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  const onDragEnd = (e: DragEndEvent) => {
    if (!e.over || e.active.id === e.over.id) return;
    const from = questions.findIndex((q) => q.id === e.active.id);
    const to = questions.findIndex((q) => q.id === e.over!.id);
    update({ ...content, questions: arrayMove(questions, from, to) });
    setSelected(to);
  };

  const importInto = async (file: File) => {
    if (file.size > 512 * 1024) return toast("Fichier trop volumineux (512 Ko maximum).", "error");
    const r = parseImport(await file.text());
    if (!r.ok) {
      const detail = r.issues.slice(0, 3).map((i) => `${i.questionIndex !== null ? `Q${i.questionIndex + 1} ` : ""}${i.field} : ${i.message}`).join(" · ");
      return toast(`${r.error}${detail ? ` — ${detail}` : ""}`, "error");
    }
    const imported = r.content.questions.map(cloneQuestion);
    update({ ...content, questions: [...questions, ...imported].slice(0, LIMITS.questions) });
    setSelected(questions.length);
    toast(`${imported.length} question(s) ajoutée(s) à la fin.`, "ok");
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link href="/animateur" className="text-sm font-semibold text-muted hover:text-ink">
          ← Tableau de bord
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <SaveIndicator state={save} lastSaved={lastSaved} error={saveError} onRetry={() => void flush()} />
          <ButtonLink href={`/animateur/questionnaires/${quizId}/apercu`} variant="secondary" size="sm">
            Simulation animateur
          </ButtonLink>
          <Button variant="secondary" size="sm" onClick={() => fileRef.current?.click()}>
            Importer JSON
          </Button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            className="sr-only"
            aria-label="Fichier JSON à importer dans ce questionnaire"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) void importInto(f);
            }}
          />
          <Button variant="secondary" size="sm" onClick={() => download(`${content.title || "questionnaire"}.quizroom.json`, exportQuiz(content))}>
            Exporter JSON
          </Button>
          <Button variant="ghost" size="sm" onClick={() => download("exemple.quizroom.json", exportQuiz(EXAMPLE_QUIZ))}>
            Exemple JSON
          </Button>
          {issues.length ? (
            <Button size="sm" variant="primary" onClick={() => setShowIssues(true)}>
              Lancer…
            </Button>
          ) : (
            <ButtonLink href={`/animateur/questionnaires/${quizId}/lancer`} size="sm" variant="primary">
              Lancer une session
            </ButtonLink>
          )}
        </div>
      </div>

      {archived && <p className="rounded-xl bg-warn-soft px-4 py-2 text-sm font-semibold text-warn">Ce questionnaire est archivé. Désarchivez-le depuis le tableau de bord pour le lancer.</p>}

      <Card className="space-y-3 p-5">
        <label htmlFor="quiz-title" className="sr-only">
          Titre du questionnaire
        </label>
        <Input
          id="quiz-title"
          value={content.title}
          maxLength={LIMITS.title}
          onChange={(e) => update({ ...content, title: e.target.value })}
          placeholder="Titre du questionnaire"
          aria-invalid={issues.some((i) => i.field === "title") || undefined}
          className="h-14 border-transparent px-2 text-2xl font-black hover:border-line"
        />
        <label htmlFor="quiz-desc" className="sr-only">
          Description (facultative)
        </label>
        <Textarea
          id="quiz-desc"
          value={content.description}
          maxLength={LIMITS.description}
          onChange={(e) => update({ ...content, description: e.target.value })}
          placeholder="Description (facultative)"
          className="min-h-12 border-transparent px-2 hover:border-line"
        />
        <div className="flex flex-wrap items-center gap-3 px-2 text-sm text-muted">
          <span>
            {questions.length} question{questions.length > 1 ? "s" : ""}
          </span>
          {issues.length ? (
            <button type="button" onClick={() => setShowIssues(true)} className="font-semibold text-warn underline">
              {issues.length} point{issues.length > 1 ? "s" : ""} à corriger avant le lancement
            </button>
          ) : (
            questions.length > 0 && <span className="font-semibold text-ok">✓ Prêt à être lancé</span>
          )}
        </div>
      </Card>

      {questions.length === 0 ? (
        <EmptyState title="Ajoutez votre première question" action={<Button onClick={() => setAddOpen(true)}>+ Ajouter une question</Button>}>
          Quiz, sondage, nuage de mots… ou importez un fichier JSON.
        </EmptyState>
      ) : (
        <div className="grid gap-5 lg:grid-cols-[280px_minmax(0,1fr)] xl:grid-cols-[280px_minmax(0,1fr)_340px]">
          <nav aria-label="Liste des questions" className="space-y-3">
            <p id="dnd-help" className="sr-only">
              Pour réordonner au clavier : placez le focus sur la poignée, appuyez sur Espace, déplacez avec les flèches puis Espace pour déposer. Ou utilisez les boutons Monter et Descendre.
            </p>
            <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
              <SortableContext items={questions.map((q) => q.id)} strategy={verticalListSortingStrategy}>
                <ol className="space-y-2">
                  {questions.map((q, i) => (
                    <SortableItem key={q.id} q={q} index={i} active={i === selected} issues={issuesFor(i).length} onSelect={() => setSelected(i)} />
                  ))}
                </ol>
              </SortableContext>
            </DndContext>
            <Button variant="secondary" className="w-full" onClick={() => setAddOpen(true)}>
              + Ajouter une question
            </Button>
          </nav>

          {current && (
            <section aria-label={`Question ${selected + 1}`} className="min-w-0">
              <Card className="space-y-5 p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-lg font-bold">Question {selected + 1}</h2>
                  <div className="flex flex-wrap gap-1">
                    <Button variant="ghost" size="sm" disabled={selected === 0} onClick={() => move(selected, -1)}>
                      ↑ Monter
                    </Button>
                    <Button variant="ghost" size="sm" disabled={selected === questions.length - 1} onClick={() => move(selected, 1)}>
                      ↓ Descendre
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => duplicate(selected)}>
                      Dupliquer
                    </Button>
                    <Button variant="ghost" size="sm" className="text-danger" onClick={() => setConfirmDelete(selected)}>
                      Supprimer
                    </Button>
                  </div>
                </div>
                <QuestionForm key={current.id} q={current} onChange={(q) => setQuestion(selected, q)} issues={issuesFor(selected)} />
              </Card>
            </section>
          )}

          {current && (
            <aside aria-label="Aperçu participant" className="hidden xl:block">
              <div className="sticky top-4">
                <p className="mb-2 text-sm font-semibold text-muted">Aperçu sur téléphone</p>
                <PhonePreview q={current} index={selected} total={questions.length} />
              </div>
            </aside>
          )}
        </div>
      )}

      <Dialog open={addOpen} onClose={() => setAddOpen(false)} title="Ajouter une question" wide>
        <ul className="grid gap-2 sm:grid-cols-3">
          {QUESTION_TYPES.map((t) => (
            <li key={t}>
              <button type="button" onClick={() => add(t)} className="flex h-full w-full flex-col items-start gap-1 rounded-xl border border-line p-3 text-left hover:border-ember hover:bg-ember-soft/40">
                <span className="font-bold">{QUESTION_TYPE_LABELS[t]}</span>
                <span className="text-xs text-muted">{isScoredType(t) ? "Corrigée, avec points" : "Interaction, sans points"}</span>
              </button>
            </li>
          ))}
        </ul>
      </Dialog>

      <Dialog open={showIssues} onClose={() => setShowIssues(false)} title="À corriger avant le lancement">
        <IssueList
          issues={issues}
          onGo={(i) => {
            if (i !== null) setSelected(i);
            setShowIssues(false);
          }}
        />
      </Dialog>

      <ConfirmDialog
        open={confirmDelete !== null}
        title="Supprimer cette question ?"
        confirmLabel="Supprimer"
        danger
        onCancel={() => setConfirmDelete(null)}
        onConfirm={() => {
          if (confirmDelete !== null) remove(confirmDelete);
          setConfirmDelete(null);
        }}
      >
        « {confirmDelete !== null ? questions[confirmDelete]?.prompt || `Question ${confirmDelete + 1}` : ""} » sera retirée du questionnaire. Les sessions déjà jouées ne sont pas affectées.
      </ConfirmDialog>
    </div>
  );
}

function SortableItem({ q, index, active, issues, onSelect }: { q: Question; index: number; active: boolean; issues: number; onSelect: () => void }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: q.id });
  return (
    <li ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }} className={cx("flex items-stretch rounded-xl border bg-white", active ? "border-ember ring-2 ring-ember/30" : "border-line", isDragging && "z-10 shadow-lg")}>
      <button type="button" {...attributes} {...listeners} aria-describedby="dnd-help" aria-label={`Déplacer la question ${index + 1}`} className="cursor-grab px-2 text-muted hover:text-ink">
        ⠿
      </button>
      <button type="button" onClick={onSelect} aria-current={active || undefined} className="min-w-0 flex-1 px-2 py-2 text-left">
        <span className="flex items-center gap-2 text-xs text-muted">
          <span className="tabular font-bold text-ink">{index + 1}</span>
          {QUESTION_TYPE_LABELS[q.type]}
          {issues > 0 && (
            <Badge tone="warn" className="ml-auto">
              {issues} à corriger
            </Badge>
          )}
        </span>
        <span className={cx("mt-0.5 line-clamp-2 text-sm font-semibold", !q.prompt && "italic text-muted")}>{q.prompt || "Sans énoncé"}</span>
      </button>
    </li>
  );
}

function PhonePreview({ q, index, total }: { q: Question; index: number; total: number }) {
  const pq = publicQuestion(q, index, total, []);
  const [answer, setAnswer] = useState<string | null>(null);
  const [shownId, setShownId] = useState(q.id);
  if (shownId !== q.id) {
    setShownId(q.id);
    setAnswer(null);
  }
  return (
    <div className="mx-auto w-[300px] rounded-[2.5rem] border-[10px] border-ink bg-paper p-4 shadow-xl">
      <div className="space-y-3">
        <QuestionTypeHint q={pq} />
        <p className="font-black leading-snug">{q.prompt || "Énoncé de la question"}</p>
        {answer ? (
          <div className="space-y-2 py-6 text-center">
            <p className="text-3xl text-ok">✓</p>
            <p className="text-sm font-semibold">Réponse enregistrée</p>
            <button type="button" onClick={() => setAnswer(null)} className="text-xs underline">
              Réessayer l&apos;aperçu
            </button>
          </div>
        ) : (
          <div className="origin-top scale-[0.85]">
            <AnswerPad key={JSON.stringify(pq.choices) + pq.type} q={pq} onSubmit={(v) => setAnswer(JSON.stringify(v))} />
          </div>
        )}
      </div>
    </div>
  );
}

function IssueList({ issues, onGo }: { issues: Issue[]; onGo: (i: number | null) => void }) {
  if (!issues.length) return <p className="text-ok">Tout est prêt.</p>;
  return (
    <ul className="space-y-2">
      {issues.map((i, k) => (
        <li key={k}>
          <button type="button" onClick={() => onGo(i.questionIndex)} className="w-full rounded-xl border border-line px-3 py-2 text-left text-sm hover:border-ink-soft">
            <span className="font-bold">{i.questionIndex !== null ? `Question ${i.questionIndex + 1}` : "Questionnaire"}</span> — {i.message}
          </button>
        </li>
      ))}
    </ul>
  );
}

function SaveIndicator({ state, lastSaved, error, onRetry }: { state: SaveState; lastSaved: Date | null; error: string | null; onRetry: () => void }) {
  const text = {
    saved: lastSaved ? `Enregistré à ${lastSaved.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}` : "Enregistré",
    dirty: "Modifications non enregistrées…",
    saving: "Enregistrement…",
    error: "Échec de l'enregistrement",
    conflict: "Conflit de version",
  }[state];
  return (
    <span role="status" aria-live="polite" className={cx("inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-semibold", state === "error" || state === "conflict" ? "bg-danger-soft text-danger" : state === "saved" ? "bg-ok-soft text-ok" : "bg-ink/5 text-ink-soft")}>
      <span aria-hidden className={cx("h-2 w-2 rounded-full", state === "saved" ? "bg-ok" : state === "error" || state === "conflict" ? "bg-danger" : "animate-pulse bg-ink-soft")} />
      {text}
      {state === "error" && (
        <button type="button" className="underline" onClick={onRetry} title={error ?? undefined}>
          Réessayer
        </button>
      )}
      {state === "conflict" && (
        <button type="button" className="underline" onClick={() => location.reload()} title={error ?? undefined}>
          Recharger
        </button>
      )}
    </span>
  );
}
