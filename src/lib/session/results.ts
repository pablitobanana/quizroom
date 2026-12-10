/**
 * Résultats de manche et classement — fonctions pures, source de vérité = réponses stockées.
 */
import { displayChoices, isScoredType, type Question } from "@/lib/quiz/schema";
import { normalizeText, type AnswerValue } from "./answers";

export type Moderation = "NONE" | "PENDING" | "APPROVED" | "REJECTED";

export type AnswerRecord = {
  id: string;
  roundIndex: number;
  playerId: string;
  value: AnswerValue;
  receivedAt: number;
  elapsedMs: number;
  isCorrect: boolean | null;
  basePoints: number;
  speedBonus: number;
  points: number;
  moderation: Moderation;
};

export type PlayerRecord = {
  id: string;
  nickname: string;
  avatar?: string;
  status: "ACTIVE" | "KICKED";
  firstRound: number;
  joinedAt: number;
};

export type ChoiceResult = { id: string; text: string; count: number; pct: number; correct: boolean | null };

export type TextItem = { answerId: string; text: string; nickname?: string; moderation: Moderation };

export type RoundResults = {
  /** Joueurs ayant répondu. */
  respondents: number;
  /** Joueurs attendus (actifs, admis à cette manche). */
  eligible: number;
  abstentions: number;
  /** Bonnes réponses (questions corrigées) ; null sinon. */
  correctCount: number | null;
  /** Base des pourcentages : toujours le nombre de répondants. */
  pctBase: number;
  multipleSelection: boolean;
  choices?: ChoiceResult[];
  scale?: { min: number; max: number; minLabel: string; maxLabel: string; distribution: { value: number; count: number; pct: number }[]; mean: number | null };
  words?: { word: string; count: number }[];
  texts?: TextItem[];
  /** Texte court : réponses regroupées (vue animateur uniquement). */
  groups?: { text: string; count: number; correct: boolean }[];
  pendingModeration?: number;
};

const pct = (n: number, base: number) => (base > 0 ? Math.round((n / base) * 1000) / 10 : 0);

export function eligiblePlayers(players: PlayerRecord[], roundIndex: number): PlayerRecord[] {
  return players.filter((p) => p.status === "ACTIVE" && p.firstRound <= roundIndex);
}

/**
 * @param audience "host" voit tout (y compris la modération) ; "public" ne voit que les contributions approuvées.
 */
export function computeRoundResults(
  q: Question,
  displayOrder: string[],
  roundIndex: number,
  players: PlayerRecord[],
  answers: AnswerRecord[],
  audience: "host" | "public",
): RoundResults {
  const eligible = eligiblePlayers(players, roundIndex);
  const eligibleIds = new Set(eligible.map((p) => p.id));
  const nick = new Map(players.map((p) => [p.id, p.nickname]));
  const list = answers.filter((a) => a.roundIndex === roundIndex && eligibleIds.has(a.playerId));
  const respondents = list.length;
  const res: RoundResults = {
    respondents,
    eligible: eligible.length,
    abstentions: Math.max(0, eligible.length - respondents),
    correctCount: isScoredType(q.type) ? list.filter((a) => a.isCorrect).length : null,
    pctBase: respondents,
    multipleSelection: q.type === "multiple" || (q.type === "poll" && q.allowMultiple),
  };

  if (q.type === "single" || q.type === "multiple" || q.type === "truefalse" || q.type === "poll") {
    const all = displayChoices(q);
    const byId = new Map(all.map((c) => [c.id, c]));
    const order = displayOrder.length === all.length ? displayOrder : all.map((c) => c.id);
    const counts = new Map<string, number>();
    for (const a of list) {
      const v = a.value as { choiceId?: string; choiceIds?: string[] };
      const ids = v.choiceId ? [v.choiceId] : (v.choiceIds ?? []);
      for (const id of ids) counts.set(id, (counts.get(id) ?? 0) + 1);
    }
    const correctOf = (id: string): boolean | null => {
      if (q.type === "single" || q.type === "multiple") return q.choices.find((c) => c.id === id)?.correct ?? false;
      if (q.type === "truefalse") return (id === "true") === q.answer;
      return null;
    };
    res.choices = order
      .map((id) => byId.get(id))
      .filter((c): c is { id: string; text: string } => !!c)
      .map((c) => ({ id: c.id, text: c.text, count: counts.get(c.id) ?? 0, pct: pct(counts.get(c.id) ?? 0, respondents), correct: correctOf(c.id) }));
  }

  if (q.type === "scale") {
    const distribution: { value: number; count: number; pct: number }[] = [];
    let sum = 0;
    for (let v = q.min; v <= q.max; v++) {
      const count = list.filter((a) => (a.value as { value?: number }).value === v).length;
      sum += v * count;
      distribution.push({ value: v, count, pct: pct(count, respondents) });
    }
    res.scale = {
      min: q.min,
      max: q.max,
      minLabel: q.minLabel,
      maxLabel: q.maxLabel,
      distribution,
      mean: respondents > 0 ? Math.round((sum / respondents) * 100) / 100 : null,
    };
  }

  if (q.type === "wordcloud" || q.type === "open") {
    const visible = audience === "host" ? list : list.filter((a) => a.moderation === "APPROVED");
    res.pendingModeration = list.filter((a) => a.moderation === "PENDING").length;
    if (q.type === "wordcloud") {
      const counts = new Map<string, { word: string; count: number }>();
      for (const a of visible) {
        if (audience === "host" && a.moderation === "REJECTED") continue;
        for (const w of (a.value as { words?: string[] }).words ?? []) {
          const key = normalizeText(w);
          const cur = counts.get(key);
          if (cur) cur.count++;
          else counts.set(key, { word: w.trim(), count: 1 });
        }
      }
      res.words = [...counts.values()].sort((a, b) => b.count - a.count || a.word.localeCompare(b.word, "fr")).slice(0, 60);
    }
    res.texts = visible
      .slice()
      .sort((a, b) => a.receivedAt - b.receivedAt)
      .map((a) => {
        const v = a.value as { text?: string; words?: string[] };
        const item: TextItem = { answerId: a.id, text: v.text ?? (v.words ?? []).join(" · "), moderation: a.moderation };
        if (audience === "host") item.nickname = nick.get(a.playerId);
        return item;
      });
  }

  if (q.type === "shorttext" && audience === "host") {
    const groups = new Map<string, { text: string; count: number; correct: boolean }>();
    for (const a of list) {
      const t = (a.value as { text?: string }).text ?? "";
      const key = normalizeText(t, q.accentSensitive);
      const cur = groups.get(key);
      if (cur) cur.count++;
      else groups.set(key, { text: t, count: 1, correct: !!a.isCorrect });
    }
    res.groups = [...groups.values()].sort((a, b) => b.count - a.count);
  }
  return res;
}

// ---------------------------------------------------------------------------
// Classement
// ---------------------------------------------------------------------------

export type LeaderboardEntry = {
  playerId: string;
  nickname: string;
  avatar: string;
  score: number;
  correct: number;
  rank: number;
  previousRank: number | null;
  gained: number;
};

type Totals = { playerId: string; nickname: string; avatar?: string; joinedAt: number; score: number; correct: number };

function totals(players: PlayerRecord[], answers: AnswerRecord[], countedRounds: Set<number>): Totals[] {
  const active = players.filter((p) => p.status === "ACTIVE");
  const map = new Map<string, Totals>(active.map((p) => [p.id, { playerId: p.id, nickname: p.nickname, avatar: p.avatar ?? "", joinedAt: p.joinedAt, score: 0, correct: 0 }]));
  for (const a of answers) {
    if (!countedRounds.has(a.roundIndex)) continue;
    const t = map.get(a.playerId);
    if (!t) continue;
    t.score += a.points;
    if (a.isCorrect) t.correct++;
  }
  return [...map.values()];
}

/**
 * Tri déterministe : score décroissant, puis nombre de bonnes réponses.
 * À critères égaux, même rang (classement « 1, 1, 3 ») et ordre d'affichage stable (pseudo, puis arrivée).
 */
export function rankTotals<T extends Totals>(list: T[]): (T & { rank: number })[] {
  const sorted = list
    .slice()
    .sort(
      (a, b) =>
        b.score - a.score ||
        b.correct - a.correct ||
        a.nickname.localeCompare(b.nickname, "fr", { sensitivity: "base" }) ||
        a.joinedAt - b.joinedAt ||
        a.playerId.localeCompare(b.playerId),
    );
  let rank = 0;
  return sorted.map((t, i) => {
    const prev = sorted[i - 1];
    if (!prev || prev.score !== t.score || prev.correct !== t.correct) rank = i + 1;
    return { ...t, rank };
  });
}

/**
 * Classement calculé à partir des réponses des manches comptabilisées.
 * La progression est mesurée par rapport au classement sans la dernière manche comptée.
 */
export function computeLeaderboard(players: PlayerRecord[], answers: AnswerRecord[], countedRounds: number[]): LeaderboardEntry[] {
  const counted = new Set(countedRounds);
  const current = rankTotals(totals(players, answers, counted));
  const last = countedRounds.length ? Math.max(...countedRounds) : null;
  let previous: Map<string, { rank: number; score: number }> | null = null;
  if (last !== null && countedRounds.length > 1) {
    const before = new Set(countedRounds.filter((r) => r !== last));
    previous = new Map(rankTotals(totals(players, answers, before)).map((t) => [t.playerId, { rank: t.rank, score: t.score }]));
  }
  return current.map((t) => ({
    playerId: t.playerId,
    nickname: t.nickname,
    avatar: t.avatar ?? "",
    score: t.score,
    correct: t.correct,
    rank: t.rank,
    previousRank: previous?.get(t.playerId)?.rank ?? null,
    gained: t.score - (previous?.get(t.playerId)?.score ?? 0),
  }));
}
