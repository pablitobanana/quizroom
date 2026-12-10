/**
 * État en mémoire du processus temps réel, partagé via globalThis entre le serveur
 * Socket.IO (server.ts) et les route handlers Next.js qui vivent dans le même processus
 * mais dans des graphes de modules distincts.
 */
type Registry = {
  /** Diffuse les instantanés d'une session à tous ses clients connectés. */
  notify: (sessionId: string) => void;
  /** Coupe les sockets d'un joueur exclu / d'une projection révoquée / d'une session supprimée. */
  disconnect: (sessionId: string, target: { playerId?: string; projection?: boolean; all?: boolean }, reason: string) => void;
  timers: Map<string, ReturnType<typeof setTimeout>>;
  presence: Map<string, Map<string, number>>;
};

const g = globalThis as unknown as { __quizroomLive?: Registry };

export const live: Registry =
  g.__quizroomLive ??
  (g.__quizroomLive = {
    notify: () => {},
    disconnect: () => {},
    timers: new Map(),
    presence: new Map(),
  });

export function connectedPlayers(sessionId: string): Set<string> {
  const m = live.presence.get(sessionId);
  return new Set(m ? [...m.entries()].filter(([, n]) => n > 0).map(([id]) => id) : []);
}

export function markPresence(sessionId: string, playerId: string, delta: 1 | -1) {
  let m = live.presence.get(sessionId);
  if (!m) live.presence.set(sessionId, (m = new Map()));
  const n = Math.max(0, (m.get(playerId) ?? 0) + delta);
  if (n === 0) m.delete(playerId);
  else m.set(playerId, n);
}
