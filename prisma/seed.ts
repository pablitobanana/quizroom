/**
 * Données de démonstration : un compte animateur et deux questionnaires en français.
 *   npm run db:seed
 * Idempotent : le compte et les questionnaires de démonstration sont recréés à l'identique.
 */
import "dotenv/config";
import { auth } from "../src/server/auth";
import { prisma } from "../src/server/db";
import { giveStarterQuizzes } from "../src/server/demo-quizzes";

export const DEMO_EMAIL = "demo@quizroom.local";
export const DEMO_PASSWORD = "quizroom-demo";

export async function seed() {
  let user = await prisma.user.findUnique({ where: { email: DEMO_EMAIL } });
  if (!user) {
    await auth.api.signUpEmail({ body: { email: DEMO_EMAIL, password: DEMO_PASSWORD, name: "Animateur démo" } });
    user = await prisma.user.findUniqueOrThrow({ where: { email: DEMO_EMAIL } });
  }
  await giveStarterQuizzes(user.id);
  return user;
}
const isMain = process.argv[1]?.replace(/\\/g, "/").endsWith("prisma/seed.ts");
if (isMain) {
  seed()
    .then(() => {
      console.info(`Données de démonstration prêtes. Connexion : ${DEMO_EMAIL} / ${DEMO_PASSWORD}`);
      return prisma.$disconnect();
    })
    .catch(async (e) => {
      console.error(e);
      await prisma.$disconnect();
      process.exit(1);
    });
}
