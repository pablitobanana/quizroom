/**
 * Instantanés envoyés à chaque interface. Le filtrage se fait ici, côté serveur :
 * avant la révélation, ni les joueurs ni la projection ne reçoivent les bonnes réponses,
 * l'explication, les points de la manche ou les votes individuels des autres joueurs.
 */
import { displayChoices, isScoredType, type Question, type QuestionType } from "@/lib/quiz/schema";
import { leaderboardVisible, type SessionSettings } from "./settings";
import { describeAnswer, type AnswerValue } from "./answers";
import {
  computeLeaderboard,
  computeRoundResults,
  eligiblePlayers,
  type AnswerRecord,
  type LeaderboardEntry,
  type PlayerRecord,
  type RoundResults,
} from "./results";

export type Phase = "LOBBY" | "QUESTION_OPEN" | "QUESTION_CLOSED" | "REVEAL" | "LEADERBOARD" | "ENDED";
export type RoundStatus = "OPEN" | "CLOSED" | "REVEALED";

export type RoundRecord = {
  index: number;
  status: RoundStatus;
  displayOrder: string[];
  durationMs: number;
  openedAt: number;
  endsAt: number;
  closedAt: number | null;
};

export type SessionContext = {
  session: {
    id: string;
    title: string;
    code: string;
    activeCode: string | null;
    phase: Phase;
    currentIndex: number;
    locked: boolean;
    stateVersion: number;
    settings: SessionSettings;
    questions: Question[];
    projectionToken: string;
    createdAt: number;
    startedAt: number | null;
    endedAt: number | null;
  };
  rounds: RoundRecord[];
  players: PlayerRecord[];
  answers: AnswerRecord[];
  connected: Set<string>;
  now: number;
  baseUrl: string;
};

export type PublicQuestion = {
  index: number;
  total: number;
  type: QuestionType;
  prompt: string;
  imageUrl: string;
  scored: boolean;
  points: number;
  choices: { id: string; text: string }[];
  allowMultiple: boolean;
  scale: { min: number; max: number; minLabel: string; maxLabel: string } | null;
  maxEntries: number;
  /** Énoncé et libellés masqués sur le téléphone (réglage de session). */
  textHidden: boolean;
};

export type RoundInfo = { index: number; status: RoundStatus; durationMs: number; endsAt: number; openedAt: number };

export type Reveal = {
  correctChoiceIds: string[];
  correctOrder: string[];
  acceptedAnswers: string[];
  explanation: string;
  results: RoundResults;
};

type Common = {
  sessionId: string;
  title: string;
  code: string;
  joinUrl: string;
  phase: Phase;
  stateVersion: number;
  serverNow: number;
  mode: SessionSettings["mode"];
  totalQuestions: number;
  playerCount: number;
  capacity: number;
  locked: boolean;
};

export type ProjectionView = Common & {
  role: "projection";
  lobbyPlayers: { nickname: string; avatar: string }[];
  question: PublicQuestion | null;
  round: RoundInfo | null;
  answeredCount: number;
  expectedCount: number;
  reveal: Reveal | null;
  leaderboard: LeaderboardEntry[] | null;
  final: { podium: LeaderboardEntry[] | null; leaderboard: LeaderboardEntry[] | null; respondents: number } | null;
};

export type PlayerAnswerInfo = {
  value: AnswerValue;
  label: string;
  isCorrect: boolean | null;
  points: number | null;
  basePoints: number | null;
  speedBonus: number | null;
};

export type PlayerView = Common & {
  role: "player";
  me: { id: string; nickname: string; avatar: string; score: number | null; rank: number | null; kicked: boolean; waitingNextRound: boolean };
  question: PublicQuestion | null;
  round: RoundInfo | null;
  myAnswer: PlayerAnswerInfo | null;
  reveal: Reveal | null;
  leaderboard: LeaderboardEntry[] | null;
  final: {
    score: number | null;
    correct: number;
    scoredQuestions: number;
    rank: number | null;
    recap: { index: number; prompt: string; type: QuestionType; answer: string; isCorrect: boolean | null; points: number | null }[];
  } | null;
};

export type HostPlayer = {
  id: string;
  nickname: string;
  avatar: string;
  connected: boolean;
  status: "ACTIVE" | "KICKED";
  score: number;
  answered: boolean;
  waitingNextRound: boolean;
};

export type HostView = Common & {
  role: "host";
  settings: SessionSettings;
  projectionUrl: string;
  players: HostPlayer[];
  question: (PublicQuestion & { full: Question }) | null;
  nextQuestion: { index: number; prompt: string; type: QuestionType } | null;
  round: RoundInfo | null;
  answeredCount: number;
  expectedCount: number;
  results: RoundResults | null;
  reveal: Reveal | null;
  leaderboard: LeaderboardEntry[];
  isLastQuestion: boolean;
  /** Étape suivante proposée par le bouton principal. */
  nextAction: "start" | "close" | "reveal" | "leaderboard" | "next" | "finish" | null;
};

// ---------------------------------------------------------------------------

function common(ctx: SessionContext): Common {
  const s = ctx.session;
  return {
    sessionId: s.id,
    title: s.title,
    code: s.activeCode ?? s.code,
    joinUrl: `${ctx.baseUrl}/rejoindre?code=${s.code}`,
    phase: s.phase,
    stateVersion: s.stateVersion,
    serverNow: ctx.now,
    mode: s.settings.mode,
    totalQuestions: s.questions.length,
    playerCount: ctx.players.filter((p) => p.status === "ACTIVE").length,
    capacity: s.settings.capacity,
    locked: s.locked,
  };
}

function currentRound(ctx: SessionContext): RoundRecord | null {
  if (ctx.session.currentIndex < 0) return null;
  return ctx.rounds.find((r) => r.index === ctx.session.currentIndex) ?? null;
}

function roundInfo(r: RoundRecord | null): RoundInfo | null {
  return r ? { index: r.index, status: r.status, durationMs: r.durationMs, endsAt: r.endsAt, openedAt: r.openedAt } : null;
}

export function publicQuestion(q: Question, index: number, total: number, displayOrder: string[], hideText = false): PublicQuestion {
  const all = displayChoices(q);
  const byId = new Map(all.map((c) => [c.id, c]));
  const order = displayOrder.length === all.length ? displayOrder : all.map((c) => c.id);
  const hideLabels = hideText && (q.type === "single" || q.type === "multiple" || q.type === "truefalse" || q.type === "poll");
  return {
    index,
    total,
    type: q.type,
    prompt: hideText ? "" : q.prompt,
    imageUrl: hideText ? "" : q.imageUrl,
    scored: isScoredType(q.type) && "points" in q && q.points > 0,
    points: "points" in q ? q.points : 0,
    choices: order
      .map((id) => byId.get(id))
      .filter((c): c is { id: string; text: string } => !!c)
      .map((c) => ({ id: c.id, text: hideLabels ? "" : c.text })),
    allowMultiple: q.type === "multiple" || (q.type === "poll" && q.allowMultiple),
    scale: q.type === "scale" ? { min: q.min, max: q.max, minLabel: q.minLabel, maxLabel: q.maxLabel } : null,
    maxEntries: q.type === "wordcloud" ? q.maxEntries : 1,
    textHidden: hideText,
  };
}

function buildReveal(ctx: SessionContext, q: Question, r: RoundRecord, audience: "host" | "public"): Reveal {
  return {
    correctChoiceIds:
      q.type === "single" || q.type === "multiple"
        ? q.choices.filter((c) => c.correct).map((c) => c.id)
        : q.type === "truefalse"
          ? [q.answer ? "true" : "false"]
          : [],
    correctOrder: q.type === "ordering" ? q.items.map((i) => i.id) : [],
    acceptedAnswers: q.type === "shorttext" ? q.acceptedAnswers.filter((a) => a.trim()) : [],
    explanation: q.explanation,
    results: computeRoundResults(q, r.displayOrder, r.index, ctx.players, ctx.answers, audience),
  };
}

/** Manches dont les points sont publics : révélées, ou toutes à la fin de la session. */
function countedRounds(ctx: SessionContext): number[] {
  if (ctx.session.phase === "ENDED") return ctx.rounds.map((r) => r.index);
  return ctx.rounds.filter((r) => r.status === "REVEALED").map((r) => r.index);
}

function isRevealed(ctx: SessionContext, r: RoundRecord | null): boolean {
  return !!r && (r.status === "REVEALED" || ctx.session.phase === "ENDED");
}

function answeredCount(ctx: SessionContext, r: RoundRecord | null): { answered: number; expected: number } {
  if (!r) return { answered: 0, expected: 0 };
  const eligible = new Set(eligiblePlayers(ctx.players, r.index).map((p) => p.id));
  return { answered: ctx.answers.filter((a) => a.roundIndex === r.index && eligible.has(a.playerId)).length, expected: eligible.size };
}

// ---------------------------------------------------------------------------

export function projectionView(ctx: SessionContext): ProjectionView {
  const s = ctx.session;
  const r = currentRound(ctx);
  const q = r ? s.questions[r.index] : undefined;
  const counts = answeredCount(ctx, r);
  const revealed = isRevealed(ctx, r) && (s.phase === "REVEAL" || s.phase === "LEADERBOARD" || s.phase === "ENDED");
  const lb = computeLeaderboard(ctx.players, ctx.answers, countedRounds(ctx));
  const ended = s.phase === "ENDED";
  return {
    ...common(ctx),
    role: "projection",
    lobbyPlayers: ctx.players.filter((p) => p.status === "ACTIVE").map((p) => ({ nickname: p.nickname, avatar: p.avatar ?? "" })),
    question: q && r && !ended ? publicQuestion(q, r.index, s.questions.length, r.displayOrder) : null,
    round: ended ? null : roundInfo(r),
    answeredCount: counts.answered,
    expectedCount: counts.expected,
    reveal: q && r && revealed && !ended ? buildReveal(ctx, q, r, "public") : null,
    leaderboard: s.phase === "LEADERBOARD" && leaderboardVisible(s.settings, "round") ? lb.slice(0, 5) : null,
    final: ended
      ? {
          podium: leaderboardVisible(s.settings, "final") ? lb.filter((e) => e.rank <= 3).slice(0, 5) : null,
          leaderboard: leaderboardVisible(s.settings, "final") ? lb.slice(0, 10) : null,
          respondents: new Set(ctx.answers.map((a) => a.playerId)).size,
        }
      : null,
  };
}

export function playerView(ctx: SessionContext, playerId: string): PlayerView | null {
  const s = ctx.session;
  const me = ctx.players.find((p) => p.id === playerId);
  if (!me) return null;
  const r = currentRound(ctx);
  const q = r ? s.questions[r.index] : undefined;
  const competitive = s.settings.mode === "quiz";
  const lb = computeLeaderboard(ctx.players, ctx.answers, countedRounds(ctx));
  const mine = lb.find((e) => e.playerId === playerId);
  const ended = s.phase === "ENDED";
  const revealed = isRevealed(ctx, r) && (s.phase === "REVEAL" || s.phase === "LEADERBOARD" || ended);
  const showRank = leaderboardVisible(s.settings, ended ? "final" : "round");
  const ans = r ? ctx.answers.find((a) => a.roundIndex === r.index && a.playerId === playerId) : undefined;

  const myAnswer: PlayerAnswerInfo | null =
    ans && q
      ? {
          value: ans.value,
          label: describeAnswer(q, ans.value),
          isCorrect: revealed ? ans.isCorrect : null,
          points: revealed && competitive ? ans.points : null,
          basePoints: revealed && competitive ? ans.basePoints : null,
          speedBonus: revealed && competitive && s.settings.speedBonus ? ans.speedBonus : null,
        }
      : null;

  let final: PlayerView["final"] = null;
  if (ended) {
    const recap = s.questions.map((qq, index) => {
      const a = ctx.answers.find((x) => x.roundIndex === index && x.playerId === playerId);
      return {
        index,
        prompt: qq.prompt,
        type: qq.type,
        answer: a ? describeAnswer(qq, a.value) : "",
        isCorrect: a ? a.isCorrect : isScoredType(qq.type) && ctx.rounds.some((rr) => rr.index === index) ? false : null,
        points: competitive ? (a?.points ?? 0) : null,
      };
    });
    final = {
      score: competitive ? (mine?.score ?? 0) : null,
      correct: ctx.answers.filter((a) => a.playerId === playerId && a.isCorrect).length,
      scoredQuestions: s.questions.filter((qq) => isScoredType(qq.type)).length,
      rank: showRank && me.status === "ACTIVE" ? (mine?.rank ?? null) : null,
      recap: recap.filter((x) => ctx.rounds.some((rr) => rr.index === x.index)),
    };
  }

  return {
    ...common(ctx),
    role: "player",
    me: {
      id: me.id,
      nickname: me.nickname,
      avatar: me.avatar ?? "",
      score: competitive ? (mine?.score ?? 0) : null,
      rank: showRank && (s.phase === "LEADERBOARD" || ended) ? (mine?.rank ?? null) : null,
      kicked: me.status === "KICKED",
      waitingNextRound: s.phase !== "LOBBY" && !ended && me.firstRound > s.currentIndex,
    },
    question: q && r && !ended ? publicQuestion(q, r.index, s.questions.length, r.displayOrder, !s.settings.showOnPhones) : null,
    round: ended ? null : roundInfo(r),
    myAnswer: ended ? null : myAnswer,
    reveal: q && r && revealed && !ended ? buildReveal(ctx, q, r, "public") : null,
    leaderboard: s.phase === "LEADERBOARD" && showRank ? lb.slice(0, 5) : null,
    final,
  };
}

export function hostView(ctx: SessionContext, projectionBase: string): HostView {
  const s = ctx.session;
  const r = currentRound(ctx);
  const q = r ? s.questions[r.index] : undefined;
  const counts = answeredCount(ctx, r);
  const lb = computeLeaderboard(ctx.players, ctx.answers, ctx.rounds.map((x) => x.index));
  const scores = new Map(lb.map((e) => [e.playerId, e.score]));
  const isLast = s.currentIndex >= s.questions.length - 1;
  const ended = s.phase === "ENDED";

  let nextAction: HostView["nextAction"] = null;
  switch (s.phase) {
    case "LOBBY":
      nextAction = "start";
      break;
    case "QUESTION_OPEN":
      nextAction = "close";
      break;
    case "QUESTION_CLOSED":
      nextAction = "reveal";
      break;
    case "REVEAL":
      nextAction = leaderboardVisible(s.settings, "round") ? "leaderboard" : isLast ? "finish" : "next";
      break;
    case "LEADERBOARD":
      nextAction = isLast ? "finish" : "next";
      break;
    default:
      nextAction = null;
  }
  const nq = s.questions[s.currentIndex + 1];

  return {
    ...common(ctx),
    role: "host",
    settings: s.settings,
    projectionUrl: `${projectionBase}/ecran/${s.id}?k=${encodeURIComponent(s.projectionToken)}`,
    players: ctx.players.map((p) => ({
      id: p.id,
      nickname: p.nickname,
      avatar: p.avatar ?? "",
      connected: ctx.connected.has(p.id),
      status: p.status,
      score: scores.get(p.id) ?? 0,
      answered: !!r && ctx.answers.some((a) => a.roundIndex === r.index && a.playerId === p.id),
      waitingNextRound: s.phase !== "LOBBY" && !ended && p.firstRound > s.currentIndex,
    })),
    question: q && r && !ended ? { ...publicQuestion(q, r.index, s.questions.length, r.displayOrder), full: q } : null,
    nextQuestion: nq && !ended ? { index: s.currentIndex + 1, prompt: nq.prompt, type: nq.type } : null,
    round: ended ? null : roundInfo(r),
    answeredCount: counts.answered,
    expectedCount: counts.expected,
    results: q && r && !ended ? computeRoundResults(q, r.displayOrder, r.index, ctx.players, ctx.answers, "host") : null,
    reveal: q && r && isRevealed(ctx, r) && !ended ? buildReveal(ctx, q, r, "host") : null,
    leaderboard: lb,
    isLastQuestion: isLast,
    nextAction,
  };
}
