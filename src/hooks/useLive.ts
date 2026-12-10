"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { io, type Socket } from "socket.io-client";

export type Ack = { ok: true; status?: string } | { ok: false; code: string; message: string };
export type LiveStatus = "connecting" | "connected" | "reconnecting" | "failed";

/**
 * Connexion temps réel pour un rôle donné. Le serveur pousse un instantané complet
 * (filtré pour le rôle) à chaque changement ; à la reconnexion, l'instantané est renvoyé.
 */
export function useLive<V extends { serverNow: number }>(opts: { role: "host" | "player" | "projection"; sessionId: string; projectionKey?: string }) {
  const [view, setView] = useState<V | null>(null);
  const [status, setStatus] = useState<LiveStatus>("connecting");
  const [error, setError] = useState<string | null>(null);
  const [ended, setEnded] = useState<string | null>(null);
  const [offset, setOffset] = useState(0);
  const socketRef = useRef<Socket | null>(null);

  useEffect(() => {
    const socket = io({
      path: "/socket.io",
      auth: { role: opts.role, sessionId: opts.sessionId, key: opts.projectionKey },
      transports: ["websocket", "polling"],
      reconnectionDelay: 500,
      reconnectionDelayMax: 4000,
    });
    socketRef.current = socket;

    const syncClock = () => {
      const t0 = Date.now();
      socket.timeout(4000).emit("time", (err: unknown, serverTime: number) => {
        if (err || typeof serverTime !== "number") return;
        const rtt = Date.now() - t0;
        setOffset(serverTime + rtt / 2 - Date.now());
      });
    };

    socket.on("connect", () => {
      setStatus("connected");
      setError(null);
      syncClock();
    });
    socket.on("disconnect", (reason) => {
      if (reason === "io client disconnect") return;
      setStatus("reconnecting");
    });
    socket.on("connect_error", (err) => {
      const code = err.message;
      const fatal = ["kicked", "no_player", "projection_revoked", "unauthorized", "forbidden", "not_found", "bad_request"];
      if (fatal.includes(code)) {
        setError(code);
        setStatus("failed");
        socket.disconnect();
      } else {
        setStatus("reconnecting");
      }
    });
    socket.on("snapshot", (v: V) => setView(v));
    socket.on("access_ended", (p: { reason: string }) => {
      setEnded(p?.reason ?? "ended");
      setStatus("failed");
    });
    const iv = setInterval(syncClock, 30_000);
    return () => {
      clearInterval(iv);
      socket.removeAllListeners();
      socket.disconnect();
    };
  }, [opts.role, opts.sessionId, opts.projectionKey]);

  const emit = useCallback(async (event: string, payload: unknown, retries = 1): Promise<Ack> => {
    const s = socketRef.current;
    if (!s) return { ok: false, code: "offline", message: "Connexion indisponible." };
    for (let attempt = 0; attempt <= retries; attempt++) {
      try {
        const ack = (await s.timeout(6000).emitWithAck(event, payload)) as Ack;
        return ack;
      } catch {
        // Accusé perdu : le serveur est idempotent, on peut renvoyer.
      }
    }
    return { ok: false, code: "timeout", message: "Pas de réponse du serveur. Vérifiez votre connexion." };
  }, []);

  const resync = useCallback(() => socketRef.current?.emit("sync"), []);

  return { view, status, error, ended, offset, emit, resync };
}

/** Temps restant (ms) d'après l'horloge serveur. */
export function useRemaining(endsAt: number | null | undefined, offset: number, active: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active || !endsAt) return;
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0);
    const iv = setInterval(tick, 200);
    return () => {
      clearTimeout(first);
      clearInterval(iv);
    };
  }, [active, endsAt]);
  if (!endsAt) return 0;
  return Math.max(0, endsAt - (now + offset));
}
