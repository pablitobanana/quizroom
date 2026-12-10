/**
 * Format d'échange avec le fournisseur IA et conversion vers le modèle de l'éditeur.
 * Partagé avec le client pour produire le prompt « à copier » (mode sans fournisseur).
 */
import { z } from "zod";
import { lintQuestion, newId, QUESTION_TYPES, QUESTION_TYPE_LABELS, QuestionSchema, type Issue, type Question, type QuestionType } from "@/lib/quiz/schema";
import { EXPORT_FORMAT, EXPORT_VERSION } from "@/lib/quiz/io";

export const AiRequestSchema = z.object({
  topic: z.string().trim().min(2, "Indiquez un thème.").max(200),
  instructions: z.string().max(1000).default(""),
  audience: z.string().max(120).default(""),
  difficulty: z.enum(["facile", "moyen", "difficile"]).default("moyen"),
  language: z.string().trim().min(2).max(40).default("français"),
  count: z.number().int().min(1).max(30).default(10),
  types: z.array(z.enum(QUESTION_TYPES)).min(1, "Choisissez au moins un type de question.").max(QUESTION_TYPES.length),
  sourceText: z.string().max(20_000).default(""),
});
export type AiRequest = z.infer<typeof AiRequestSchema>;

/** Question telle que générée par le modèle : forme plate, tous les champs présents (null si non pertinents). */
export const AiQuestionSchema = z.object({
  type: z.enum(QUESTION_TYPES),
  prompt: z.string(),
  explanation: z.string(),
  choices: z.array(z.object({ text: z.string(), correct: z.boolean() })).nullable(),
  allowMultiple: z.boolean().nullable(),
  answer: z.boolean().nullable(),
  acceptedAnswers: z.array(z.string()).nullable(),
  items: z.array(z.string()).nullable(),
  min: z.number().int().nullable(),
  max: z.number().int().nullable(),
  minLabel: z.string().nullable(),
  maxLabel: z.string().nullable(),
  timeLimit: z.number().int().nullable(),
});
export type AiQuestion = z.infer<typeof AiQuestionSchema>;

export const AiOutputSchema = z.object({
  title: z.string(),
  description: z.string(),
  questions: z.array(AiQuestionSchema),
});
export type AiOutput = z.infer<typeof AiOutputSchema>;

const norm = (s: string) => s.trim().toLocaleLowerCase("fr");

/** Convertit une question IA en question de l'éditeur, puis vérifie sa cohérence. */
export function aiToQuestion(raw: AiQuestion, allowed: QuestionType[]): { question: Question | null; issues: string[] } {
  const issues: string[] = [];
  if (!allowed.includes(raw.type)) issues.push(`type « ${raw.type} » non demandé`);
  const common = {
    id: newId(),
    prompt: raw.prompt.trim().slice(0, 300),
    imageUrl: "",
    timeLimit: raw.timeLimit && raw.timeLimit >= 5 && raw.timeLimit <= 300 ? raw.timeLimit : null,
    explanation: raw.explanation.trim().slice(0, 500),
  };
  let candidate: unknown;
  const choices = (raw.choices ?? []).map((c) => ({ text: c.text.trim(), correct: c.correct }));
  switch (raw.type) {
    case "single":
    case "multiple":
      candidate = { ...common, type: raw.type, points: 1, choices: choices.map((c) => ({ id: newId("c"), text: c.text, correct: c.correct })) };
      if (choices.length > 6) issues.push("plus de 6 choix");
      break;
    case "truefalse":
      if (raw.answer === null) issues.push("réponse vrai/faux manquante");
      candidate = { ...common, type: raw.type, points: 1, answer: raw.answer ?? true };
      break;
    case "shorttext":
      candidate = { ...common, type: raw.type, points: 1, acceptedAnswers: (raw.acceptedAnswers ?? []).map((a) => a.trim()).filter(Boolean).slice(0, 20), accentSensitive: false };
      break;
    case "poll":
      candidate = { ...common, type: raw.type, allowMultiple: !!raw.allowMultiple, choices: choices.map((c) => ({ id: newId("c"), text: c.text })) };
      if (choices.length > 8) issues.push("plus de 8 options");
      break;
    case "scale":
      candidate = { ...common, type: raw.type, min: raw.min ?? 1, max: raw.max ?? 5, minLabel: (raw.minLabel ?? "").slice(0, 40), maxLabel: (raw.maxLabel ?? "").slice(0, 40) };
      break;
    case "wordcloud":
      candidate = { ...common, type: raw.type, maxEntries: 1 };
      break;
    case "open":
      candidate = { ...common, type: raw.type };
      break;
    case "ordering":
      candidate = { ...common, type: raw.type, points: 1, items: (raw.items ?? []).map((t) => ({ id: newId("i"), text: t.trim() })) };
      if ((raw.items ?? []).length > 6) issues.push("plus de 6 éléments");
      break;
  }
  const parsed = QuestionSchema.safeParse(candidate);
  if (!parsed.success) {
    issues.push("format invalide (" + parsed.error.issues.map((i) => i.path.join(".") + " : " + i.message).slice(0, 3).join(" ; ") + ")");
    return { question: null, issues };
  }
  const q = parsed.data;
  issues.push(...lintQuestion(q).map((i: Issue) => i.message));
  // Cohérences supplémentaires exigées pour les questions corrigées
  if ((q.type === "single" || q.type === "multiple" || q.type === "truefalse" || q.type === "shorttext" || q.type === "ordering") && !q.explanation)
    issues.push("explication manquante");
  if (q.type === "shorttext" && new Set(q.acceptedAnswers.map(norm)).size !== q.acceptedAnswers.length) issues.push("réponses acceptées en double");
  if ((q.type === "single" || q.type === "multiple") && q.choices.some((c) => norm(c.text) === norm(q.prompt))) issues.push("un choix reprend l'énoncé");
  return { question: q, issues };
}

export type ValidatedGeneration = {
  title: string;
  description: string;
  questions: Question[];
  rejected: { index: number; prompt: string; issues: string[] }[];
};

/** Valide la sortie brute du modèle : seules les questions cohérentes sont conservées. */
export function validateAiOutput(raw: unknown, req: Pick<AiRequest, "types" | "count">): ValidatedGeneration {
  const parsed = AiOutputSchema.safeParse(raw);
  if (!parsed.success) throw new Error("Réponse du fournisseur IA illisible ou hors format.");
  const out: ValidatedGeneration = { title: parsed.data.title.trim().slice(0, 150), description: parsed.data.description.trim().slice(0, 1000), questions: [], rejected: [] };
  const seenPrompts = new Set<string>();
  parsed.data.questions.slice(0, req.count).forEach((rq, index) => {
    const { question, issues } = aiToQuestion(rq, req.types);
    if (question && seenPrompts.has(norm(question.prompt))) issues.push("question en double");
    if (!question || issues.length) out.rejected.push({ index, prompt: rq.prompt.slice(0, 120), issues });
    else {
      seenPrompts.add(norm(question.prompt));
      out.questions.push(question);
    }
  });
  return out;
}

// ---------------------------------------------------------------------------
// Prompts
// ---------------------------------------------------------------------------

const TYPE_RULES: Record<QuestionType, string> = {
  single: "single : 3 à 4 choix, exactement un correct.",
  multiple: "multiple : 4 à 5 choix, au moins deux corrects.",
  truefalse: "truefalse : affirmation ; `answer` = true ou false.",
  shorttext: "shorttext : réponse courte (1 à 3 mots) ; `acceptedAnswers` liste les variantes acceptées (orthographes, synonymes).",
  poll: "poll : sondage d'opinion sans bonne réponse ; 2 à 5 choix avec `correct` = false.",
  scale: "scale : échelle ; `min` et `max` entre 0 et 10 (ex. 1 à 5) avec libellés des extrémités.",
  wordcloud: "wordcloud : question appelant un mot ou une courte expression.",
  open: "open : question ouverte appelant une réponse libre courte.",
  ordering: "ordering : 3 à 6 `items` donnés DANS L'ORDRE CORRECT.",
};

export function buildSystemPrompt(): string {
  return [
    "Tu rédiges des questionnaires pour des sessions interactives en direct (réunion, formation, classe).",
    "Règles : énoncés courts (moins de 200 caractères) et sans ambiguïté ; une seule interprétation possible ;",
    "choix de longueur comparable, sans doublon, sans « toutes les réponses » ; pas de piège sur la formulation.",
    "Pour les questions corrigées (single, multiple, truefalse, shorttext, ordering), fournis la ou les réponses correctes",
    "et une explication courte (une à deux phrases) qui justifie la réponse. Pour les autres types, `explanation` peut être vide.",
    "Les champs non pertinents pour un type valent null. N'invente pas de faits : si tu n'es pas sûr, choisis un autre angle.",
  ].join("\n");
}

export function buildUserPrompt(req: AiRequest): string {
  const lines = [
    `Thème : ${req.topic}`,
    req.audience ? `Public : ${req.audience}` : "",
    `Difficulté : ${req.difficulty}`,
    `Langue des questions : ${req.language}`,
    `Nombre de questions : ${req.count}`,
    `Types autorisés (répartis-les) :\n${req.types.map((t) => `- ${TYPE_RULES[t]}`).join("\n")}`,
    req.instructions ? `Consignes : ${req.instructions}` : "",
    req.sourceText ? `Appuie-toi uniquement sur les notes suivantes :\n"""\n${req.sourceText}\n"""` : "",
  ];
  return lines.filter(Boolean).join("\n\n");
}

/** Prompt autonome à copier dans un assistant IA, qui renvoie directement un fichier importable. */
export function buildCopyPrompt(req: AiRequest): string {
  const example = {
    format: EXPORT_FORMAT,
    version: EXPORT_VERSION,
    quiz: {
      title: "Titre",
      description: "",
      questions: [
        { type: "single", prompt: "…", explanation: "…", points: 1, timeLimit: null, choices: [{ text: "…", correct: true }, { text: "…", correct: false }] },
        { type: "truefalse", prompt: "…", explanation: "…", points: 1, timeLimit: null, answer: true },
        { type: "shorttext", prompt: "…", explanation: "…", points: 1, timeLimit: null, acceptedAnswers: ["…"], accentSensitive: false },
        { type: "ordering", prompt: "…", explanation: "…", points: 1, timeLimit: null, items: [{ text: "premier" }, { text: "deuxième" }, { text: "troisième" }] },
        { type: "poll", prompt: "…", explanation: "", timeLimit: null, allowMultiple: false, choices: [{ text: "…" }, { text: "…" }] },
        { type: "scale", prompt: "…", explanation: "", timeLimit: null, min: 1, max: 5, minLabel: "…", maxLabel: "…" },
        { type: "wordcloud", prompt: "…", explanation: "", timeLimit: null, maxEntries: 1 },
        { type: "open", prompt: "…", explanation: "", timeLimit: null },
      ],
    },
  };
  return [
    buildSystemPrompt(),
    "",
    buildUserPrompt(req),
    "",
    `Types disponibles : ${req.types.map((t) => `${t} (${QUESTION_TYPE_LABELS[t]})`).join(", ")}.`,
    "Réponds UNIQUEMENT avec un document JSON valide (sans texte autour, sans bloc de code) respectant exactement cette structure.",
    "Les identifiants (`id`) sont facultatifs. Pour `multiple`, plusieurs choix ont `correct: true`. Pour `ordering`, les éléments sont dans l'ordre correct.",
    JSON.stringify(example, null, 2),
  ].join("\n");
}
