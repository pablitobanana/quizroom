import { describe, expect, it } from "vitest";
import { coerceAnswer, isAnswerCorrect, normalizeText, scoreAnswer, AnswerError } from "@/lib/session/answers";
import { computeLeaderboard, computeRoundResults, rankTotals, type AnswerRecord, type PlayerRecord } from "@/lib/session/results";
import type { Question } from "@/lib/quiz/schema";

const single: Question = {
  id: "q1",
  type: "single",
  prompt: "?",
  imageUrl: "",
  timeLimit: 20,
  explanation: "",
  points: 1,
  choices: [
    { id: "a", text: "A", correct: false },
    { id: "b", text: "B", correct: true },
  ],
};
const multiple: Question = {
  id: "q2",
  type: "multiple",
  prompt: "?",
  imageUrl: "",
  timeLimit: 20,
  explanation: "",
  points: 1,
  choices: [
    { id: "a", text: "A", correct: true },
    { id: "b", text: "B", correct: true },
    { id: "c", text: "C", correct: false },
  ],
};
const short: Question = { id: "q3", type: "shorttext", prompt: "?", imageUrl: "", timeLimit: 20, explanation: "", points: 1, acceptedAnswers: ["Éléphant"], accentSensitive: false };
const ordering: Question = {
  id: "q4",
  type: "ordering",
  prompt: "?",
  imageUrl: "",
  timeLimit: 20,
  explanation: "",
  points: 2,
  items: [
    { id: "x", text: "1" },
    { id: "y", text: "2" },
    { id: "z", text: "3" },
  ],
};
const poll: Question = { id: "q5", type: "poll", prompt: "?", imageUrl: "", timeLimit: 20, explanation: "", allowMultiple: false, choices: [{ id: "a", text: "A" }, { id: "b", text: "B" }] };

const opts = { elapsedMs: 0, durationMs: 20_000, speedBonus: true, competitive: true };

describe("correction", () => {
  it("QCM simple", () => {
    expect(isAnswerCorrect(single, { choiceId: "b" })).toBe(true);
    expect(isAnswerCorrect(single, { choiceId: "a" })).toBe(false);
  });
  it("choix multiples : ensemble exact", () => {
    expect(isAnswerCorrect(multiple, { choiceIds: ["b", "a"] })).toBe(true);
    expect(isAnswerCorrect(multiple, { choiceIds: ["a"] })).toBe(false);
    expect(isAnswerCorrect(multiple, { choiceIds: ["a", "b", "c"] })).toBe(false);
  });
  it("texte court : espaces, casse et accents", () => {
    expect(normalizeText("  Éléphant   ")).toBe("elephant");
    expect(isAnswerCorrect(short, { text: "  elephant " })).toBe(true);
    expect(isAnswerCorrect(short, { text: "ELEPHANT." })).toBe(true);
    expect(isAnswerCorrect({ ...short, accentSensitive: true }, { text: "elephant" })).toBe(false);
    expect(isAnswerCorrect({ ...short, accentSensitive: true }, { text: "éléphant" })).toBe(true);
  });
  it("remise en ordre : ordre exact", () => {
    expect(isAnswerCorrect(ordering, { order: ["x", "y", "z"] })).toBe(true);
    expect(isAnswerCorrect(ordering, { order: ["y", "x", "z"] })).toBe(false);
  });
  it("sondage : jamais corrigé", () => {
    expect(isAnswerCorrect(poll, { choiceIds: ["a"] })).toBeNull();
  });
  it("refuse les réponses invalides", () => {
    expect(() => coerceAnswer(single, { choiceId: "zz" })).toThrow(AnswerError);
    expect(() => coerceAnswer(poll, { choiceIds: ["a", "b"] })).toThrow(AnswerError);
    expect(() => coerceAnswer(ordering, { order: ["x", "x", "z"] })).toThrow(AnswerError);
    expect(() => coerceAnswer(single, "texte")).toThrow(AnswerError);
  });
});

describe("points", () => {
  it("700 + bonus jusqu'à 300", () => {
    expect(scoreAnswer(single, { choiceId: "b" }, opts)).toEqual({ isCorrect: true, basePoints: 700, speedBonus: 300, points: 1000 });
    expect(scoreAnswer(single, { choiceId: "b" }, { ...opts, elapsedMs: 10_000 }).points).toBe(850);
    expect(scoreAnswer(single, { choiceId: "b" }, { ...opts, elapsedMs: 25_000 }).points).toBe(700);
  });
  it("1 000 points sans bonus, 0 si faux, barème double", () => {
    expect(scoreAnswer(single, { choiceId: "b" }, { ...opts, speedBonus: false, elapsedMs: 19_000 }).points).toBe(1000);
    expect(scoreAnswer(single, { choiceId: "a" }, opts).points).toBe(0);
    expect(scoreAnswer(ordering, { order: ["x", "y", "z"] }, { ...opts, speedBonus: false }).points).toBe(2000);
  });
  it("mode interaction et sondage : aucun point", () => {
    expect(scoreAnswer(single, { choiceId: "b" }, { ...opts, competitive: false }).points).toBe(0);
    expect(scoreAnswer(poll, { choiceIds: ["a"] }, opts).points).toBe(0);
  });
});

const P = (id: string, nickname: string, joinedAt = 0): PlayerRecord => ({ id, nickname, status: "ACTIVE", firstRound: 0, joinedAt });
const A = (roundIndex: number, playerId: string, points: number, isCorrect: boolean, value: AnswerRecord["value"] = { choiceId: "b" }): AnswerRecord => ({
  id: `${roundIndex}-${playerId}`,
  roundIndex,
  playerId,
  value,
  receivedAt: 0,
  elapsedMs: 1000,
  isCorrect,
  basePoints: points,
  speedBonus: 0,
  points,
  moderation: "NONE",
});

describe("classement", () => {
  it("égalités : même rang, ordre d'affichage stable", () => {
    const ranked = rankTotals([
      { playerId: "3", nickname: "Zoé", joinedAt: 1, score: 500, correct: 1 },
      { playerId: "1", nickname: "Ana", joinedAt: 2, score: 500, correct: 1 },
      { playerId: "2", nickname: "Bob", joinedAt: 3, score: 900, correct: 1 },
      { playerId: "4", nickname: "Max", joinedAt: 4, score: 500, correct: 0 },
    ]);
    expect(ranked.map((r) => [r.nickname, r.rank])).toEqual([
      ["Bob", 1],
      ["Ana", 2],
      ["Zoé", 2],
      ["Max", 4],
    ]);
  });
  it("progression depuis la manche précédente et joueurs exclus ignorés", () => {
    const players = [P("a", "Ana"), P("b", "Bob"), { ...P("k", "Kim"), status: "KICKED" as const }];
    const answers = [A(0, "a", 1000, true), A(0, "b", 0, false), A(1, "a", 0, false), A(1, "b", 1500, true), A(1, "k", 2000, true)];
    const lb = computeLeaderboard(players, answers, [0, 1]);
    expect(lb.map((e) => [e.nickname, e.score, e.rank, e.previousRank, e.gained])).toEqual([
      ["Bob", 1500, 1, 2, 1500],
      ["Ana", 1000, 2, 1, 0],
    ]);
  });
  it("seules les manches comptabilisées comptent", () => {
    const lb = computeLeaderboard([P("a", "Ana")], [A(0, "a", 1000, true), A(1, "a", 800, true)], [0]);
    expect(lb[0]!.score).toBe(1000);
  });
});

describe("résultats de manche", () => {
  it("effectifs, pourcentages sur les répondants et abstentions", () => {
    const players = [P("a", "Ana"), P("b", "Bob"), P("c", "Cy"), P("d", "Dee")];
    const answers = [A(0, "a", 0, true, { choiceIds: ["a", "b"] }), A(0, "b", 0, false, { choiceIds: ["a"] })];
    const r = computeRoundResults(multiple, ["a", "b", "c"], 0, players, answers, "public");
    expect(r.respondents).toBe(2);
    expect(r.abstentions).toBe(2);
    expect(r.pctBase).toBe(2);
    expect(r.multipleSelection).toBe(true);
    expect(r.choices?.map((c) => [c.id, c.count, c.pct])).toEqual([
      ["a", 2, 100],
      ["b", 1, 50],
      ["c", 0, 0],
    ]);
  });
  it("manche sans réponse", () => {
    const r = computeRoundResults(single, ["a", "b"], 0, [P("a", "Ana")], [], "public");
    expect(r.respondents).toBe(0);
    expect(r.abstentions).toBe(1);
    expect(r.correctCount).toBe(0);
    expect(r.choices?.every((c) => c.pct === 0)).toBe(true);
  });
  it("échelle : distribution et moyenne", () => {
    const scale: Question = { id: "s", type: "scale", prompt: "?", imageUrl: "", timeLimit: null, explanation: "", min: 1, max: 3, minLabel: "", maxLabel: "" };
    const r = computeRoundResults(scale, [], 0, [P("a", "A"), P("b", "B")], [A(0, "a", 0, false, { value: 1 }), A(0, "b", 0, false, { value: 3 })], "public");
    expect(r.scale?.mean).toBe(2);
    expect(r.scale?.distribution.map((d) => d.count)).toEqual([1, 0, 1]);
  });
  it("nuage de mots : public = contributions approuvées uniquement", () => {
    const wc: Question = { id: "w", type: "wordcloud", prompt: "?", imageUrl: "", timeLimit: null, explanation: "", maxEntries: 1 };
    const answers: AnswerRecord[] = [
      { ...A(0, "a", 0, false, { words: ["Café"] }), moderation: "APPROVED" },
      { ...A(0, "b", 0, false, { words: ["cafe"] }), moderation: "APPROVED" },
      { ...A(0, "c", 0, false, { words: ["insulte"] }), moderation: "PENDING" },
    ];
    const pub = computeRoundResults(wc, [], 0, [P("a", "A"), P("b", "B"), P("c", "C")], answers, "public");
    expect(pub.words).toEqual([{ word: "Café", count: 2 }]);
    expect(pub.texts?.some((t) => t.nickname)).toBe(false);
    const host = computeRoundResults(wc, [], 0, [P("a", "A"), P("b", "B"), P("c", "C")], answers, "host");
    expect(host.pendingModeration).toBe(1);
    expect(host.texts).toHaveLength(3);
  });
});
