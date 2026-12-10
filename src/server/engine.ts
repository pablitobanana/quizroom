/**
 * Moteur de session en direct.
 *
 * Toutes les mutations d'une session passent par `withSessionLock`, qui ouvre une transaction
 * PostgreSQL et prend un verrou consultatif propre à la session (pg_advisory_xact_lock).
 * Les opérations concurrentes (entrées simultanées, réponses, commandes animateur, fin du chrono)
 * sont donc sérialisées, y compris entre plusieurs instances partageant la même base.
 * Les contraintes d'unicité (code actif, pseudo, réponse par manche) servent de seconde barrière.
 */
import { randomInt } from "node:crypto";
import { Prisma } from "@/generated/prisma/client";
import { lintQuiz, QuestionListSchema, type Question, type Issue } from "@/lib/quiz/schema";
import { coerceAnswer, scoreAnswer, AnswerError, type AnswerValue } from "@/lib/session/answers";
import { SessionSettingsSchema, leaderboardVisible, type SessionSettings } from "@/lib/session/settings";
import type { SessionContext, Phase } from "@/lib/session/views";
import type { AnswerRecord, Moderation } from "@/lib/session/results";
import { eligiblePlayers } from "@/lib/session/results";
import { prisma } from "./db";
import { env } from "./env";
import { connectedPlayers, live } from "./live-registry";
import { checkNickname } from "./nickname";
import { isAvatarId, randomAvatarId } from "@/lib/avatars";
import { hashToken, newRoomCode, newToken, normalizeRoomCode } from "./tokens";

type Tx = Prisma.TransactionClient;

/** Tolérance réseau après la fin du chrono (la date de réception reste celle du serveur). */
export const ANSWER_GRACE_MS = 400;

export type LiveErrorCode =
  | "not_found"
  | "forbidden"
  | "invalid_code"
  | "full"
  | "closed"
  | "nickname_taken"
  | "nickname_invalid"
  | "invalid_quiz"
  | "stale"
  | "bad_state"
  | "too_late"
  | "not_eligible"
  | "invalid_answer"
  | "kicked";

export class LiveError extends Error {
  constructor(
    public code: LiveErrorCode,
    message: string,
    public issues?: Issue[],
  ) {
    super(message);
  }
}

// ---------------------------------------------------------------------------
// Utilitaires
// ---------------------------------------------------------------------------

export async function withSessionLock<T>(sessionId: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return prisma.$transaction(
    async (tx) => {
      await tx.$queryRaw`SELECT 1 AS locked FROM (SELECT pg_advisory_xact_lock(hashtext(${sessionId}))) AS l`;
      return fn(tx);
    },
    { maxWait: 15_000, timeout: 20_000 },
  );
}

function shuffle<T>(list: T[]): T[] {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

function parseSettings(v: unknown): SessionSettings {
  return SessionSettingsSchema.parse(v);
}

function parseQuestions(v: unknown): Question[] {
  return QuestionListSchema.parse(v);
}

const isUniqueViolation = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";

// ---------------------------------------------------------------------------
// Création de session
// ---------------------------------------------------------------------------

export async function createSession(hostId: string, quizId: string, rawSettings: unknown) {
  const quiz = await prisma.quiz.findFirst({ where: { id: quizId, ownerId: hostId } });
  if (!quiz) throw new LiveError("not_found", "Questionnaire introuvable.");
  const parsed = QuestionListSchema.safeParse(quiz.questions);
  if (!parsed.success) throw new LiveError("invalid_quiz", "Le questionnaire contient des données invalides.");
  const issues = lintQuiz({ title: quiz.title, questions: parsed.data });
  if (issues.length) throw new LiveError("invalid_quiz", "Le questionnaire doit être corrigé avant le lancement.", issues);
  const settings = SessionSettingsSchema.parse(rawSettings ?? {});
  const questions = settings.shuffleQuestions ? shuffle(parsed.data) : parsed.data;

  for (let attempt = 0; attempt < 12; attempt++) {
    const code = newRoomCode();
    try {
      return await prisma.liveSession.create({
        data: {
          hostId,
          quizId: quiz.id,
          title: quiz.title,
          code,
          activeCode: code,
          settings: settings as unknown as Prisma.InputJsonValue,
          questions: questions as unknown as Prisma.InputJsonValue,
          projectionToken: newToken(),
        },
      });
    } catch (e) {
      if (!isUniqueViolation(e)) throw e;
    }
  }
  throw new Error("Impossible de générer un code de salle unique.");
}

// ---------------------------------------------------------------------------
// Contexte (lecture)
// ---------------------------------------------------------------------------

export async function loadContext(sessionId: string, db: Tx | typeof prisma = prisma): Promise<SessionContext | null> {
  const s = await db.liveSession.findUnique({ where: { id: sessionId } });
  if (!s) return null;
  const [rounds, players, answers] = await Promise.all([
    db.round.findMany({ where: { sessionId }, orderBy: { index: "asc" } }),
    db.player.findMany({ where: { sessionId }, orderBy: { joinedAt: "asc" } }),
    db.answer.findMany({ where: { round: { sessionId } }, include: { round: { select: { index: true } } } }),
  ]);
  return {
    session: {
      id: s.id,
      title: s.title,
      code: s.code,
      activeCode: s.activeCode,
      phase: s.phase as Phase,
      currentIndex: s.currentIndex,
      locked: s.locked,
      stateVersion: s.stateVersion,
      settings: parseSettings(s.settings),
      questions: parseQuestions(s.questions),
      projectionToken: s.projectionToken,
      createdAt: s.createdAt.getTime(),
      startedAt: s.startedAt?.getTime() ?? null,
      endedAt: s.endedAt?.getTime() ?? null,
    },
    rounds: rounds.map((r) => ({
      index: r.index,
      status: r.status,
      displayOrder: r.displayOrder as string[],
      durationMs: r.durationMs,
      openedAt: r.openedAt.getTime(),
      endsAt: r.endsAt.getTime(),
      closedAt: r.closedAt?.getTime() ?? null,
    })),
    players: players.map((p) => ({ id: p.id, nickname: p.nickname, avatar: p.avatar, status: p.status, firstRound: p.firstRound, joinedAt: p.joinedAt.getTime() })),
    answers: answers.map(
      (a): AnswerRecord => ({
        id: a.id,
        roundIndex: a.round.index,
        playerId: a.playerId,
        value: a.value as AnswerValue,
        receivedAt: a.receivedAt.getTime(),
        elapsedMs: a.elapsedMs,
        isCorrect: a.isCorrect,
        basePoints: a.basePoints,
        speedBonus: a.speedBonus,
        points: a.points,
        moderation: a.moderation as Moderation,
      }),
    ),
    connected: connectedPlayers(sessionId),
    now: Date.now(),
    baseUrl: env.appUrl,
  };
}

// ---------------------------------------------------------------------------
// Participants
// ---------------------------------------------------------------------------

export async function findSessionByCode(rawCode: string) {
  const code = normalizeRoomCode(rawCode);
  if (code.length < 4) return null;
  return prisma.liveSession.findUnique({ where: { activeCode: code }, select: { id: true, title: true, phase: true, locked: true, settings: true, code: true } });
}

export async function joinSession(rawCode: string, rawNickname: string, rawAvatar?: string): Promise<{ sessionId: string; playerId: string; token: string; nickname: string }> {
  const found = await findSessionByCode(rawCode);
  if (!found) throw new LiveError("invalid_code", "Code de salle inconnu. Vérifiez les caractères saisis.");
  const nick = checkNickname(rawNickname);
  if (!nick.ok) throw new LiveError("nickname_invalid", nick.message);

  const result = await withSessionLock(found.id, async (tx) => {
    const s = await tx.liveSession.findUnique({ where: { id: found.id } });
    if (!s || s.phase === "ENDED" || !s.activeCode) throw new LiveError("closed", "Cette session est terminée.");
    const settings = parseSettings(s.settings);
    if (s.locked) throw new LiveError("closed", "L'animateur a verrouillé les entrées.");
    if (s.phase !== "LOBBY" && !settings.lateJoin) throw new LiveError("closed", "La session a déjà commencé : les entrées sont fermées.");
    const active = await tx.player.count({ where: { sessionId: s.id, status: "ACTIVE" } });
    if (active >= settings.capacity) throw new LiveError("full", `La salle est pleine (${settings.capacity} participants maximum).`);
    const token = newToken();
    try {
      const p = await tx.player.create({
        data: {
          sessionId: s.id,
          nickname: nick.nickname,
          nicknameKey: nick.key,
          avatar: isAvatarId(rawAvatar) ? rawAvatar : randomAvatarId(),
          tokenHash: hashToken(token),
          firstRound: s.phase === "LOBBY" ? 0 : s.currentIndex + 1,
        },
      });
      return { sessionId: s.id, playerId: p.id, token, nickname: p.nickname };
    } catch (e) {
      if (isUniqueViolation(e)) throw new LiveError("nickname_taken", "Ce pseudo est déjà pris dans cette salle.");
      throw e;
    }
  }).catch((e) => {
    // Le pseudo pris peut aussi remonter à la validation de la transaction.
    if (isUniqueViolation(e)) throw new LiveError("nickname_taken", "Ce pseudo est déjà pris dans cette salle.");
    throw e;
  });
  live.notify(result.sessionId);
  return result;
}

export async function playerFromToken(sessionId: string, token: string | undefined | null) {
  if (!token || token.length > 100) return null;
  const p = await prisma.player.findUnique({ where: { tokenHash: hashToken(token) } });
  if (!p || p.sessionId !== sessionId) return null;
  return p;
}

export type SubmitResult = { status: "accepted" | "duplicate"; label?: string };

export async function submitAnswer(sessionId: string, playerId: string, roundIndex: number, raw: unknown): Promise<SubmitResult> {
  let shouldClose = false;
  const res = await withSessionLock(sessionId, async (tx): Promise<SubmitResult> => {
    const s = await tx.liveSession.findUnique({ where: { id: sessionId } });
    if (!s) throw new LiveError("not_found", "Session introuvable.");
    const player = await tx.player.findUnique({ where: { id: playerId } });
    if (!player || player.sessionId !== sessionId) throw new LiveError("forbidden", "Participant inconnu dans cette session.");
    if (player.status === "KICKED") throw new LiveError("kicked", "Vous avez été retiré de la session.");
    const round = await tx.round.findUnique({ where: { sessionId_index: { sessionId, index: roundIndex } } });
    if (round) {
      const existing = await tx.answer.findUnique({ where: { roundId_playerId: { roundId: round.id, playerId } } });
      if (existing) return { status: "duplicate" };
    }
    if (!round || s.phase !== "QUESTION_OPEN" || s.currentIndex !== roundIndex || round.status !== "OPEN")
      throw new LiveError("bad_state", "Cette question n'accepte plus de réponses.");
    if (player.firstRound > roundIndex) throw new LiveError("not_eligible", "Vous participerez à partir de la prochaine question.");
    const now = Date.now();
    if (now > round.endsAt.getTime() + ANSWER_GRACE_MS) {
      shouldClose = true;
      throw new LiveError("too_late", "Temps écoulé : réponse non prise en compte.");
    }
    const questions = parseQuestions(s.questions);
    const q = questions[roundIndex];
    if (!q) throw new LiveError("bad_state", "Question introuvable.");
    let value: AnswerValue;
    try {
      value = coerceAnswer(q, raw);
    } catch (e) {
      if (e instanceof AnswerError) throw new LiveError("invalid_answer", e.message);
      throw e;
    }
    const settings = parseSettings(s.settings);
    const elapsedMs = Math.max(0, now - round.openedAt.getTime());
    const score = scoreAnswer(q, value, {
      elapsedMs,
      durationMs: round.durationMs,
      speedBonus: settings.speedBonus,
      competitive: settings.mode === "quiz",
    });
    await tx.answer.create({
      data: {
        roundId: round.id,
        playerId,
        value: value as Prisma.InputJsonValue,
        receivedAt: new Date(now),
        elapsedMs,
        isCorrect: score.isCorrect,
        basePoints: score.basePoints,
        speedBonus: score.speedBonus,
        points: score.points,
        moderation: q.type === "wordcloud" || q.type === "open" ? "PENDING" : "NONE",
      },
    });
    // Tous les joueurs attendus ont répondu : la manche se clôt d'elle-même.
    const players = await tx.player.findMany({ where: { sessionId } });
    const eligible = eligiblePlayers(
      players.map((p) => ({ id: p.id, nickname: p.nickname, status: p.status, firstRound: p.firstRound, joinedAt: 0 })),
      roundIndex,
    );
    const answered = await tx.answer.count({ where: { roundId: round.id, playerId: { in: eligible.map((p) => p.id) } } });
    if (eligible.length > 0 && answered >= eligible.length) await closeRoundTx(tx, sessionId, s.stateVersion, round.id);
    return { status: "accepted" };
  }).catch((e) => {
    if (isUniqueViolation(e)) return { status: "duplicate" as const };
    throw e;
  });
  if (shouldClose) void autoClose(sessionId, roundIndex);
  live.notify(sessionId);
  return res;
}

// ---------------------------------------------------------------------------
// Commandes animateur
// ---------------------------------------------------------------------------

export type HostCommand =
  | { type: "start"; expectedVersion: number }
  | { type: "close"; expectedVersion: number }
  | { type: "reveal"; expectedVersion: number }
  | { type: "leaderboard"; expectedVersion: number }
  | { type: "next"; expectedVersion: number }
  | { type: "finish"; expectedVersion?: number }
  | { type: "kick"; playerId: string }
  | { type: "lock"; locked: boolean }
  | { type: "moderate"; answerIds: string[]; status: "APPROVED" | "REJECTED" | "PENDING" }
  | { type: "rotateProjection" };

async function closeRoundTx(tx: Tx, sessionId: string, version: number, roundId: string) {
  await tx.round.update({ where: { id: roundId }, data: { status: "CLOSED", closedAt: new Date() } });
  await tx.liveSession.update({ where: { id: sessionId }, data: { phase: "QUESTION_CLOSED", stateVersion: version + 1 } });
}

async function openRoundTx(tx: Tx, s: { id: string; stateVersion: number; settings: unknown; questions: unknown; startedAt: Date | null }, index: number) {
  const settings = parseSettings(s.settings);
  const q = parseQuestions(s.questions)[index];
  if (!q) throw new LiveError("bad_state", "Il n'y a plus de question.");
  const durationMs = (q.timeLimit ?? settings.defaultTimeLimit) * 1000;
  let order: string[] = [];
  if (q.type === "single" || q.type === "multiple" || q.type === "poll") order = q.choices.map((c) => c.id);
  if (q.type === "truefalse") order = ["true", "false"];
  if (q.type === "ordering") {
    const correct = q.items.map((i) => i.id);
    order = shuffle(correct);
    for (let i = 0; i < 10 && order.every((id, k) => id === correct[k]); i++) order = shuffle(correct);
  } else if (settings.shuffleChoices && q.type !== "truefalse") order = shuffle(order);
  const now = new Date();
  const players = await tx.player.count({ where: { sessionId: s.id, status: "ACTIVE", firstRound: { lte: index } } });
  const round = await tx.round.create({
    data: {
      sessionId: s.id,
      index,
      durationMs,
      displayOrder: order,
      openedAt: now,
      endsAt: new Date(now.getTime() + durationMs),
      expectedCount: players,
    },
  });
  await tx.liveSession.update({
    where: { id: s.id },
    data: { phase: "QUESTION_OPEN", currentIndex: index, stateVersion: s.stateVersion + 1, startedAt: s.startedAt ?? now },
  });
  return round;
}

async function endSessionTx(tx: Tx, s: { id: string; stateVersion: number; currentIndex: number; phase: string }) {
  if (s.currentIndex >= 0) {
    await tx.round.updateMany({ where: { sessionId: s.id, status: "OPEN" }, data: { status: "CLOSED", closedAt: new Date() } });
  }
  await tx.round.updateMany({ where: { sessionId: s.id, status: "CLOSED" }, data: { status: "REVEALED", revealedAt: new Date() } });
  await tx.liveSession.update({
    where: { id: s.id },
    data: { phase: "ENDED", activeCode: null, endedAt: new Date(), stateVersion: s.stateVersion + 1 },
  });
}

export async function assertHost(sessionId: string, hostId: string) {
  const s = await prisma.liveSession.findUnique({ where: { id: sessionId }, select: { hostId: true } });
  if (!s) throw new LiveError("not_found", "Session introuvable.");
  if (s.hostId !== hostId) throw new LiveError("forbidden", "Cette session appartient à un autre animateur.");
}

export async function hostCommand(sessionId: string, hostId: string, cmd: HostCommand): Promise<{ ok: true }> {
  let scheduled: { index: number; endsAt: Date } | null = null;
  let kicked: string | null = null;
  let rotated = false;
  await withSessionLock(sessionId, async (tx) => {
    const s = await tx.liveSession.findUnique({ where: { id: sessionId } });
    if (!s) throw new LiveError("not_found", "Session introuvable.");
    if (s.hostId !== hostId) throw new LiveError("forbidden", "Cette session appartient à un autre animateur.");
    if ("expectedVersion" in cmd && cmd.expectedVersion !== undefined && cmd.expectedVersion !== s.stateVersion)
      throw new LiveError("stale", "La session a déjà changé d'état : affichage actualisé.");
    const settings = parseSettings(s.settings);
    const total = parseQuestions(s.questions).length;
    const current = s.currentIndex >= 0 ? await tx.round.findUnique({ where: { sessionId_index: { sessionId, index: s.currentIndex } } }) : null;

    switch (cmd.type) {
      case "start": {
        if (s.phase !== "LOBBY") throw new LiveError("bad_state", "La session a déjà démarré.");
        const r = await openRoundTx(tx, s, 0);
        scheduled = { index: 0, endsAt: r.endsAt };
        return;
      }
      case "close": {
        if (s.phase !== "QUESTION_OPEN" || !current) throw new LiveError("bad_state", "Aucune question ouverte.");
        await closeRoundTx(tx, sessionId, s.stateVersion, current.id);
        return;
      }
      case "reveal": {
        if ((s.phase !== "QUESTION_OPEN" && s.phase !== "QUESTION_CLOSED") || !current) throw new LiveError("bad_state", "Rien à révéler.");
        await tx.round.update({
          where: { id: current.id },
          data: { status: "REVEALED", revealedAt: new Date(), closedAt: current.closedAt ?? new Date() },
        });
        await tx.liveSession.update({ where: { id: sessionId }, data: { phase: "REVEAL", stateVersion: s.stateVersion + 1 } });
        return;
      }
      case "leaderboard": {
        if (s.phase !== "REVEAL") throw new LiveError("bad_state", "Le classement s'affiche après les résultats.");
        if (!leaderboardVisible(settings, "round")) throw new LiveError("bad_state", "Le classement intermédiaire est désactivé.");
        await tx.liveSession.update({ where: { id: sessionId }, data: { phase: "LEADERBOARD", stateVersion: s.stateVersion + 1 } });
        return;
      }
      case "next": {
        if (s.phase !== "REVEAL" && s.phase !== "LEADERBOARD") throw new LiveError("bad_state", "Terminez la manche en cours avant de continuer.");
        if (s.currentIndex + 1 >= total) throw new LiveError("bad_state", "C'était la dernière question.");
        const r = await openRoundTx(tx, s, s.currentIndex + 1);
        scheduled = { index: s.currentIndex + 1, endsAt: r.endsAt };
        return;
      }
      case "finish": {
        if (s.phase === "ENDED") return; // idempotent
        await endSessionTx(tx, s);
        return;
      }
      case "kick": {
        const p = await tx.player.findUnique({ where: { id: cmd.playerId } });
        if (!p || p.sessionId !== sessionId) throw new LiveError("not_found", "Participant introuvable.");
        if (p.status !== "KICKED") await tx.player.update({ where: { id: p.id }, data: { status: "KICKED", kickedAt: new Date() } });
        kicked = p.id;
        return;
      }
      case "lock": {
        await tx.liveSession.update({ where: { id: sessionId }, data: { locked: cmd.locked } });
        return;
      }
      case "moderate": {
        const ids = cmd.answerIds.slice(0, 500);
        await tx.answer.updateMany({
          where: { id: { in: ids }, round: { sessionId }, moderation: { not: "NONE" } },
          data: { moderation: cmd.status },
        });
        return;
      }
      case "rotateProjection": {
        await tx.liveSession.update({ where: { id: sessionId }, data: { projectionToken: newToken() } });
        rotated = true;
        return;
      }
    }
  });
  if (scheduled) scheduleClose(sessionId, (scheduled as { index: number; endsAt: Date }).index, (scheduled as { index: number; endsAt: Date }).endsAt);
  if (cmd.type === "finish" || cmd.type === "close" || cmd.type === "reveal") clearTimer(sessionId);
  if (kicked) live.disconnect(sessionId, { playerId: kicked }, "kicked");
  if (rotated) live.disconnect(sessionId, { projection: true }, "revoked");
  live.notify(sessionId);
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Chrono : clôture automatique, y compris après redémarrage
// ---------------------------------------------------------------------------

function clearTimer(sessionId: string) {
  const t = live.timers.get(sessionId);
  if (t) clearTimeout(t);
  live.timers.delete(sessionId);
}

export function scheduleClose(sessionId: string, index: number, endsAt: Date) {
  clearTimer(sessionId);
  const delay = Math.max(0, endsAt.getTime() - Date.now() + 50);
  const t = setTimeout(() => {
    live.timers.delete(sessionId);
    void autoClose(sessionId, index).catch((e) => console.error("[live] clôture automatique impossible", sessionId, e?.message));
  }, delay);
  t.unref?.();
  live.timers.set(sessionId, t);
}

/** Clôt la manche `index` si elle est encore ouverte et que sa date de fin est passée. */
export async function autoClose(sessionId: string, index: number): Promise<boolean> {
  const closed = await withSessionLock(sessionId, async (tx) => {
    const s = await tx.liveSession.findUnique({ where: { id: sessionId } });
    if (!s || s.phase !== "QUESTION_OPEN" || s.currentIndex !== index) return false;
    const r = await tx.round.findUnique({ where: { sessionId_index: { sessionId, index } } });
    if (!r || r.status !== "OPEN") return false;
    if (Date.now() < r.endsAt.getTime()) {
      scheduleClose(sessionId, index, r.endsAt);
      return false;
    }
    await closeRoundTx(tx, sessionId, s.stateVersion, r.id);
    return true;
  });
  if (closed) live.notify(sessionId);
  return closed;
}

/** Au démarrage du processus : reprogramme (ou exécute) la clôture des manches ouvertes. */
export async function recoverOpenRounds(): Promise<number> {
  const open = await prisma.liveSession.findMany({ where: { phase: "QUESTION_OPEN" }, select: { id: true, currentIndex: true } });
  for (const s of open) {
    const r = await prisma.round.findUnique({ where: { sessionId_index: { sessionId: s.id, index: s.currentIndex } } });
    if (r) scheduleClose(s.id, r.index, r.endsAt);
  }
  return open.length;
}

/** Filet de sécurité : si un chrono a été manqué, la lecture d'un instantané déclenche la clôture. */
export function ensureExpiryHandled(ctx: SessionContext) {
  if (ctx.session.phase !== "QUESTION_OPEN") return;
  const r = ctx.rounds.find((x) => x.index === ctx.session.currentIndex);
  if (r && r.status === "OPEN" && ctx.now >= r.endsAt + 250 && !live.timers.has(ctx.session.id)) {
    void autoClose(ctx.session.id, r.index).catch(() => {});
  }
}

// ---------------------------------------------------------------------------
// Suppression
// ---------------------------------------------------------------------------

export async function deleteSession(sessionId: string, hostId: string) {
  await assertHost(sessionId, hostId);
  clearTimer(sessionId);
  live.disconnect(sessionId, { all: true }, "deleted");
  await prisma.liveSession.delete({ where: { id: sessionId } });
}
