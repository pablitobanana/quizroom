/**
 * Modèle de questions partagé entre l'éditeur, l'import JSON, l'IA et le moteur de session.
 *
 * Deux niveaux de validation :
 *  - `QuestionSchema` : structure (types, longueurs maximales). Un brouillon peut être incomplet.
 *  - `lintQuestion` : règles métier exigées avant le lancement (énoncé, bonne réponse, etc.).
 */
import { z } from "zod";

export const LIMITS = {
  title: 150,
  description: 1000,
  prompt: 300,
  explanation: 500,
  choice: 120,
  imageUrl: 2048,
  acceptedAnswer: 80,
  scaleLabel: 40,
  wordcloudEntry: 30,
  openAnswer: 280,
  questions: 100,
  nickname: 24,
} as const;

export const QUESTION_TYPES = [
  "single",
  "multiple",
  "truefalse",
  "shorttext",
  "poll",
  "scale",
  "wordcloud",
  "open",
  "ordering",
] as const;
export type QuestionType = (typeof QUESTION_TYPES)[number];

export const QUESTION_TYPE_LABELS: Record<QuestionType, string> = {
  single: "QCM — choix unique",
  multiple: "QCM — choix multiples",
  truefalse: "Vrai ou faux",
  shorttext: "Texte court",
  poll: "Sondage",
  scale: "Échelle",
  wordcloud: "Nuage de mots",
  open: "Réponse ouverte",
  ordering: "Remise en ordre",
};

/** Types corrigés (pouvant rapporter des points). */
export const SCORED_TYPES: ReadonlySet<QuestionType> = new Set(["single", "multiple", "truefalse", "shorttext", "ordering"]);
export const isScoredType = (t: QuestionType) => SCORED_TYPES.has(t);

const id = z.string().trim().min(1).max(40);
const text = (max: number) => z.string().max(max);

/** URL d'image : https uniquement, jamais récupérée par le serveur (affichage direct par le navigateur). */
export const ImageUrlSchema = z
  .string()
  .trim()
  .max(LIMITS.imageUrl)
  .refine((v) => v === "" || isSafeImageUrl(v), { message: "L'image doit être une URL https valide." });

export function isSafeImageUrl(v: string): boolean {
  try {
    const u = new URL(v);
    return u.protocol === "https:" && !u.username && !u.password && u.hostname.includes(".");
  } catch {
    return false;
  }
}

const base = {
  id,
  prompt: text(LIMITS.prompt),
  imageUrl: ImageUrlSchema.default(""),
  /** Durée en secondes ; null = durée par défaut de la session. */
  timeLimit: z.number().int().min(5).max(300).nullable().default(null),
  explanation: text(LIMITS.explanation).default(""),
};

/** Barème : multiplicateur de points (0 = sans points, 1 = standard, 2 = double). */
const pointsField = z.union([z.literal(0), z.literal(1), z.literal(2)]).default(1);

const ChoiceSchema = z.object({ id, text: text(LIMITS.choice), correct: z.boolean().default(false) });
const PlainChoiceSchema = z.object({ id, text: text(LIMITS.choice) });

export const SingleSchema = z.object({ ...base, type: z.literal("single"), points: pointsField, choices: z.array(ChoiceSchema).max(6) });
export const MultipleSchema = z.object({ ...base, type: z.literal("multiple"), points: pointsField, choices: z.array(ChoiceSchema).max(6) });
export const TrueFalseSchema = z.object({ ...base, type: z.literal("truefalse"), points: pointsField, answer: z.boolean() });
export const ShortTextSchema = z.object({
  ...base,
  type: z.literal("shorttext"),
  points: pointsField,
  acceptedAnswers: z.array(text(LIMITS.acceptedAnswer)).max(20),
  accentSensitive: z.boolean().default(false),
});
export const PollSchema = z.object({ ...base, type: z.literal("poll"), choices: z.array(PlainChoiceSchema).max(8), allowMultiple: z.boolean().default(false) });
export const ScaleSchema = z.object({
  ...base,
  type: z.literal("scale"),
  min: z.number().int().min(0).max(10),
  max: z.number().int().min(1).max(10),
  minLabel: text(LIMITS.scaleLabel).default(""),
  maxLabel: text(LIMITS.scaleLabel).default(""),
});
export const WordcloudSchema = z.object({ ...base, type: z.literal("wordcloud"), maxEntries: z.number().int().min(1).max(3).default(1) });
export const OpenSchema = z.object({ ...base, type: z.literal("open") });
export const OrderingSchema = z.object({ ...base, type: z.literal("ordering"), points: pointsField, items: z.array(PlainChoiceSchema).max(6) });

export const QuestionSchema = z.discriminatedUnion("type", [
  SingleSchema,
  MultipleSchema,
  TrueFalseSchema,
  ShortTextSchema,
  PollSchema,
  ScaleSchema,
  WordcloudSchema,
  OpenSchema,
  OrderingSchema,
]);
export type Question = z.infer<typeof QuestionSchema>;
export type QuestionOf<T extends QuestionType> = Extract<Question, { type: T }>;

export const QuestionListSchema = z.array(QuestionSchema).max(LIMITS.questions);

export const QuizContentSchema = z.object({
  title: z.string().trim().max(LIMITS.title),
  description: z.string().max(LIMITS.description).default(""),
  questions: QuestionListSchema,
});
export type QuizContent = z.infer<typeof QuizContentSchema>;

// ---------------------------------------------------------------------------
// Règles de lancement
// ---------------------------------------------------------------------------

export type Issue = { questionIndex: number | null; field: string; message: string };

const norm = (s: string) => s.trim().toLocaleLowerCase("fr");

function duplicates(values: string[]): boolean {
  const seen = new Set<string>();
  for (const v of values.map(norm)) {
    if (seen.has(v)) return true;
    seen.add(v);
  }
  return false;
}

export function lintQuestion(q: Question, index: number | null = null): Issue[] {
  const issues: Issue[] = [];
  const add = (field: string, message: string) => issues.push({ questionIndex: index, field, message });

  if (!q.prompt.trim()) add("prompt", "L'énoncé est obligatoire.");

  switch (q.type) {
    case "single":
    case "multiple": {
      if (q.choices.length < 2) add("choices", "Ajoutez au moins 2 choix.");
      q.choices.forEach((c, i) => {
        if (!c.text.trim()) add(`choices.${i}`, `Le choix ${String.fromCharCode(65 + i)} est vide.`);
      });
      if (duplicates(q.choices.map((c) => c.text).filter((t) => t.trim()))) add("choices", "Deux choix ont le même libellé.");
      const nCorrect = q.choices.filter((c) => c.correct).length;
      if (q.type === "single" && nCorrect !== 1) add("correct", "Cochez exactement une bonne réponse.");
      if (q.type === "multiple" && nCorrect < 1) add("correct", "Cochez au moins une bonne réponse.");
      break;
    }
    case "shorttext": {
      const answers = q.acceptedAnswers.filter((a) => a.trim());
      if (answers.length === 0) add("acceptedAnswers", "Indiquez au moins une réponse acceptée.");
      if (answers.length !== q.acceptedAnswers.length) add("acceptedAnswers", "Supprimez les réponses acceptées vides.");
      break;
    }
    case "poll": {
      if (q.choices.length < 2) add("choices", "Ajoutez au moins 2 options.");
      q.choices.forEach((c, i) => {
        if (!c.text.trim()) add(`choices.${i}`, `L'option ${String.fromCharCode(65 + i)} est vide.`);
      });
      if (duplicates(q.choices.map((c) => c.text).filter((t) => t.trim()))) add("choices", "Deux options ont le même libellé.");
      break;
    }
    case "scale": {
      if (q.min >= q.max) add("scale", "La borne minimale doit être inférieure à la borne maximale.");
      break;
    }
    case "ordering": {
      if (q.items.length < 3) add("items", "Ajoutez au moins 3 éléments à ordonner.");
      q.items.forEach((c, i) => {
        if (!c.text.trim()) add(`items.${i}`, `L'élément ${i + 1} est vide.`);
      });
      if (duplicates(q.items.map((c) => c.text).filter((t) => t.trim()))) add("items", "Deux éléments ont le même libellé.");
      break;
    }
    default:
      break;
  }
  const ids = choiceIds(q);
  if (new Set(ids).size !== ids.length) add("choices", "Identifiants de choix en double.");
  return issues;
}

export function lintQuiz(content: { title: string; questions: Question[] }): Issue[] {
  const issues: Issue[] = [];
  if (!content.title.trim()) issues.push({ questionIndex: null, field: "title", message: "Le titre est obligatoire." });
  if (content.questions.length === 0) issues.push({ questionIndex: null, field: "questions", message: "Ajoutez au moins une question." });
  const qids = content.questions.map((q) => q.id);
  if (new Set(qids).size !== qids.length) issues.push({ questionIndex: null, field: "questions", message: "Deux questions partagent le même identifiant." });
  content.questions.forEach((q, i) => issues.push(...lintQuestion(q, i)));
  return issues;
}

export function choiceIds(q: Question): string[] {
  switch (q.type) {
    case "single":
    case "multiple":
    case "poll":
      return q.choices.map((c) => c.id);
    case "ordering":
      return q.items.map((c) => c.id);
    case "truefalse":
      return ["true", "false"];
    default:
      return [];
  }
}

/** Choix affichables (libellés) pour les types à choix. */
export function displayChoices(q: Question): { id: string; text: string }[] {
  switch (q.type) {
    case "single":
    case "multiple":
    case "poll":
      return q.choices.map((c) => ({ id: c.id, text: c.text }));
    case "ordering":
      return q.items.map((c) => ({ id: c.id, text: c.text }));
    case "truefalse":
      return [
        { id: "true", text: "Vrai" },
        { id: "false", text: "Faux" },
      ];
    default:
      return [];
  }
}

// ---------------------------------------------------------------------------
// Fabriques
// ---------------------------------------------------------------------------

export function newId(prefix = "q"): string {
  const bytes = new Uint8Array(6);
  globalThis.crypto.getRandomValues(bytes);
  return prefix + Array.from(bytes, (b) => b.toString(36).padStart(2, "0")).join("").slice(0, 10);
}

export function createQuestion(type: QuestionType): Question {
  const common = { id: newId(), prompt: "", imageUrl: "", timeLimit: null, explanation: "" };
  switch (type) {
    case "single":
      return { ...common, type, points: 1, choices: [0, 1, 2, 3].map((i) => ({ id: newId("c"), text: "", correct: i === 0 })) };
    case "multiple":
      return { ...common, type, points: 1, choices: [0, 1, 2, 3].map((i) => ({ id: newId("c"), text: "", correct: i < 2 })) };
    case "truefalse":
      return { ...common, type, points: 1, answer: true };
    case "shorttext":
      return { ...common, type, points: 1, acceptedAnswers: [""], accentSensitive: false };
    case "poll":
      return { ...common, type, allowMultiple: false, choices: [0, 1, 2].map(() => ({ id: newId("c"), text: "" })) };
    case "scale":
      return { ...common, type, min: 1, max: 5, minLabel: "Pas du tout", maxLabel: "Tout à fait" };
    case "wordcloud":
      return { ...common, type, maxEntries: 1 };
    case "open":
      return { ...common, type };
    case "ordering":
      return { ...common, type, points: 1, items: [0, 1, 2, 3].map(() => ({ id: newId("i"), text: "" })) };
  }
}

/** Copie profonde avec nouveaux identifiants (duplication). */
export function cloneQuestion(q: Question): Question {
  const copy = structuredClone(q) as Question;
  copy.id = newId();
  if (copy.type === "single" || copy.type === "multiple" || copy.type === "poll") copy.choices = copy.choices.map((c) => ({ ...c, id: newId("c") }));
  if (copy.type === "ordering") copy.items = copy.items.map((c) => ({ ...c, id: newId("i") }));
  return copy;
}

/**
 * Convertit une question vers un autre type en conservant ce qui peut l'être.
 */
export function convertQuestion(q: Question, type: QuestionType): Question {
  const next = createQuestion(type);
  next.id = q.id;
  next.prompt = q.prompt;
  next.imageUrl = q.imageUrl;
  next.timeLimit = q.timeLimit;
  next.explanation = q.explanation;
  const texts = displayChoices(q).map((c) => c.text);
  if ((next.type === "single" || next.type === "multiple") && texts.length >= 2 && q.type !== "truefalse") {
    next.choices = texts.slice(0, 6).map((t, i) => ({ id: newId("c"), text: t, correct: i === 0 }));
  }
  if (next.type === "poll" && texts.length >= 2 && q.type !== "truefalse") next.choices = texts.slice(0, 8).map((t) => ({ id: newId("c"), text: t }));
  if (next.type === "ordering" && texts.length >= 3 && q.type !== "truefalse") next.items = texts.slice(0, 6).map((t) => ({ id: newId("i"), text: t }));
  return next;
}
