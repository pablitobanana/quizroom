import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";

const g = globalThis as unknown as { __quizroomPrisma?: PrismaClient };

function create() {
  // Aucune connexion n'est ouverte avant la première requête : le build (`next build`) n'a pas besoin de base.
  // L'absence de DATABASE_URL est signalée au démarrage du serveur (server.ts).
  const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL ?? "" });
  return new PrismaClient({ adapter, log: ["warn"] });
}

/** Client Prisma partagé par Next.js et le serveur Socket.IO (même processus). */
export const prisma: PrismaClient = g.__quizroomPrisma ?? (g.__quizroomPrisma = create());
