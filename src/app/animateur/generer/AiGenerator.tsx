"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { AiRequestSchema, buildCopyPrompt, type AiRequest } from "@/lib/ai/format";
import { lintQuestion, QUESTION_TYPE_LABELS, QUESTION_TYPES, type Question, type QuestionType } from "@/lib/quiz/schema";
import { api, Badge, Button, Card, cx, ErrorBox, Field, Input, Select, Spinner, Textarea } from "@/components/ui";
import { QuestionForm } from "@/components/editor/QuestionForm";
import { useToast } from "@/components/toast";

type Draft = { title: string; description: string; questions: Question[]; rejected: { index: number; prompt: string; issues: string[] }[] };

const DEFAULT_TYPES: QuestionType[] = ["single", "multiple", "truefalse"];

export function AiGenerator({ configured }: { configured: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const [form, setForm] = useState({
    topic: "",
    instructions: "",
    audience: "",
    difficulty: "moyen" as AiRequest["difficulty"],
    language: "français",
    count: 8,
    types: DEFAULT_TYPES,
    sourceText: "",
  });
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [regen, setRegen] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [importText, setImportText] = useState("");
  const [importError, setImportError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const lastReq = useRef<AiRequest | null>(null);

  const set = <K extends keyof typeof form>(k: K, v: (typeof form)[K]) => setForm((f) => ({ ...f, [k]: v }));

  function validRequest(): AiRequest | null {
    const r = AiRequestSchema.safeParse(form);
    if (!r.success) {
      setFormError(r.error.issues[0]?.message ?? "Formulaire incomplet.");
      return null;
    }
    setFormError(null);
    return r.data;
  }

  async function generate() {
    const req = validRequest();
    if (!req) return;
    setBusy(true);
    setError(null);
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    try {
      const res = await api<Draft>("/api/ai/generate", { method: "POST", json: req, signal: ctrl.signal });
      lastReq.current = req;
      setDraft(res);
      toast(`${res.questions.length} question(s) proposée(s) — relisez-les avant d'enregistrer.`, "ok");
    } catch (e) {
      if ((e as Error).name === "AbortError") setError("Génération annulée.");
      else setError((e as Error).message);
    } finally {
      setBusy(false);
      abortRef.current = null;
    }
  }

  async function regenerate(i: number) {
    if (!draft || !lastReq.current) return;
    const q = draft.questions[i]!;
    setRegen(q.id);
    try {
      const res = await api<{ question: Question }>("/api/ai/regenerate", {
        method: "POST",
        json: { request: lastReq.current, question: q, others: draft.questions.filter((_, j) => j !== i).map((x) => x.prompt) },
      });
      setDraft((d) => (d ? { ...d, questions: d.questions.map((x, j) => (j === i ? res.question : x)) } : d));
      toast("Question régénérée.", "ok");
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setRegen(null);
    }
  }

  async function save(launch: boolean) {
    if (!draft) return;
    setSaving(true);
    try {
      const { id } = await api<{ id: string }>("/api/quizzes", {
        method: "POST",
        json: { content: { title: draft.title || form.topic, description: draft.description, questions: draft.questions } },
      });
      router.push(launch ? `/animateur/questionnaires/${id}/lancer` : `/animateur/questionnaires/${id}`);
    } catch (e) {
      toast((e as Error).message, "error");
      setSaving(false);
    }
  }

  async function copyPrompt() {
    const req = validRequest();
    if (!req) return;
    const text = buildCopyPrompt(req);
    try {
      await navigator.clipboard.writeText(text);
      toast("Prompt copié. Collez-le dans votre assistant IA puis importez le JSON obtenu ci-dessous.", "ok");
    } catch {
      window.prompt("Copiez ce prompt :", text);
    }
  }

  async function importJson() {
    setImportError(null);
    try {
      const r = await api<{ id: string; warnings: unknown[] }>("/api/quizzes/import", {
        method: "POST",
        body: importText.trim(),
        headers: { "Content-Type": "application/json" },
      });
      toast(r.warnings.length ? `Importé en brouillon : ${r.warnings.length} point(s) à corriger.` : "Questionnaire importé.", r.warnings.length ? "info" : "ok");
      router.push(`/animateur/questionnaires/${r.id}`);
    } catch (e) {
      const data = (e as Error & { data?: { issues?: { questionIndex: number | null; field: string; message: string }[] } }).data;
      const detail = data?.issues
        ?.slice(0, 4)
        .map((i) => `${i.questionIndex !== null ? `Q${i.questionIndex + 1} ` : ""}${i.field} : ${i.message}`)
        .join(" · ");
      setImportError(`${(e as Error).message}${detail ? ` — ${detail}` : ""}`);
    }
  }

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-3xl font-black">Générer avec l&apos;IA</h1>
        <p className="max-w-2xl text-muted">
          Décrivez votre sujet : un brouillon de questions est proposé, que vous relisez et corrigez avant de l&apos;enregistrer. Rien n&apos;est enregistré sans votre validation.
        </p>
      </div>

      {!configured && (
        <div role="status" className="rounded-2xl border border-warn/40 bg-warn/10 p-4 text-sm">
          <p className="font-bold">Aucun fournisseur IA n&apos;est configuré sur ce serveur.</p>
          <p>
            La génération directe est indisponible (variable <code>ANTHROPIC_API_KEY</code> absente). Vous pouvez quand même remplir le formulaire, <strong>copier le prompt</strong> dans
            l&apos;assistant de votre choix (Claude, ChatGPT…) puis <strong>importer le JSON</strong> qu&apos;il renvoie.
          </p>
        </div>
      )}

      <Card className="space-y-5 p-6">
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Thème" error={formError?.includes("thème") ? formError : undefined}>
            {(p) => <Input {...p} value={form.topic} maxLength={200} onChange={(e) => set("topic", e.target.value)} placeholder="Ex. : le système solaire" />}
          </Field>
          <Field label="Public" hint="Facultatif">
            {(p) => <Input {...p} value={form.audience} maxLength={120} onChange={(e) => set("audience", e.target.value)} placeholder="Ex. : élèves de 4e, nouveaux arrivants…" />}
          </Field>
          <Field label="Difficulté">
            {(p) => (
              <Select {...p} value={form.difficulty} onChange={(e) => set("difficulty", e.target.value as AiRequest["difficulty"])}>
                <option value="facile">Facile</option>
                <option value="moyen">Moyen</option>
                <option value="difficile">Difficile</option>
              </Select>
            )}
          </Field>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Langue">
              {(p) => <Input {...p} value={form.language} maxLength={40} onChange={(e) => set("language", e.target.value)} />}
            </Field>
            <Field label="Nombre de questions" hint="1 à 30">
              {(p) => (
                <Input
                  {...p}
                  type="number"
                  min={1}
                  max={30}
                  value={form.count}
                  onChange={(e) => set("count", Math.max(1, Math.min(30, Number(e.target.value) || 1)))}
                />
              )}
            </Field>
          </div>
        </div>
        <fieldset>
          <legend className="mb-2 text-sm font-semibold">Types de questions</legend>
          <div className="flex flex-wrap gap-2">
            {QUESTION_TYPES.map((t) => {
              const on = form.types.includes(t);
              return (
                <label key={t} className={cx("flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border px-3 text-sm", on ? "border-ink bg-ink text-white" : "border-line bg-white")}>
                  <input
                    type="checkbox"
                    className="size-4"
                    checked={on}
                    onChange={() => set("types", on ? form.types.filter((x) => x !== t) : [...form.types, t])}
                  />
                  {QUESTION_TYPE_LABELS[t]}
                </label>
              );
            })}
          </div>
        </fieldset>
        <Field label="Consignes" hint="Facultatif — ton, notions à couvrir, à éviter…">
          {(p) => <Textarea {...p} rows={2} maxLength={1000} value={form.instructions} onChange={(e) => set("instructions", e.target.value)} />}
        </Field>
        <Field label="À partir de vos notes" hint="Facultatif — collez un texte de référence (20 000 caractères max.) : les questions s'appuieront uniquement dessus.">
          {(p) => <Textarea {...p} rows={4} maxLength={20000} value={form.sourceText} onChange={(e) => set("sourceText", e.target.value)} />}
        </Field>
        {formError && (
          <p role="alert" className="text-sm font-semibold text-danger">
            {formError}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="live" onClick={generate} busy={busy} disabled={!configured || busy}>
            {draft ? "Générer à nouveau" : "Générer le brouillon"}
          </Button>
          {busy && (
            <>
              <Spinner small label="Génération en cours (jusqu'à une minute et demie)…" />
              <Button variant="ghost" onClick={() => abortRef.current?.abort()}>
                Annuler
              </Button>
            </>
          )}
          <Button variant="secondary" onClick={copyPrompt}>
            Copier le prompt pour un autre assistant
          </Button>
        </div>
        {error && <ErrorBox onRetry={configured ? generate : undefined}>{error}</ErrorBox>}
      </Card>

      {draft && (
        <section aria-labelledby="draft-h" className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="min-w-0 flex-1">
              <h2 id="draft-h" className="text-xl font-bold">
                Brouillon proposé <Badge tone="ember">à relire</Badge>
              </h2>
              <Field label="Titre du questionnaire">
                {(p) => <Input {...p} value={draft.title} maxLength={150} onChange={(e) => setDraft({ ...draft, title: e.target.value })} />}
              </Field>
            </div>
            <div className="flex gap-2">
              <Button variant="secondary" onClick={() => save(false)} busy={saving} disabled={!draft.questions.length}>
                Enregistrer et ouvrir l&apos;éditeur
              </Button>
              <Button onClick={() => save(true)} disabled={saving || !draft.questions.length}>
                Enregistrer et lancer
              </Button>
            </div>
          </div>
          {draft.rejected.length > 0 && (
            <details className="rounded-xl border border-line bg-white p-3 text-sm">
              <summary className="cursor-pointer font-semibold">
                {draft.rejected.length} question(s) écartée(s) par les contrôles de cohérence
              </summary>
              <ul className="mt-2 list-disc pl-5 text-muted">
                {draft.rejected.map((r) => (
                  <li key={r.index}>
                    « {r.prompt} » — {r.issues.join(", ")}
                  </li>
                ))}
              </ul>
            </details>
          )}
          <ol className="space-y-4">
            {draft.questions.map((q, i) => (
              <li key={q.id}>
                <Card className="space-y-3 p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-bold">
                      Question {i + 1} · <span className="text-muted">{QUESTION_TYPE_LABELS[q.type]}</span>
                    </p>
                    <div className="flex gap-2">
                      <Button size="sm" variant="secondary" busy={regen === q.id} disabled={!!regen || !configured} onClick={() => regenerate(i)}>
                        Régénérer
                      </Button>
                      <Button size="sm" variant="ghost" className="text-danger" onClick={() => setDraft({ ...draft, questions: draft.questions.filter((_, j) => j !== i) })}>
                        Retirer
                      </Button>
                    </div>
                  </div>
                  <QuestionForm
                    q={q}
                    idPrefix={`ai-${i}`}
                    issues={lintQuestion(q, i)}
                    onChange={(nq) => setDraft({ ...draft, questions: draft.questions.map((x, j) => (j === i ? nq : x)) })}
                  />
                </Card>
              </li>
            ))}
          </ol>
        </section>
      )}

      <Card as="section" className="space-y-3 p-6">
        <h2 className="text-lg font-bold">Importer la réponse d&apos;un autre assistant</h2>
        <p className="text-sm text-muted">
          Collez ici le JSON renvoyé après avoir utilisé « Copier le prompt ». Il est validé côté serveur ; les points à corriger sont signalés dans l&apos;éditeur.
        </p>
        <Field label="JSON du questionnaire" error={importError ?? undefined}>
          {(p) => <Textarea {...p} rows={6} className="font-mono text-xs" value={importText} onChange={(e) => setImportText(e.target.value)} placeholder='{"format": "quizroom.quiz", "version": 1, "quiz": { … }}' />}
        </Field>
        <Button variant="secondary" onClick={importJson} disabled={!importText.trim()}>
          Importer
        </Button>
      </Card>
    </div>
  );
}
