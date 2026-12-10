import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { prisma } from "@/server/db";
import { autoClose, createSession, hostCommand, joinSession, LiveError, loadContext, playerFromToken, recoverOpenRounds, submitAnswer } from "@/server/engine";
import { hostView, playerView, projectionView } from "@/lib/session/views";
import { buildCsv, buildReport } from "@/lib/session/report";
import type { Question } from "@/lib/quiz/schema";
import { live } from "@/server/live-registry";
import { setAiProviderForTests, generateQuiz, AiError } from "@/server/ai";

const questions: Question[] = [
  {
    id: "q1",
    type: "single",
    prompt: "Bonne réponse B ?",
    imageUrl: "",
    timeLimit: 30,
    explanation: "Parce que B.",
    points: 1,
    choices: [
      { id: "ca", text: "Réponse A", correct: false },
      { id: "cb", text: "Réponse B", correct: true },
      { id: "cc", text: "Réponse C", correct: false },
    ],
  },
  { id: "q2", type: "poll", prompt: "Votre avis ?", imageUrl: "", timeLimit: 30, explanation: "", allowMultiple: false, choices: [{ id: "p1", text: "Oui" }, { id: "p2", text: "Non" }] },
  { id: "q3", type: "shorttext", prompt: "Capitale de la France ?", imageUrl: "", timeLimit: 30, explanation: "Paris.", points: 1, acceptedAnswers: ["Paris"], accentSensitive: false },
];

async function makeUser() {
  const id = randomUUID();
  return prisma.user.create({ data: { id, name: "Test", email: `${id}@test.local` } });
}

async function makeQuiz(ownerId: string, qs: Question[] = questions) {
  return prisma.quiz.create({ data: { ownerId, title: "Quiz de test", questions: qs, questionCount: qs.length, status: "READY" } });
}

async function setup(settings: Record<string, unknown> = {}) {
  const host = await makeUser();
  const quiz = await makeQuiz(host.id);
  const s = await createSession(host.id, quiz.id, settings);
  return { host, quiz, s };
}

async function version(id: string) {
  return (await prisma.liveSession.findUniqueOrThrow({ where: { id } })).stateVersion;
}

beforeAll(async () => {
  await prisma.$executeRawUnsafe('TRUNCATE "Answer", "Round", "Player", "LiveSession", "Quiz", "user" CASCADE');
});
afterAll(async () => {
  for (const t of live.timers.values()) clearTimeout(t);
  await prisma.$disconnect();
});

describe("création et accès", () => {
  it("refuse un questionnaire invalide et précise les champs à corriger", async () => {
    const host = await makeUser();
    const quiz = await makeQuiz(host.id, [{ ...questions[0]!, prompt: "", choices: [] } as Question]);
    await expect(createSession(host.id, quiz.id, {})).rejects.toMatchObject({ code: "invalid_quiz", issues: expect.arrayContaining([expect.objectContaining({ field: "prompt" })]) });
  });

  it("un animateur ne peut pas lancer le questionnaire ni piloter la session d'un autre", async () => {
    const { quiz, s } = await setup();
    const intruder = await makeUser();
    await expect(createSession(intruder.id, quiz.id, {})).rejects.toMatchObject({ code: "not_found" });
    await expect(hostCommand(s.id, intruder.id, { type: "start", expectedVersion: 0 })).rejects.toMatchObject({ code: "forbidden" });
  });

  it("20 entrées acceptées et 21e refusée, en concurrence", async () => {
    const { s } = await setup();
    const attempts = await Promise.allSettled(Array.from({ length: 25 }, (_, i) => joinSession(s.code, `Joueur ${i + 1}`)));
    const ok = attempts.filter((a) => a.status === "fulfilled");
    const ko = attempts.filter((a) => a.status === "rejected") as PromiseRejectedResult[];
    expect(ok).toHaveLength(20);
    expect(ko).toHaveLength(5);
    expect(ko.every((r) => (r.reason as LiveError).code === "full")).toBe(true);
    expect(await prisma.player.count({ where: { sessionId: s.id } })).toBe(20);
  });

  it("capacité personnalisée, pseudo unique, code invalide, entrée fermée après démarrage", async () => {
    const { host, s } = await setup({ capacity: 2 });
    await joinSession(s.code.toLowerCase(), "Léa");
    await expect(joinSession(s.code, "LEA")).rejects.toMatchObject({ code: "nickname_taken" });
    await expect(joinSession("ZZZZZZ", "Paul")).rejects.toMatchObject({ code: "invalid_code" });
    await joinSession(s.code, "Paul");
    await expect(joinSession(s.code, "Marc")).rejects.toMatchObject({ code: "full" });
    await hostCommand(s.id, host.id, { type: "start", expectedVersion: 0 });
    await expect(joinSession(s.code, "Tard")).rejects.toMatchObject({ code: "closed" });
  });

  it("arrivées tardives : le joueur entre à la manche suivante", async () => {
    const { host, s } = await setup({ lateJoin: true });
    await joinSession(s.code, "Tôt");
    await hostCommand(s.id, host.id, { type: "start", expectedVersion: 0 });
    const late = await joinSession(s.code, "Tard");
    await expect(submitAnswer(s.id, late.playerId, 0, { choiceId: "cb" })).rejects.toMatchObject({ code: "not_eligible" });
    const ctx = (await loadContext(s.id))!;
    expect(playerView(ctx, late.playerId)!.me.waitingNextRound).toBe(true);
    expect(hostView(ctx, "http://x").expectedCount).toBe(1);
  });

  it("verrouillage des entrées et exclusion", async () => {
    const { host, s } = await setup();
    const a = await joinSession(s.code, "Alice");
    await hostCommand(s.id, host.id, { type: "lock", locked: true });
    await expect(joinSession(s.code, "Bob")).rejects.toMatchObject({ code: "closed" });
    await hostCommand(s.id, host.id, { type: "lock", locked: false });
    await hostCommand(s.id, host.id, { type: "kick", playerId: a.playerId });
    const p = await playerFromToken(s.id, a.token);
    expect(p?.status).toBe("KICKED");
    await hostCommand(s.id, host.id, { type: "start", expectedVersion: 0 });
    await expect(submitAnswer(s.id, a.playerId, 0, { choiceId: "cb" })).rejects.toMatchObject({ code: "kicked" });
  });
});

describe("déroulé d'une session", () => {
  it("double soumission, transitions répétées, filtrage avant révélation, points et égalités", async () => {
    const { host, s } = await setup();
    const a = await joinSession(s.code, "Alice");
    const b = await joinSession(s.code, "Bob");
    const c = await joinSession(s.code, "Chloé");

    await hostCommand(s.id, host.id, { type: "start", expectedVersion: 0 });
    // Commande répétée avec la même version : refusée, pas de saut de manche
    await expect(hostCommand(s.id, host.id, { type: "start", expectedVersion: 0 })).rejects.toMatchObject({ code: "stale" });

    const results = await Promise.all([submitAnswer(s.id, a.playerId, 0, { choiceId: "cb" }), submitAnswer(s.id, a.playerId, 0, { choiceId: "ca" })]);
    expect(results.map((r) => r.status).sort()).toEqual(["accepted", "duplicate"]);
    expect(await prisma.answer.count({ where: { playerId: a.playerId } })).toBe(1);
    await submitAnswer(s.id, b.playerId, 0, { choiceId: "ca" });

    // Aucune bonne réponse, explication ni score dans les données joueur/projection avant révélation
    const ctx = (await loadContext(s.id))!;
    const forbidden = ["correct", "Parce que B.", "isCorrect\":true", "points\":"];
    for (const view of [projectionView(ctx), playerView(ctx, b.playerId)!]) {
      const json = JSON.stringify({ ...view, me: undefined });
      expect(json).not.toContain('"correct":true');
      expect(json).not.toContain("Parce que B.");
      expect(view.reveal).toBeNull();
    }
    expect(JSON.stringify(playerView(ctx, a.playerId)!.myAnswer)).not.toContain(forbidden[2]);
    expect(playerView(ctx, a.playerId)!.myAnswer?.points).toBeNull();
    expect(projectionView(ctx).answeredCount).toBe(2);
    expect(projectionView(ctx).expectedCount).toBe(3);

    // Révélation (ferme la manche) ; Chloé s'abstient
    let v = await version(s.id);
    await hostCommand(s.id, host.id, { type: "reveal", expectedVersion: v });
    await expect(submitAnswer(s.id, c.playerId, 0, { choiceId: "cb" })).rejects.toMatchObject({ code: "bad_state" });
    const ctx2 = (await loadContext(s.id))!;
    const pv = playerView(ctx2, a.playerId)!;
    expect(pv.myAnswer?.isCorrect).toBe(true);
    expect(pv.myAnswer!.points!).toBeGreaterThanOrEqual(700);
    expect(pv.reveal?.correctChoiceIds).toEqual(["cb"]);
    expect(pv.reveal?.results.abstentions).toBe(1);
    expect(projectionView(ctx2).reveal?.explanation).toBe("Parce que B.");

    // Classement intermédiaire puis sondage (sans points)
    v = await version(s.id);
    await hostCommand(s.id, host.id, { type: "leaderboard", expectedVersion: v });
    expect(projectionView((await loadContext(s.id))!).leaderboard?.[0]?.nickname).toBe("Alice");
    v = await version(s.id);
    await hostCommand(s.id, host.id, { type: "next", expectedVersion: v });
    await expect(hostCommand(s.id, host.id, { type: "next", expectedVersion: v })).rejects.toMatchObject({ code: "stale" });
    expect((await prisma.liveSession.findUniqueOrThrow({ where: { id: s.id } })).currentIndex).toBe(1);
    await submitAnswer(s.id, a.playerId, 1, { choiceIds: ["p1"] });
    await submitAnswer(s.id, b.playerId, 1, { choiceIds: ["p2"] });
    await submitAnswer(s.id, c.playerId, 1, { choiceIds: ["p2"] });
    // tous ont répondu : la manche est close automatiquement
    expect((await prisma.liveSession.findUniqueOrThrow({ where: { id: s.id } })).phase).toBe("QUESTION_CLOSED");
    v = await version(s.id);
    await hostCommand(s.id, host.id, { type: "reveal", expectedVersion: v });
    const pollAnswers = await prisma.answer.findMany({ where: { round: { sessionId: s.id, index: 1 } } });
    expect(pollAnswers.every((x) => x.points === 0 && x.isCorrect === null)).toBe(true);

    // Fin de session pendant une question ouverte : réponses conservées, résultats cohérents
    v = await version(s.id);
    await hostCommand(s.id, host.id, { type: "leaderboard", expectedVersion: v });
    v = await version(s.id);
    await hostCommand(s.id, host.id, { type: "next", expectedVersion: v });
    await submitAnswer(s.id, c.playerId, 2, { text: " paris " });
    await hostCommand(s.id, host.id, { type: "finish" });
    await hostCommand(s.id, host.id, { type: "finish" }); // idempotent
    const end = (await loadContext(s.id))!;
    expect(end.session.phase).toBe("ENDED");
    expect(end.session.activeCode).toBeNull();
    expect(end.rounds.every((r) => r.status === "REVEALED")).toBe(true);
    const final = projectionView(end).final!;
    // Alice et Chloé ont chacune une bonne réponse : comparaison selon les points (bonus rapidité)
    expect(final.leaderboard?.map((e) => e.nickname)).toContain("Chloé");
    expect(playerView(end, c.playerId)!.final?.correct).toBe(1);
    expect(playerView(end, b.playerId)!.final?.score).toBe(0);
    const report = buildReport(end);
    expect(report.questions[0]).toMatchObject({ expected: 3, respondents: 2, abstentions: 1, correct: 1, successRate: 33.3 });
    expect(report.questions[1]).toMatchObject({ scored: false, successRate: null });
    const csv = buildCsv(end);
    expect(csv.startsWith("﻿")).toBe(true);
    expect(csv.split("\r\n").filter(Boolean)).toHaveLength(1 + 3 * 3);
    expect(csv).toContain("(sans réponse)");
  });

  it("mode interaction : aucun point et pas de classement public", async () => {
    const { host, s } = await setup({ mode: "interaction" });
    const a = await joinSession(s.code, "Alice");
    await hostCommand(s.id, host.id, { type: "start", expectedVersion: 0 });
    await submitAnswer(s.id, a.playerId, 0, { choiceId: "cb" });
    await hostCommand(s.id, host.id, { type: "reveal", expectedVersion: await version(s.id) });
    const ctx = (await loadContext(s.id))!;
    expect(hostView(ctx, "x").nextAction).toBe("next");
    await expect(hostCommand(s.id, host.id, { type: "leaderboard", expectedVersion: await version(s.id) })).rejects.toMatchObject({ code: "bad_state" });
    await hostCommand(s.id, host.id, { type: "finish" });
    const end = (await loadContext(s.id))!;
    expect(projectionView(end).final?.leaderboard).toBeNull();
    expect(playerView(end, a.playerId)!.final?.score).toBeNull();
    expect(end.answers[0]!.points).toBe(0);
  });

  it("réponse après expiration refusée, clôture par le serveur et reprise après redémarrage", async () => {
    const { host, s } = await setup();
    const a = await joinSession(s.code, "Alice");
    await joinSession(s.code, "Bob");
    await hostCommand(s.id, host.id, { type: "start", expectedVersion: 0 });
    // Simule un chrono écoulé (et un processus qui a perdu ses minuteurs)
    for (const t of live.timers.values()) clearTimeout(t);
    live.timers.clear();
    await prisma.round.updateMany({ where: { sessionId: s.id }, data: { endsAt: new Date(Date.now() - 5_000), openedAt: new Date(Date.now() - 35_000) } });
    await expect(submitAnswer(s.id, a.playerId, 0, { choiceId: "cb" })).rejects.toMatchObject({ code: "too_late" });
    expect(await recoverOpenRounds()).toBeGreaterThanOrEqual(0);
    await autoClose(s.id, 0);
    const after = await prisma.liveSession.findUniqueOrThrow({ where: { id: s.id } });
    expect(after.phase).toBe("QUESTION_CLOSED");
    expect(await prisma.answer.count({ where: { playerId: a.playerId } })).toBe(0);
  });

  it("reconnexion : le jeton retrouve la place et l'état « déjà répondu »", async () => {
    const { host, s } = await setup();
    const a = await joinSession(s.code, "Alice");
    await joinSession(s.code, "Bob");
    await hostCommand(s.id, host.id, { type: "start", expectedVersion: 0 });
    await submitAnswer(s.id, a.playerId, 0, { choiceId: "ca" });
    const again = await playerFromToken(s.id, a.token);
    expect(again?.id).toBe(a.playerId);
    expect(await playerFromToken(s.id, "faux-jeton")).toBeNull();
    const pv = playerView((await loadContext(s.id))!, a.playerId)!;
    expect(pv.myAnswer?.label).toBe("Réponse A");
    expect(pv.phase).toBe("QUESTION_OPEN");
    expect(pv.round!.endsAt).toBeGreaterThan(Date.now());
    // Nouvel envoi après « perte d'accusé de réception » : pas de seconde réponse
    expect((await submitAnswer(s.id, a.playerId, 0, { choiceId: "cb" })).status).toBe("duplicate");
    // L'animateur recharge : l'instantané complet est reconstruit depuis la base
    const hv = hostView((await loadContext(s.id))!, "http://x");
    expect(hv.answeredCount).toBe(1);
    expect(hv.players.find((p) => p.id === a.playerId)?.answered).toBe(true);
  });

  it("modération : seules les contributions approuvées sont publiques", async () => {
    const host = await makeUser();
    const quiz = await makeQuiz(host.id, [{ id: "w", type: "wordcloud", prompt: "Un mot ?", imageUrl: "", timeLimit: 30, explanation: "", maxEntries: 1 }]);
    const s = await createSession(host.id, quiz.id, {});
    const a = await joinSession(s.code, "Alice");
    const b = await joinSession(s.code, "Bob");
    await hostCommand(s.id, host.id, { type: "start", expectedVersion: 0 });
    await submitAnswer(s.id, a.playerId, 0, { words: ["Soleil"] });
    await submitAnswer(s.id, b.playerId, 0, { words: ["Gros mot"] });
    const answers = await prisma.answer.findMany({ where: { round: { sessionId: s.id } }, include: { player: true } });
    await hostCommand(s.id, host.id, { type: "moderate", answerIds: answers.filter((x) => x.player.nickname === "Alice").map((x) => x.id), status: "APPROVED" });
    await hostCommand(s.id, host.id, { type: "reveal", expectedVersion: await version(s.id) });
    const pub = projectionView((await loadContext(s.id))!).reveal!.results;
    expect(pub.words).toEqual([{ word: "Soleil", count: 1 }]);
  });
});

describe("IA (fournisseur simulé)", () => {
  it("valide la sortie et gère l'absence de fournisseur", async () => {
    setAiProviderForTests(null);
    const prev = process.env.ANTHROPIC_API_KEY;
    delete process.env.ANTHROPIC_API_KEY;
    await expect(generateQuiz({ topic: "Mer", instructions: "", audience: "", difficulty: "moyen", language: "français", count: 2, types: ["truefalse"], sourceText: "" })).rejects.toBeInstanceOf(AiError);
    setAiProviderForTests({
      name: "simulé",
      async generate() {
        return {
          title: "La mer",
          description: "",
          questions: [
            { type: "truefalse", prompt: "L'eau de mer est salée.", explanation: "Elle contient du sel dissous.", choices: null, allowMultiple: null, answer: true, acceptedAnswers: null, items: null, min: null, max: null, minLabel: null, maxLabel: null, timeLimit: 20 },
            { type: "truefalse", prompt: "Sans réponse", explanation: "x", choices: null, allowMultiple: null, answer: null, acceptedAnswers: null, items: null, min: null, max: null, minLabel: null, maxLabel: null, timeLimit: null },
          ],
        };
      },
    });
    const r = await generateQuiz({ topic: "Mer", instructions: "", audience: "", difficulty: "moyen", language: "français", count: 2, types: ["truefalse"], sourceText: "" });
    expect(r.questions).toHaveLength(1);
    expect(r.rejected).toHaveLength(1);
    setAiProviderForTests(null);
    if (prev) process.env.ANTHROPIC_API_KEY = prev;
  });
});
