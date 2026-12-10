"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, Badge, Button, ButtonLink, Card, ConfirmDialog, cx, Dialog, EmptyState, ErrorBox, Field, formatDate, Input, Select, Spinner } from "@/components/ui";
import { useToast } from "@/components/toast";
import { PHASE_LABEL } from "@/components/live/parts";

type QuizRow = { id: string; title: string; description: string; status: "DRAFT" | "READY" | "ARCHIVED"; questionCount: number; updatedAt: string };
export type SessionRow = { id: string; title: string; code: string; phase: string; createdAt: string; endedAt: string | null; players: number; questionCount: number; currentIndex: number };

const STATUS = { DRAFT: { label: "Brouillon", tone: "warn" as const }, READY: { label: "Prêt", tone: "ok" as const }, ARCHIVED: { label: "Archivé", tone: "neutral" as const } };

export function Dashboard({ userName, sessions }: { userName: string; sessions: SessionRow[] }) {
  const router = useRouter();
  const toast = useToast();
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("ACTIVE");
  const [quizzes, setQuizzes] = useState<QuizRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [rename, setRename] = useState<QuizRow | null>(null);
  const [del, setDel] = useState<QuizRow | null>(null);
  const [delSession, setDelSession] = useState<SessionRow | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const r = await api<{ quizzes: QuizRow[] }>(`/api/quizzes?status=${status}&q=${encodeURIComponent(q)}`);
      setQuizzes(r.quizzes);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [q, status]);

  useEffect(() => {
    const t = setTimeout(load, 200);
    return () => clearTimeout(t);
  }, [load]);

  const run = async (key: string, fn: () => Promise<void>) => {
    setBusy(key);
    try {
      await fn();
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setBusy(null);
    }
  };

  const create = () =>
    run("create", async () => {
      const r = await api<{ id: string }>("/api/quizzes", { method: "POST", json: {} });
      router.push(`/animateur/questionnaires/${r.id}`);
    });

  const importFile = async (file: File) => {
    if (file.size > 512 * 1024) return toast("Fichier trop volumineux (512 Ko maximum).", "error");
    await run("import", async () => {
      const text = await file.text();
      try {
        const r = await api<{ id: string; warnings: unknown[] }>("/api/quizzes/import", { method: "POST", body: text, headers: { "Content-Type": "application/json" } });
        toast(r.warnings.length ? `Importé en brouillon : ${r.warnings.length} point(s) à corriger.` : "Questionnaire importé.", r.warnings.length ? "info" : "ok");
        router.push(`/animateur/questionnaires/${r.id}`);
      } catch (e) {
        const data = (e as Error & { data?: { issues?: { questionIndex: number | null; field: string; message: string }[] } }).data;
        const detail = data?.issues?.slice(0, 3).map((i) => `${i.questionIndex !== null ? `Q${i.questionIndex + 1} ` : ""}${i.field} : ${i.message}`).join(" · ");
        throw new Error(`${(e as Error).message}${detail ? ` — ${detail}` : ""}`);
      }
    });
  };

  const live = sessions.filter((s) => s.phase !== "ENDED");
  const history = sessions.filter((s) => s.phase === "ENDED");

  return (
    <div className="space-y-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm text-muted">Bonjour {userName}</p>
          <h1 className="text-3xl font-black">Tableau de bord</h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button onClick={create} busy={busy === "create"}>
            + Nouveau questionnaire
          </Button>
          <ButtonLink href="/animateur/generer" variant="live">
            ✦ Générer avec l&apos;IA
          </ButtonLink>
          <Button variant="secondary" onClick={() => fileRef.current?.click()} busy={busy === "import"}>
            Importer un JSON
          </Button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            className="sr-only"
            aria-label="Fichier JSON à importer"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) void importFile(f);
            }}
          />
        </div>
      </div>

      {live.length > 0 && (
        <section aria-labelledby="live-title" className="space-y-3">
          <h2 id="live-title" className="flex items-center gap-2 text-xl font-bold">
            <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-ember" aria-hidden /> Sessions en cours
          </h2>
          <ul className="grid gap-3 md:grid-cols-2">
            {live.map((s) => (
              <Card as="li" key={s.id} className="flex items-center justify-between gap-4 p-4">
                <div className="min-w-0">
                  <p className="truncate font-bold">{s.title}</p>
                  <p className="text-sm text-muted">
                    Code <strong className="tracking-widest text-ink">{s.code}</strong> · {PHASE_LABEL[s.phase]}
                    {s.currentIndex >= 0 && ` · Q${s.currentIndex + 1}/${s.questionCount}`} · {s.players} participant{s.players > 1 ? "s" : ""}
                  </p>
                </div>
                <ButtonLink href={`/animateur/sessions/${s.id}`} variant="dark" size="sm">
                  Piloter
                </ButtonLink>
              </Card>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="quiz-title" className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 id="quiz-title" className="text-xl font-bold">
            Mes questionnaires
          </h2>
          <div className="flex flex-wrap gap-2">
            <div className="w-64">
              <label htmlFor="search" className="sr-only">
                Rechercher par titre
              </label>
              <Input id="search" type="search" placeholder="Rechercher par titre…" value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
            <div>
              <label htmlFor="status" className="sr-only">
                Filtrer par statut
              </label>
              <Select id="status" value={status} onChange={(e) => setStatus(e.target.value)}>
                <option value="ACTIVE">Tous (hors archivés)</option>
                <option value="READY">Prêts</option>
                <option value="DRAFT">Brouillons</option>
                <option value="ARCHIVED">Archivés</option>
                <option value="ALL">Tous</option>
              </Select>
            </div>
          </div>
        </div>
        {error && <ErrorBox onRetry={load}>{error}</ErrorBox>}
        {!quizzes && !error && <Spinner label="Chargement…" />}
        {quizzes && quizzes.length === 0 && (
          <EmptyState
            title={q || status !== "ACTIVE" ? "Aucun questionnaire ne correspond" : "Aucun questionnaire pour l'instant"}
            action={
              !q && status === "ACTIVE" ? (
                <Button onClick={create} busy={busy === "create"}>
                  Créer mon premier questionnaire
                </Button>
              ) : undefined
            }
          >
            {q || status !== "ACTIVE" ? "Modifiez la recherche ou le filtre." : "Créez-en un à la main, importez un fichier JSON ou générez-le avec l'IA."}
          </EmptyState>
        )}
        {quizzes && quizzes.length > 0 && (
          <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {quizzes.map((quiz) => (
              <Card as="li" key={quiz.id} className="flex flex-col gap-3 p-4">
                <div className="flex items-start justify-between gap-2">
                  <Link href={`/animateur/questionnaires/${quiz.id}`} className="min-w-0 font-bold hover:underline">
                    <span className="line-clamp-2">{quiz.title}</span>
                  </Link>
                  <Badge tone={STATUS[quiz.status].tone}>{STATUS[quiz.status].label}</Badge>
                </div>
                {quiz.description && <p className="line-clamp-2 text-sm text-ink-soft">{quiz.description}</p>}
                <p className="text-xs text-muted">
                  {quiz.questionCount} question{quiz.questionCount > 1 ? "s" : ""} · modifié le {formatDate(quiz.updatedAt)}
                </p>
                <div className="mt-auto flex flex-wrap gap-1.5">
                  {quiz.status !== "ARCHIVED" && (
                    <ButtonLink href={`/animateur/questionnaires/${quiz.id}/lancer`} size="sm" variant={quiz.status === "READY" ? "primary" : "secondary"}>
                      Lancer
                    </ButtonLink>
                  )}
                  <ButtonLink href={`/animateur/questionnaires/${quiz.id}`} size="sm" variant="secondary">
                    Modifier
                  </ButtonLink>
                  <QuizMenu
                    quiz={quiz}
                    busy={busy}
                    onRename={() => setRename(quiz)}
                    onDuplicate={() =>
                      run(`dup-${quiz.id}`, async () => {
                        await api(`/api/quizzes/${quiz.id}/duplicate`, { method: "POST" });
                        toast("Questionnaire dupliqué", "ok");
                        await load();
                      })
                    }
                    onArchive={() =>
                      run(`arc-${quiz.id}`, async () => {
                        await api(`/api/quizzes/${quiz.id}`, { method: "PATCH", json: { archived: quiz.status !== "ARCHIVED" } });
                        toast(quiz.status === "ARCHIVED" ? "Questionnaire restauré" : "Questionnaire archivé", "ok");
                        await load();
                      })
                    }
                    onDelete={() => setDel(quiz)}
                  />
                </div>
              </Card>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="hist-title" className="space-y-3">
        <h2 id="hist-title" className="text-xl font-bold">
          Historique des sessions
        </h2>
        {history.length === 0 ? (
          <p className="text-sm text-muted">Les sessions terminées apparaîtront ici avec leurs résultats.</p>
        ) : (
          <Card className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-line text-xs uppercase tracking-wide text-muted">
                <tr>
                  <th className="px-4 py-3">Session</th>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Participants</th>
                  <th className="px-4 py-3">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {history.map((s) => (
                  <tr key={s.id} className="border-b border-line last:border-0">
                    <td className="px-4 py-3 font-semibold">
                      {s.title} <span className="font-normal text-muted">· {s.code}</span>
                    </td>
                    <td className="px-4 py-3 text-muted">{formatDate(s.endedAt ?? s.createdAt)}</td>
                    <td className="tabular px-4 py-3">{s.players}</td>
                    <td className="px-4 py-3">
                      <div className="flex justify-end gap-1.5">
                        <ButtonLink href={`/animateur/sessions/${s.id}/rapport`} size="sm" variant="secondary">
                          Résultats
                        </ButtonLink>
                        <a href={`/api/sessions/${s.id}/export`} className="inline-flex h-9 items-center rounded-xl px-3 text-sm font-semibold text-ink-soft hover:bg-ink/5">
                          CSV
                        </a>
                        <Button size="sm" variant="ghost" className="text-danger" onClick={() => setDelSession(s)} aria-label={`Supprimer la session ${s.title} du ${formatDate(s.createdAt)}`}>
                          Supprimer
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        )}
      </section>

      <RenameDialog
        quiz={rename}
        onClose={() => setRename(null)}
        onDone={async () => {
          setRename(null);
          toast("Questionnaire renommé", "ok");
          await load();
        }}
      />
      <ConfirmDialog
        open={!!del}
        title="Supprimer ce questionnaire ?"
        confirmLabel="Supprimer définitivement"
        danger
        busy={busy === "del"}
        onCancel={() => setDel(null)}
        onConfirm={() =>
          run("del", async () => {
            await api(`/api/quizzes/${del!.id}`, { method: "DELETE" });
            setDel(null);
            toast("Questionnaire supprimé", "ok");
            await load();
          })
        }
      >
        « {del?.title} » sera supprimé définitivement. Les sessions déjà jouées et leurs résultats sont conservés (elles gardent leur propre copie des questions).
      </ConfirmDialog>
      <ConfirmDialog
        open={!!delSession}
        title="Supprimer cette session et ses résultats ?"
        confirmLabel="Supprimer la session"
        danger
        busy={busy === "delsession"}
        onCancel={() => setDelSession(null)}
        onConfirm={() =>
          run("delsession", async () => {
            await api(`/api/sessions/${delSession!.id}`, { method: "DELETE" });
            setDelSession(null);
            toast("Session supprimée", "ok");
            router.refresh();
          })
        }
      >
        Les participants, les réponses et les statistiques de « {delSession?.title} » seront effacés définitivement. Pensez à exporter le CSV avant si besoin.
      </ConfirmDialog>
    </div>
  );
}

function QuizMenu({ quiz, busy, onRename, onDuplicate, onArchive, onDelete }: { quiz: QuizRow; busy: string | null; onRename: () => void; onDuplicate: () => void; onArchive: () => void; onDelete: () => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);
  const item = "block w-full px-4 py-2 text-left text-sm hover:bg-ink/5 focus:bg-ink/5";
  return (
    <div ref={ref} className="relative">
      <Button size="sm" variant="ghost" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)} busy={!!busy && busy.endsWith(quiz.id)}>
        Plus <span aria-hidden>▾</span>
        <span className="sr-only">d&apos;actions pour « {quiz.title} »</span>
      </Button>
      {open && (
        <div role="menu" className="absolute left-0 z-20 mt-1 w-52 overflow-hidden rounded-xl border border-line bg-white py-1 shadow-lg">
          <Link role="menuitem" href={`/animateur/questionnaires/${quiz.id}/apercu`} className={item}>
            Prévisualiser
          </Link>
          <button role="menuitem" className={item} onClick={() => (setOpen(false), onRename())}>
            Renommer
          </button>
          <button role="menuitem" className={item} onClick={() => (setOpen(false), onDuplicate())}>
            Dupliquer
          </button>
          <a role="menuitem" className={item} href={`/api/quizzes/${quiz.id}/export`}>
            Exporter en JSON
          </a>
          <button role="menuitem" className={item} onClick={() => (setOpen(false), onArchive())}>
            {quiz.status === "ARCHIVED" ? "Désarchiver" : "Archiver"}
          </button>
          <button role="menuitem" className={cx(item, "text-danger")} onClick={() => (setOpen(false), onDelete())}>
            Supprimer…
          </button>
        </div>
      )}
    </div>
  );
}

function RenameDialog({ quiz, onClose, onDone }: { quiz: QuizRow | null; onClose: () => void; onDone: () => void }) {
  const [title, setTitle] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [prev, setPrev] = useState<QuizRow | null>(null);
  if (prev !== quiz) {
    setPrev(quiz);
    setTitle(quiz?.title ?? "");
    setError(null);
  }
  return (
    <Dialog open={!!quiz} onClose={onClose} title="Renommer le questionnaire">
      <form
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          try {
            await api(`/api/quizzes/${quiz!.id}`, { method: "PATCH", json: { title } });
            onDone();
          } catch (err) {
            setError((err as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <Field label="Titre" error={error}>
          {(p) => <Input {...p} value={title} maxLength={150} required autoFocus onChange={(e) => setTitle(e.target.value)} />}
        </Field>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Annuler
          </Button>
          <Button type="submit" busy={busy} disabled={!title.trim()}>
            Renommer
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
