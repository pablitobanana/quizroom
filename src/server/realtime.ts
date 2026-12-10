/**
 * Couche temps réel (Socket.IO). Chaque client reçoit un instantané filtré pour son rôle
 * à chaque changement d'état ; les commandes passent toutes par le moteur (engine.ts).
 */
import type { Server as HttpServer, IncomingMessage } from "node:http";
import { timingSafeEqual } from "node:crypto";
import { Server, type Socket } from "socket.io";
import { z } from "zod";
import { fromNodeHeaders } from "better-auth/node";
import { hostView, playerView, projectionView, type PlayerView } from "@/lib/session/views";
import { auth } from "./auth";
import { prisma } from "./db";
import { env } from "./env";
import { ensureExpiryHandled, hostCommand, LiveError, loadContext, playerFromToken, submitAnswer, type HostCommand } from "./engine";
import { live, markPresence } from "./live-registry";
import { clientIp, rateLimit } from "./ratelimit";
import { PLAYER_COOKIE_PREFIX } from "@/lib/session/constants";

type Role = "host" | "player" | "projection";
type SocketData = { role: Role; sessionId: string; playerId?: string; hostId?: string };
type Events = Record<string, (...args: any[]) => void>; // eslint-disable-line @typescript-eslint/no-explicit-any
type LiveSocket = Socket<Events, Events, Events, SocketData>;

const HandshakeSchema = z.object({
  role: z.enum(["host", "player", "projection"]),
  sessionId: z.string().min(1).max(40),
  key: z.string().max(100).optional(),
});

const CommandSchema: z.ZodType<HostCommand> = z.discriminatedUnion("type", [
  z.object({ type: z.literal("start"), expectedVersion: z.number().int() }),
  z.object({ type: z.literal("close"), expectedVersion: z.number().int() }),
  z.object({ type: z.literal("reveal"), expectedVersion: z.number().int() }),
  z.object({ type: z.literal("leaderboard"), expectedVersion: z.number().int() }),
  z.object({ type: z.literal("next"), expectedVersion: z.number().int() }),
  z.object({ type: z.literal("finish"), expectedVersion: z.number().int().optional() }),
  z.object({ type: z.literal("kick"), playerId: z.string().max(40) }),
  z.object({ type: z.literal("lock"), locked: z.boolean() }),
  z.object({ type: z.literal("moderate"), answerIds: z.array(z.string().max(40)).max(500), status: z.enum(["APPROVED", "REJECTED", "PENDING"]) }),
  z.object({ type: z.literal("rotateProjection") }),
]);

const AnswerSchema = z.object({ roundIndex: z.number().int().min(0).max(1000), value: z.unknown() });

export type Ack = { ok: true; status?: string } | { ok: false; code: string; message: string };

const rooms = {
  host: (id: string) => `s:${id}:host`,
  proj: (id: string) => `s:${id}:proj`,
  play: (id: string) => `s:${id}:play`,
  player: (id: string) => `p:${id}`,
};

function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of (header ?? "").split(";")) {
    const i = part.indexOf("=");
    if (i < 0) continue;
    const k = part.slice(0, i).trim();
    try {
      out[k] = decodeURIComponent(part.slice(i + 1).trim());
    } catch {
      /* cookie illisible ignoré */
    }
  }
  return out;
}

function safeEqual(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export function originAllowed(req: IncomingMessage): boolean {
  const origin = req.headers.origin;
  if (!origin) return true; // clients non navigateurs : aucun cookie tiers à protéger
  try {
    const o = new URL(origin);
    if (env.trustedOrigins.includes(o.origin)) return true;
    return o.host === req.headers.host;
  } catch {
    return false;
  }
}

function toAck(e: unknown): Ack {
  if (e instanceof LiveError) return { ok: false, code: e.code, message: e.message };
  console.error("[live] erreur inattendue", (e as Error)?.message);
  return { ok: false, code: "server_error", message: "Erreur du serveur. Réessayez." };
}

export function attachRealtime(httpServer: HttpServer): Server {
  const io = new Server(httpServer, {
    path: "/socket.io",
    serveClient: false,
    maxHttpBufferSize: 32 * 1024,
    allowRequest: (req, cb) => cb(null, originAllowed(req)),
    connectionStateRecovery: undefined,
  });

  const pending = new Map<string, ReturnType<typeof setTimeout>>();

  async function broadcast(sessionId: string) {
    const ctx = await loadContext(sessionId);
    if (!ctx) return;
    ensureExpiryHandled(ctx);
    io.to(rooms.host(sessionId)).emit("snapshot", hostView(ctx, env.appUrl));
    io.to(rooms.proj(sessionId)).emit("snapshot", projectionView(ctx));
    const sockets = await io.in(rooms.play(sessionId)).fetchSockets();
    const cache = new Map<string, PlayerView | null>();
    for (const s of sockets) {
      const pid = (s.data as SocketData).playerId;
      if (!pid) continue;
      if (!cache.has(pid)) cache.set(pid, playerView(ctx, pid));
      const view = cache.get(pid);
      if (view) s.emit("snapshot", view);
    }
  }

  live.notify = (sessionId: string) => {
    if (pending.has(sessionId)) return;
    pending.set(
      sessionId,
      setTimeout(() => {
        pending.delete(sessionId);
        broadcast(sessionId).catch((e) => console.error("[live] diffusion impossible", sessionId, e?.message));
      }, 40),
    );
  };

  live.disconnect = (sessionId, target, reason) => {
    const targets = target.all
      ? [rooms.host(sessionId), rooms.proj(sessionId), rooms.play(sessionId)]
      : target.projection
        ? [rooms.proj(sessionId)]
        : target.playerId
          ? [rooms.player(target.playerId)]
          : [];
    for (const r of targets) {
      io.to(r).emit("access_ended", { reason });
      setTimeout(() => io.in(r).disconnectSockets(true), 100);
    }
  };

  io.use(async (raw, next) => {
    const socket = raw as LiveSocket;
    try {
      const parsed = HandshakeSchema.safeParse(socket.handshake.auth);
      if (!parsed.success) return next(new Error("bad_request"));
      const { role, sessionId, key } = parsed.data;
      const ip = clientIp(socket.request.headers, socket.handshake.address);
      if (!rateLimit(`ws:${ip}`, 120, 60_000).ok) return next(new Error("rate_limited"));
      const session = await prisma.liveSession.findUnique({ where: { id: sessionId }, select: { id: true, hostId: true, projectionToken: true } });
      if (!session) return next(new Error("not_found"));

      if (role === "host") {
        const s = await auth.api.getSession({ headers: fromNodeHeaders(socket.request.headers) });
        if (!s) return next(new Error("unauthorized"));
        if (s.user.id !== session.hostId) return next(new Error("forbidden"));
        socket.data = { role, sessionId, hostId: s.user.id };
      } else if (role === "projection") {
        if (!key || !safeEqual(key, session.projectionToken)) return next(new Error("projection_revoked"));
        socket.data = { role, sessionId };
      } else {
        const token = parseCookies(socket.request.headers.cookie)[`${PLAYER_COOKIE_PREFIX}${sessionId}`];
        const player = await playerFromToken(sessionId, token);
        if (!player) return next(new Error("no_player"));
        if (player.status === "KICKED") return next(new Error("kicked"));
        socket.data = { role, sessionId, playerId: player.id };
      }
      next();
    } catch (e) {
      console.error("[live] handshake", (e as Error)?.message);
      next(new Error("server_error"));
    }
  });

  io.on("connection", (raw) => {
    const socket = raw as LiveSocket;
    const { role, sessionId, playerId, hostId } = socket.data;
    if (role === "host") void socket.join(rooms.host(sessionId));
    if (role === "projection") void socket.join(rooms.proj(sessionId));
    if (role === "player" && playerId) {
      void socket.join([rooms.play(sessionId), rooms.player(playerId)]);
      markPresence(sessionId, playerId, 1);
    }

    const sendSnapshot = async () => {
      const ctx = await loadContext(sessionId);
      if (!ctx) return;
      ensureExpiryHandled(ctx);
      const view = role === "host" ? hostView(ctx, env.appUrl) : role === "projection" ? projectionView(ctx) : playerView(ctx, playerId!);
      socket.emit("snapshot", view);
    };
    void sendSnapshot().catch(() => {});
    if (role === "player") live.notify(sessionId);

    socket.on("sync", () => void sendSnapshot().catch(() => {}));
    socket.on("time", ((ack: unknown) => typeof ack === "function" && (ack as (n: number) => void)(Date.now())));

    socket.on("answer", (async (payload: unknown, ack: unknown) => {
      const reply = typeof ack === "function" ? (ack as (a: Ack) => void) : () => {};
      if (role !== "player" || !playerId) return reply({ ok: false, code: "forbidden", message: "Action réservée aux participants." });
      if (!rateLimit(`answer:${playerId}`, 20, 10_000).ok) return reply({ ok: false, code: "rate_limited", message: "Trop de tentatives, patientez." });
      const p = AnswerSchema.safeParse(payload);
      if (!p.success) return reply({ ok: false, code: "invalid_answer", message: "Réponse illisible." });
      try {
        const r = await submitAnswer(sessionId, playerId, p.data.roundIndex, p.data.value);
        reply({ ok: true, status: r.status });
      } catch (e) {
        reply(toAck(e));
        void sendSnapshot().catch(() => {});
      }
    }));

    socket.on("command", (async (payload: unknown, ack: unknown) => {
      const reply = typeof ack === "function" ? (ack as (a: Ack) => void) : () => {};
      if (role !== "host" || !hostId) return reply({ ok: false, code: "forbidden", message: "Action réservée à l'animateur." });
      if (!rateLimit(`cmd:${hostId}`, 60, 10_000).ok) return reply({ ok: false, code: "rate_limited", message: "Trop de commandes, patientez." });
      const p = CommandSchema.safeParse(payload);
      if (!p.success) return reply({ ok: false, code: "bad_request", message: "Commande invalide." });
      try {
        await hostCommand(sessionId, hostId, p.data);
        reply({ ok: true });
      } catch (e) {
        reply(toAck(e));
        void sendSnapshot().catch(() => {});
      }
    }));

    socket.on("disconnect", () => {
      if (role === "player" && playerId) {
        markPresence(sessionId, playerId, -1);
        live.notify(sessionId);
      }
    });
  });

  return io;
}
