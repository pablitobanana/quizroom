/**
 * Point d'entrée unique : Next.js (pages + API) et Socket.IO dans le même processus Node.js.
 *   Développement : npm run dev      (tsx server.ts)
 *   Production    : npm run build && npm start (node dist/server.js)
 */
import "dotenv/config";
import { createServer } from "node:http";
import next from "next";
import { attachRealtime } from "@/server/realtime";
import { recoverOpenRounds } from "@/server/engine";

const dev = process.env.NODE_ENV !== "production";
const port = Number(process.env.PORT ?? 3000);
const hostname = process.env.HOST ?? "0.0.0.0";

async function main() {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL n'est pas défini (voir .env.example).");
  if (!process.env.BETTER_AUTH_SECRET || process.env.BETTER_AUTH_SECRET.length < 32) {
    if (!dev) throw new Error("BETTER_AUTH_SECRET doit contenir au moins 32 caractères en production.");
    console.warn("[quizroom] BETTER_AUTH_SECRET absent ou court : à définir avant la mise en production.");
  }
  const app = next({ dev, hostname, port });
  const handle = app.getRequestHandler();
  await app.prepare();

  const httpServer = createServer((req, res) => {
    // Adresse IP du client, utilisée pour la limitation de débit (écrase toute valeur cliente).
    // Derrière un reverse proxy de confiance (TRUST_PROXY=1, ex. Render), elle vient de X-Forwarded-For.
    const fwd = process.env.TRUST_PROXY === "1" ? String(req.headers["x-forwarded-for"] ?? "").split(",")[0]?.trim() : "";
    req.headers["x-quizroom-ip"] = fwd || req.socket.remoteAddress || "unknown";
    void handle(req, res);
  });
  attachRealtime(httpServer);

  const recovered = await recoverOpenRounds();
  if (recovered) console.info(`[quizroom] ${recovered} manche(s) ouverte(s) reprise(s) après redémarrage.`);

  httpServer.listen(port, hostname, () => {
    console.info(`[quizroom] prêt sur http://${hostname === "0.0.0.0" ? "localhost" : hostname}:${port} (${dev ? "développement" : "production"})`);
  });

  const shutdown = () => {
    console.info("[quizroom] arrêt…");
    httpServer.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 3000).unref();
  };
  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
