import { z } from "zod";

export const SessionSettingsSchema = z.object({
  /** "quiz" : compétitif avec points et classement ; "interaction" : sans classement ni points. */
  mode: z.enum(["quiz", "interaction"]).default("quiz"),
  capacity: z.number().int().min(2).max(20).default(20),
  /** Durée par défaut d'une manche, en secondes. */
  defaultTimeLimit: z.number().int().min(5).max(300).default(20),
  /** Afficher l'énoncé et le libellé des choix sur les téléphones. */
  showOnPhones: z.boolean().default(true),
  /** Classement : après chaque manche, uniquement à la fin, ou jamais. */
  leaderboard: z.enum(["each", "end", "never"]).default("each"),
  shuffleQuestions: z.boolean().default(false),
  shuffleChoices: z.boolean().default(false),
  /** Arrivées après le démarrage : les nouveaux joueurs entrent à la manche suivante. */
  lateJoin: z.boolean().default(false),
  speedBonus: z.boolean().default(true),
});
export type SessionSettings = z.infer<typeof SessionSettingsSchema>;

export const DEFAULT_SETTINGS: SessionSettings = SessionSettingsSchema.parse({});

/** Le classement est-il visible du public (projection, joueurs) à ce stade ? */
export function leaderboardVisible(s: SessionSettings, stage: "round" | "final"): boolean {
  if (s.mode !== "quiz" || s.leaderboard === "never") return false;
  if (stage === "round") return s.leaderboard === "each";
  return true;
}
