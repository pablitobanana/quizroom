"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { DEFAULT_SETTINGS, type SessionSettings } from "@/lib/session/settings";
import type { Issue } from "@/lib/quiz/schema";
import { api, Button, ButtonLink, Card, cx, ErrorBox, Field, Select, Toggle } from "@/components/ui";

export function LaunchForm({ quiz, issues, hasScored, customTimes }: { quiz: { id: string; title: string; archived: boolean; count: number }; issues: Issue[]; hasScored: boolean; customTimes: number }) {
  const router = useRouter();
  const [s, setS] = useState<SessionSettings>({ ...DEFAULT_SETTINGS, mode: hasScored ? "quiz" : "interaction" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [serverIssues, setServerIssues] = useState<Issue[]>([]);
  const set = <K extends keyof SessionSettings>(k: K, v: SessionSettings[K]) => setS((x) => ({ ...x, [k]: v }));
  const allIssues = issues.length ? issues : serverIssues;

  const launch = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ id: string }>("/api/sessions", { method: "POST", json: { quizId: quiz.id, settings: s } });
      router.push(`/animateur/sessions/${r.id}`);
    } catch (e) {
      const data = (e as Error & { data?: { issues?: Issue[] } }).data;
      if (data?.issues) setServerIssues(data.issues);
      setError((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <Link href={`/animateur/questionnaires/${quiz.id}`} className="text-sm font-semibold text-muted hover:text-ink">
        ← Retour à l&apos;éditeur
      </Link>
      <div>
        <p className="text-sm text-muted">Nouvelle session · {quiz.count} question{quiz.count > 1 ? "s" : ""}</p>
        <h1 className="text-3xl font-black">{quiz.title}</h1>
        <p className="mt-1 text-sm text-ink-soft">La session garde une copie des questions et des réglages : vos modifications ultérieures du questionnaire ne l&apos;affecteront pas.</p>
      </div>

      {allIssues.length > 0 && (
        <Card className="space-y-3 border-warn/40 bg-warn-soft p-5">
          <h2 className="font-bold text-warn">Le questionnaire doit être corrigé avant le lancement</h2>
          <ul className="list-inside list-disc space-y-1 text-sm">
            {allIssues.slice(0, 12).map((i, k) => (
              <li key={k}>
                <strong>{i.questionIndex !== null ? `Question ${i.questionIndex + 1}` : "Questionnaire"}</strong> : {i.message}
              </li>
            ))}
          </ul>
          <ButtonLink href={`/animateur/questionnaires/${quiz.id}`} variant="secondary" size="sm">
            Corriger dans l&apos;éditeur
          </ButtonLink>
        </Card>
      )}

      <Card className="space-y-6 p-6">
        <fieldset>
          <legend className="mb-3 font-bold">Mode</legend>
          <div className="grid gap-3 sm:grid-cols-2">
            {(
              [
                ["quiz", "Quiz compétitif", "Points, bonus de rapidité, classement et podium."],
                ["interaction", "Interaction", "Sondages et questions sans points ni classement."],
              ] as const
            ).map(([v, title, desc]) => (
              <label key={v} className={cx("flex cursor-pointer gap-3 rounded-xl border-2 p-4", s.mode === v ? "border-ember bg-ember-soft/40" : "border-line")}>
                <input type="radio" name="mode" value={v} checked={s.mode === v} onChange={() => set("mode", v)} className="mt-1 h-4 w-4 accent-[#c2410c]" />
                <span>
                  <span className="block font-bold">{title}</span>
                  <span className="text-sm text-ink-soft">{desc}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Capacité" hint="Animateur et projection non comptés.">
            {(p) => (
              <Select {...p} value={s.capacity} onChange={(e) => set("capacity", Number(e.target.value))}>
                {Array.from({ length: 19 }, (_, i) => i + 2).map((n) => (
                  <option key={n} value={n}>
                    {n} participants
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="Durée par défaut d'une manche" hint={customTimes ? `${customTimes} question(s) ont leur propre durée.` : "Réglable aussi question par question dans l'éditeur."}>
            {(p) => (
              <Select {...p} value={s.defaultTimeLimit} onChange={(e) => set("defaultTimeLimit", Number(e.target.value))}>
                {[10, 15, 20, 30, 45, 60, 90, 120].map((n) => (
                  <option key={n} value={n}>
                    {n} secondes
                  </option>
                ))}
              </Select>
            )}
          </Field>
          {s.mode === "quiz" && (
            <Field label="Classement">
              {(p) => (
                <Select {...p} value={s.leaderboard} onChange={(e) => set("leaderboard", e.target.value as SessionSettings["leaderboard"])}>
                  <option value="each">Après chaque manche</option>
                  <option value="end">Uniquement à la fin</option>
                  <option value="never">Jamais</option>
                </Select>
              )}
            </Field>
          )}
        </div>

        <div className="space-y-4">
          <Toggle checked={s.showOnPhones} onChange={(v) => set("showOnPhones", v)} label="Afficher l'énoncé et les choix sur les téléphones" description="Désactivé : les téléphones n'affichent que les repères (A, B, ▲, ◆…), l'énoncé est sur la projection." />
          {s.mode === "quiz" && <Toggle checked={s.speedBonus} onChange={(v) => set("speedBonus", v)} label="Bonus de rapidité" description="Activé : 700 points + jusqu'à 300 points selon le temps restant. Désactivé : 1 000 points par bonne réponse." />}
          <Toggle checked={s.shuffleQuestions} onChange={(v) => set("shuffleQuestions", v)} label="Mélanger l'ordre des questions" />
          <Toggle checked={s.shuffleChoices} onChange={(v) => set("shuffleChoices", v)} label="Mélanger l'ordre des choix" description="Même ordre pour tous ; la correction n'est pas affectée." />
          <Toggle checked={s.lateJoin} onChange={(v) => set("lateJoin", v)} label="Autoriser les arrivées après le démarrage" description="Les retardataires participent à partir de la question suivante." />
        </div>

        {error && <ErrorBox>{error}</ErrorBox>}
        <div className="flex justify-end">
          <Button size="lg" onClick={launch} busy={busy} disabled={issues.length > 0 || quiz.archived}>
            Ouvrir la salle
          </Button>
        </div>
        {quiz.archived && <p className="text-right text-sm text-warn">Désarchivez ce questionnaire pour le lancer.</p>}
      </Card>
    </div>
  );
}
