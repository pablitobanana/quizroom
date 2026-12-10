/**
 * Validation des réponses et correction (fonctions pures, partagées et testées).
 */
import { z } from "zod";
import { LIMITS, type Question } from "@/lib/quiz/schema";

export const AnswerValueSchema = z.union([
  z.object({ choiceId: z.string().max(40) }),
  z.object({ choiceIds: z.array(z.string().max(40)).max(8) }),
  z.object({ text: z.string().max(LIMITS.openAnswer) }),
  z.object({ value: z.number().int().min(0).max(10) }),
  z.object({ words: z.array(z.string().max(LIMITS.wordcloudEntry)).max(3) }),
  z.object({ order: z.array(z.string().max(40)).max(6) }),
]);
export type AnswerValue = z.infer<typeof AnswerValueSchema>;

export class AnswerError extends Error {}

const collapse = (s: string) => s.replace(/\s+/g, " ").trim();

/** Normalise une réponse texte : espaces superflus, casse et, au besoin, accents. */
export function normalizeText(s: string, accentSensitive = false): string {
  let out = collapse(s).toLocaleLowerCase("fr");
  if (!accentSensitive) out = out.normalize("NFD").replace(/[̀-ͯ]/g, "");
  // Ponctuation finale ignorée (« Paris. » == « paris »)
  return out.replace(/[.!?;:,]+$/u, "").trim();
}

/**
 * Vérifie qu'une valeur reçue correspond au type de la question et la normalise.
 * Lève AnswerError avec un message lisible si la réponse est invalide.
 */
export function coerceAnswer(q: Question, raw: unknown): AnswerValue {
  const parsed = AnswerValueSchema.safeParse(raw);
  if (!parsed.success) throw new AnswerError("Réponse illisible.");
  const v = parsed.data as Record<string, unknown>;
  const ids = (list: { id: string }[]) => new Set(list.map((c) => c.id));

  switch (q.type) {
    case "single":
    case "truefalse": {
      const valid = q.type === "truefalse" ? new Set(["true", "false"]) : ids(q.choices);
      if (typeof v.choiceId !== "string" || !valid.has(v.choiceId)) throw new AnswerError("Choix inconnu.");
      return { choiceId: v.choiceId };
    }
    case "multiple":
    case "poll": {
      const list = v.choiceIds;
      if (!Array.isArray(list) || list.length === 0) throw new AnswerError("Sélectionnez au moins un choix.");
      const valid = ids(q.choices);
      const unique = [...new Set(list as string[])];
      if (unique.some((c) => !valid.has(c))) throw new AnswerError("Choix inconnu.");
      if (q.type === "poll" && !q.allowMultiple && unique.length !== 1) throw new AnswerError("Un seul choix possible.");
      return { choiceIds: unique };
    }
    case "shorttext":
    case "open": {
      if (typeof v.text !== "string") throw new AnswerError("Réponse attendue sous forme de texte.");
      const t = collapse(v.text);
      if (!t) throw new AnswerError("La réponse est vide.");
      if (q.type === "shorttext" && t.length > LIMITS.acceptedAnswer) throw new AnswerError("Réponse trop longue.");
      return { text: t };
    }
    case "scale": {
      if (typeof v.value !== "number" || v.value < q.min || v.value > q.max) throw new AnswerError("Valeur hors de l'échelle.");
      return { value: v.value };
    }
    case "wordcloud": {
      if (!Array.isArray(v.words)) throw new AnswerError("Mots attendus.");
      const words = [...new Set((v.words as string[]).map(collapse).filter(Boolean))];
      if (words.length === 0) throw new AnswerError("Saisissez au moins un mot.");
      if (words.length > q.maxEntries) throw new AnswerError(`${q.maxEntries} contribution(s) maximum.`);
      return { words };
    }
    case "ordering": {
      const order = v.order as string[] | undefined;
      const valid = q.items.map((i) => i.id);
      if (!Array.isArray(order) || order.length !== valid.length || new Set(order).size !== order.length || order.some((o) => !valid.includes(o)))
        throw new AnswerError("Ordre incomplet.");
      return { order };
    }
  }
}

/** Correction : true/false pour les questions corrigées, null sinon. */
export function isAnswerCorrect(q: Question, value: AnswerValue): boolean | null {
  const v = value as Record<string, unknown>;
  switch (q.type) {
    case "single":
      return q.choices.some((c) => c.correct && c.id === v.choiceId);
    case "truefalse":
      return (v.choiceId === "true") === q.answer;
    case "multiple": {
      const expected = new Set(q.choices.filter((c) => c.correct).map((c) => c.id));
      const given = new Set((v.choiceIds as string[]) ?? []);
      return expected.size === given.size && [...expected].every((id) => given.has(id));
    }
    case "shorttext": {
      const given = normalizeText(String(v.text ?? ""), q.accentSensitive);
      return q.acceptedAnswers.some((a) => a.trim() && normalizeText(a, q.accentSensitive) === given);
    }
    case "ordering": {
      const order = (v.order as string[]) ?? [];
      return order.length === q.items.length && q.items.every((it, i) => order[i] === it.id);
    }
    default:
      return null;
  }
}

export const MAX_POINTS = 1000;
/** Part du score réservée au bonus de rapidité quand il est activé. */
export const SPEED_SHARE = 0.3;

export type Score = { isCorrect: boolean | null; basePoints: number; speedBonus: number; points: number };

/**
 * Barème par défaut : bonne réponse = 700 pts + bonus jusqu'à 300 pts proportionnel au temps restant
 * (ou 1 000 pts si le bonus est désactivé), multiplié par le barème de la question.
 */
export function scoreAnswer(
  q: Question,
  value: AnswerValue,
  opts: { elapsedMs: number; durationMs: number; speedBonus: boolean; competitive: boolean },
): Score {
  const isCorrect = isAnswerCorrect(q, value);
  const multiplier = "points" in q ? q.points : 0;
  if (!isCorrect || !opts.competitive || multiplier === 0) return { isCorrect, basePoints: 0, speedBonus: 0, points: 0 };
  const max = MAX_POINTS * multiplier;
  if (!opts.speedBonus) return { isCorrect, basePoints: max, speedBonus: 0, points: max };
  const base = Math.round(max * (1 - SPEED_SHARE));
  const remaining = Math.max(0, opts.durationMs - Math.max(0, opts.elapsedMs));
  const ratio = opts.durationMs > 0 ? Math.min(1, remaining / opts.durationMs) : 0;
  const bonus = Math.round(max * SPEED_SHARE * ratio);
  return { isCorrect, basePoints: base, speedBonus: bonus, points: base + bonus };
}

/** Texte lisible d'une réponse (rapports, CSV). */
export function describeAnswer(q: Question, value: AnswerValue | null | undefined): string {
  if (!value) return "";
  const v = value as Record<string, unknown>;
  const label = (id: string) => {
    if (q.type === "truefalse") return id === "true" ? "Vrai" : "Faux";
    const list = q.type === "single" || q.type === "multiple" || q.type === "poll" ? q.choices : q.type === "ordering" ? q.items : [];
    return list.find((c) => c.id === id)?.text ?? id;
  };
  if (typeof v.choiceId === "string") return label(v.choiceId);
  if (Array.isArray(v.choiceIds)) return (v.choiceIds as string[]).map(label).join(" | ");
  if (Array.isArray(v.order)) return (v.order as string[]).map(label).join(" > ");
  if (Array.isArray(v.words)) return (v.words as string[]).join(" | ");
  if (typeof v.text === "string") return v.text;
  if (typeof v.value === "number") return String(v.value);
  return "";
}

/** Bonne réponse lisible. */
export function describeCorrect(q: Question): string {
  switch (q.type) {
    case "single":
    case "multiple":
      return q.choices.filter((c) => c.correct).map((c) => c.text).join(" | ");
    case "truefalse":
      return q.answer ? "Vrai" : "Faux";
    case "shorttext":
      return q.acceptedAnswers.filter((a) => a.trim()).join(" | ");
    case "ordering":
      return q.items.map((i) => i.text).join(" > ");
    default:
      return "";
  }
}
