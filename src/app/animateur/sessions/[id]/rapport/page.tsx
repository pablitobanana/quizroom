import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/server/session-user";
import { prisma } from "@/server/db";
import { loadContext } from "@/server/engine";
import { buildReport } from "@/lib/session/report";
import { describeAnswer } from "@/lib/session/answers";
import { Badge, ButtonLink, Card } from "@/components/ui";
import { formatDate } from "@/lib/format";
import { DeleteSessionButton } from "./DeleteSessionButton";

export const metadata: Metadata = { title: "Rapport de session" };

const pct = (v: number | null) => (v === null ? "—" : `${v.toLocaleString("fr-FR")} %`);
const secs = (ms: number | null) => (ms === null ? "—" : `${(ms / 1000).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} s`);

export default async function ReportPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser(`/animateur/sessions/${id}/rapport`);
  const owned = await prisma.liveSession.findFirst({ where: { id, hostId: user.id }, select: { id: true } });
  if (!owned) notFound();
  const ctx = (await loadContext(id))!;
  const report = buildReport(ctx);
  const s = ctx.session;
  const nick = new Map(ctx.players.map((p) => [p.id, p]));

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <Link href="/animateur" className="text-sm font-semibold text-muted hover:text-ink">
            ← Tableau de bord
          </Link>
          <h1 className="mt-2 text-3xl font-black">{s.title}</h1>
          <p className="text-sm text-muted">
            Code {s.code} · {formatDate(s.startedAt ?? s.createdAt)} · {s.settings.mode === "quiz" ? "Quiz compétitif" : "Interaction"}
            {s.phase !== "ENDED" && " · session en cours"}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {s.phase !== "ENDED" && <ButtonLink href={`/animateur/sessions/${s.id}`} variant="dark">Reprendre le pilotage</ButtonLink>}
          <a href={`/api/sessions/${s.id}/export`} className="inline-flex h-11 items-center rounded-xl bg-lagoon px-4 font-semibold text-white hover:bg-lagoon-dark">
            Exporter en CSV
          </a>
          <DeleteSessionButton sessionId={s.id} title={s.title} />
        </div>
      </div>

      <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {[
          ["Participants", String(report.totals.players) + (report.totals.excluded ? ` (+${report.totals.excluded} exclu${report.totals.excluded > 1 ? "s" : ""})` : "")],
          ["Questions jouées", `${report.totals.questionsPlayed} / ${s.questions.length}`],
          ["Réponses reçues", String(report.totals.answers)],
          ["Participation moyenne", pct(report.totals.avgParticipationRate)],
          ["Réussite moyenne", pct(report.totals.avgSuccessRate)],
        ].map(([k, v]) => (
          <Card key={k} className="p-4">
            <dt className="text-xs font-semibold text-muted">{k}</dt>
            <dd className="tabular text-2xl font-black">{v}</dd>
          </Card>
        ))}
      </dl>
      <p className="text-xs text-muted">
        Base de calcul : taux de réussite = bonnes réponses ÷ participants attendus à la question (abstentions comprises) ; participation = répondants ÷ participants attendus. Les
        participants exclus ne sont comptés ni dans les attendus ni dans le classement.
      </p>

      <section aria-labelledby="by-q" className="space-y-3">
        <h2 id="by-q" className="text-xl font-bold">
          Par question
        </h2>
        <Card className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-line text-xs uppercase tracking-wide text-muted">
              <tr>
                <th className="px-4 py-3">#</th>
                <th className="px-4 py-3">Question</th>
                <th className="px-4 py-3">Réponses</th>
                <th className="px-4 py-3">Abstentions</th>
                <th className="px-4 py-3">Réussite</th>
                <th className="px-4 py-3">Temps moyen</th>
              </tr>
            </thead>
            <tbody>
              {report.questions.map((q) => (
                <tr key={q.index} className="border-b border-line align-top last:border-0">
                  <td className="tabular px-4 py-3 font-bold">{q.index + 1}</td>
                  <td className="px-4 py-3">
                    <p className="font-semibold">{q.prompt}</p>
                    <p className="text-xs text-muted">
                      {q.typeLabel}
                      {q.correctAnswer && ` · bonne réponse : ${q.correctAnswer}`}
                      {!q.played && " · non jouée"}
                    </p>
                  </td>
                  <td className="tabular px-4 py-3">{q.played ? `${q.respondents} / ${q.expected}` : "—"}</td>
                  <td className="tabular px-4 py-3">{q.played ? q.abstentions : "—"}</td>
                  <td className="tabular px-4 py-3">{q.scored ? `${pct(q.successRate)}${q.correct !== null && q.played ? ` (${q.correct})` : ""}` : <Badge>sans points</Badge>}</td>
                  <td className="tabular px-4 py-3">{secs(q.avgTimeMs)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      </section>

      <section aria-labelledby="by-p" className="space-y-3">
        <h2 id="by-p" className="text-xl font-bold">
          Par participant
        </h2>
        {report.players.length === 0 ? (
          <p className="text-sm text-muted">Aucun participant.</p>
        ) : (
          <Card className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-line text-xs uppercase tracking-wide text-muted">
                <tr>
                  <th className="px-4 py-3">Rang</th>
                  <th className="px-4 py-3">Pseudo</th>
                  {s.settings.mode === "quiz" && <th className="px-4 py-3">Score</th>}
                  <th className="px-4 py-3">Bonnes réponses</th>
                  <th className="px-4 py-3">Répondu</th>
                  <th className="px-4 py-3">Temps moyen</th>
                </tr>
              </thead>
              <tbody>
                {report.players.map((p) => (
                  <tr key={p.playerId} className="border-b border-line last:border-0">
                    <td className="tabular px-4 py-3 font-bold">{p.rank ?? "—"}</td>
                    <td className="px-4 py-3 font-semibold">
                      {p.nickname} {p.status === "KICKED" && <Badge tone="danger">exclu</Badge>}
                    </td>
                    {s.settings.mode === "quiz" && <td className="tabular px-4 py-3">{p.score.toLocaleString("fr-FR")}</td>}
                    <td className="tabular px-4 py-3">{p.correct}</td>
                    <td className="tabular px-4 py-3">
                      {p.answered} / {p.expected}
                    </td>
                    <td className="tabular px-4 py-3">{secs(p.avgTimeMs)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        )}
      </section>

      <section aria-labelledby="detail" className="space-y-3">
        <h2 id="detail" className="text-xl font-bold">
          Détail des réponses
        </h2>
        {report.questions
          .filter((q) => q.played)
          .map((q) => {
            const question = s.questions[q.index]!;
            const answers = ctx.answers.filter((a) => a.roundIndex === q.index);
            return (
              <details key={q.index} className="rounded-2xl border border-line bg-white">
                <summary className="cursor-pointer px-4 py-3 font-semibold">
                  Q{q.index + 1}. {q.prompt} <span className="font-normal text-muted">({answers.length} réponse{answers.length > 1 ? "s" : ""})</span>
                </summary>
                <ul className="divide-y divide-line border-t border-line text-sm">
                  {answers.length === 0 && <li className="px-4 py-2 text-muted">Aucune réponse.</li>}
                  {answers
                    .slice()
                    .sort((a, b) => a.receivedAt - b.receivedAt)
                    .map((a) => (
                      <li key={a.id} className="flex flex-wrap items-center gap-3 px-4 py-2">
                        <span className="w-36 truncate font-semibold">{nick.get(a.playerId)?.nickname}</span>
                        <span className="min-w-0 flex-1 break-words">{describeAnswer(question, a.value)}</span>
                        {a.isCorrect !== null && <span className={a.isCorrect ? "font-bold text-ok" : "font-bold text-danger"}>{a.isCorrect ? "✓" : "✗"}</span>}
                        {a.moderation !== "NONE" && <Badge tone={a.moderation === "APPROVED" ? "ok" : a.moderation === "REJECTED" ? "danger" : "neutral"}>{a.moderation === "APPROVED" ? "affichée" : a.moderation === "REJECTED" ? "masquée" : "non modérée"}</Badge>}
                        {s.settings.mode === "quiz" && <span className="tabular w-20 text-right">{a.points} pts</span>}
                        <span className="tabular w-16 text-right text-muted">{secs(a.elapsedMs)}</span>
                      </li>
                    ))}
                </ul>
              </details>
            );
          })}
      </section>
    </div>
  );
}
