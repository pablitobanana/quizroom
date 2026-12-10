import { defineConfig, devices } from "@playwright/test";

/**
 * Tests de bout en bout sur le serveur de PRODUCTION (`npm run build` au préalable).
 * Base dédiée `quizroom_e2e` (créée, migrée et peuplée avec les données de démonstration au démarrage).
 */
const PORT = Number(process.env.E2E_PORT ?? 3100);
const DATABASE_URL = process.env.E2E_DATABASE_URL ?? "postgresql://postgres:postgres@localhost:5432/quizroom_e2e?schema=public";
const baseURL = `http://localhost:${PORT}`;

export default defineConfig({
  testDir: "tests/e2e",
  timeout: 90_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [["list"]],
  use: { baseURL, trace: "off", locale: "fr-FR", ...devices["Desktop Chrome"] },
  webServer: {
    command: "node scripts/ensure-db.mjs && npx prisma migrate deploy && npx tsx prisma/seed.ts && node dist/server.js",
    url: baseURL,
    timeout: 120_000,
    reuseExistingServer: false,
    stdout: "pipe",
    env: {
      NODE_ENV: "production",
      PORT: String(PORT),
      DATABASE_URL,
      APP_URL: baseURL,
      BETTER_AUTH_SECRET: "e2e-secret-e2e-secret-e2e-secret-0123456789",
      DEMO_MODE: "1",
      QUIZROOM_DISABLE_RATE_LIMIT: "1",
      ANTHROPIC_API_KEY: "",
    },
  },
});
