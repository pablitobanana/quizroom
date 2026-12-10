import { execSync } from "node:child_process";

export default function setup() {
  const url = process.env.TEST_DATABASE_URL ?? "postgresql://postgres:postgres@localhost:5432/quizroom_test?schema=public";
  const env = { ...process.env, DATABASE_URL: url };
  execSync("node scripts/ensure-db.mjs", { stdio: "pipe", env });
  execSync("npx prisma migrate deploy", { stdio: "pipe", env });
}
