/**
 * Rapport de fin de session et export CSV (fonctions pures).
 * Base des pourcentages :
 *  - taux de réussite d'une question = bonnes réponses / joueurs attendus (abstentions comprises) ;
 *  - taux de participation = répondants / joueurs attendus.
 */
import { isScoredType, QUESTION_TYPE_LABELS } from "@/lib/quiz/schema";
import { describeAnswer, describeCorrect } from "./answers";
import { computeLeaderboard, eligiblePlayers } from "./results";
import type { SessionContext } from "./views";

export type QuestionReport = {
  index: number;
  prompt: string;
  type: string;
  typeLabel: string;
  scored: boolean;
  played: boolean;
  expected: number;
  respondents: number;
  abstentions: number;
  correct: number | null;
  successRate: number | null;
  participationRate: number;
  avgTimeMs: number | null;
  correctAnswer: string;
};

export type PlayerReport = {
  playerId: string;
  nickname: string;
  status: "ACTIVE" | "KICKED";
  rank: number | null;
  score: number;
  correct: number;
  answered: number;
  expected: number;
  avgTimeMs: number | null;
};

const rate = (n: number, d: number) => (d > 0 ? Math.round((n / d) * 1000) / 10 : 0);

export function buildReport(ctx: SessionContext) {
  const { session, rounds, players, answers } = ctx;
  const played = new Set(rounds.map((r) => r.index));
  const questions: QuestionReport[] = session.questions.map((q, index) => {
    const eligible = eligiblePlayers(players, index);
    const ids = new Set(eligible.map((p) => p.id));
    const list = answers.filter((a) => a.roundIndex === index && ids.has(a.playerId));
    const scored = isScoredType(q.type);
    const correct = scored ? list.filter((a) => a.isCorrect).length : null;
    return {
      index,
      prompt: q.prompt,
      type: q.type,
      typeLabel: QUESTION_TYPE_LABELS[q.type],
      scored,
      played: played.has(index),
      expected: played.has(index) ? eligible.length : 0,
      respondents: list.length,
      abstentions: played.has(index) ? Math.max(0, eligible.length - list.length) : 0,
      correct,
      successRate: scored && played.has(index) ? rate(correct ?? 0, eligible.length) : null,
      participationRate: rate(list.length, eligible.length),
      avgTimeMs: list.length ? Math.round(list.reduce((s, a) => s + a.elapsedMs, 0) / list.length) : null,
      correctAnswer: describeCorrect(q),
    };
  });

  const lb = computeLeaderboard(players, answers, rounds.map((r) => r.index));
  const rankOf = new Map(lb.map((e) => [e.playerId, e.rank]));
  const playerRows: PlayerReport[] = players.map((p) => {
    const mine = answers.filter((a) => a.playerId === p.id);
    const expected = rounds.filter((r) => r.index >= p.firstRound).length;
    return {
      playerId: p.id,
      nickname: p.nickname,
      status: p.status,
      rank: p.status === "ACTIVE" ? (rankOf.get(p.id) ?? null) : null,
      score: mine.reduce((s, a) => s + a.points, 0),
      correct: mine.filter((a) => a.isCorrect).length,
      answered: mine.length,
      expected,
      avgTimeMs: mine.length ? Math.round(mine.reduce((s, a) => s + a.elapsedMs, 0) / mine.length) : null,
    };
  });
  playerRows.sort((a, b) => (a.rank ?? 1e9) - (b.rank ?? 1e9) || a.nickname.localeCompare(b.nickname, "fr"));

  const playedQ = questions.filter((q) => q.played);
  const scoredPlayed = playedQ.filter((q) => q.scored);
  const totals = {
    players: players.filter((p) => p.status === "ACTIVE").length,
    excluded: players.filter((p) => p.status === "KICKED").length,
    questionsPlayed: playedQ.length,
    answers: answers.length,
    avgSuccessRate: scoredPlayed.length ? Math.round((scoredPlayed.reduce((s, q) => s + (q.successRate ?? 0), 0) / scoredPlayed.length) * 10) / 10 : null,
    avgParticipationRate: playedQ.length ? Math.round((playedQ.reduce((s, q) => s + q.participationRate, 0) / playedQ.length) * 10) / 10 : null,
  };
  return { questions, players: playerRows, totals };
}

/** Neutralise l'interprétation des cellules comme formules (=, +, -, @, tabulation, retour chariot). */
export function csvCell(v: string | number | boolean | null | undefined): string {
  if (v === null || v === undefined) return "";
  let s = String(v);
  if (typeof v === "string" && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  if (/[";\n\r]/.test(s)) s = `"${s.replace(/"/g, '""')}"`;
  return s;
}

/** CSV séparé par des points-virgules, encodé UTF-8 avec BOM (ouverture directe dans Excel). */
export function buildCsv(ctx: SessionContext): string {
  const header = [
    "session",
    "code",
    "date",
    "participant",
    "statut",
    "question_n",
    "type",
    "question",
    "reponse",
    "bonne_reponse",
    "correcte",
    "points_base",
    "bonus_rapidite",
    "points",
    "temps_reponse_ms",
  ];
  const lines = [header.join(";")];
  const date = new Date(ctx.session.startedAt ?? ctx.session.createdAt).toISOString();
  const played = ctx.rounds.map((r) => r.index).sort((a, b) => a - b);
  for (const p of ctx.players) {
    for (const index of played) {
      const q = ctx.session.questions[index];
      if (!q || index < p.firstRound) continue;
      const a = ctx.answers.find((x) => x.roundIndex === index && x.playerId === p.id);
      const scored = isScoredType(q.type);
      lines.push(
        [
          csvCell(ctx.session.title),
          csvCell(ctx.session.code),
          csvCell(date),
          csvCell(p.nickname),
          csvCell(p.status === "KICKED" ? "exclu" : "actif"),
          csvCell(index + 1),
          csvCell(QUESTION_TYPE_LABELS[q.type]),
          csvCell(q.prompt),
          csvCell(a ? describeAnswer(q, a.value) : "(sans réponse)"),
          csvCell(describeCorrect(q)),
          csvCell(scored ? (a?.isCorrect ? "oui" : "non") : ""),
          csvCell(a?.basePoints ?? 0),
          csvCell(a?.speedBonus ?? 0),
          csvCell(a?.points ?? 0),
          csvCell(a?.elapsedMs ?? ""),
        ].join(";"),
      );
    }
  }
  return "﻿" + lines.join("\r\n") + "\r\n";
}
