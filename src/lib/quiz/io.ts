/**
 * Format d'échange JSON versionné des questionnaires (import / export / IA).
 *
 * {
 *   "format": "quizroom.quiz",
 *   "version": 1,
 *   "quiz": { "title": "...", "description": "...", "questions": [ ... ] }
 * }
 *
 * À l'import, les identifiants manquants sont générés et les champs facultatifs complétés.
 */
import { z } from "zod";
import { lintQuiz, newId, QuizContentSchema, QUESTION_TYPES, type Issue, type QuizContent } from "./schema";

export const EXPORT_FORMAT = "quizroom.quiz";
export const EXPORT_VERSION = 1;
export const MAX_IMPORT_BYTES = 512 * 1024;

export function exportQuiz(content: QuizContent) {
  return { format: EXPORT_FORMAT, version: EXPORT_VERSION, exportedAt: new Date().toISOString(), quiz: content };
}

type Loose = Record<string, unknown>;

/** Complète les identifiants absents pour faciliter l'écriture manuelle ou par un assistant IA. */
function fillIds(raw: unknown): unknown {
  if (!raw || typeof raw !== "object") return raw;
  const quiz = raw as Loose;
  if (!Array.isArray(quiz.questions)) return raw;
  return {
    ...quiz,
    questions: quiz.questions.map((q) => {
      if (!q || typeof q !== "object") return q;
      const qq = { ...(q as Loose) };
      if (typeof qq.id !== "string" || !qq.id) qq.id = newId();
      for (const key of ["choices", "items"]) {
        if (Array.isArray(qq[key]))
          qq[key] = (qq[key] as unknown[]).map((c) =>
            c && typeof c === "object" && (typeof (c as Loose).id !== "string" || !(c as Loose).id) ? { ...(c as Loose), id: newId(key === "items" ? "i" : "c") } : c,
          );
      }
      return qq;
    }),
  };
}

function zodIssues(error: z.ZodError): Issue[] {
  return error.issues.slice(0, 30).map((i) => {
    const path = i.path.map(String);
    const qi = path[0] === "questions" && path[1] !== undefined ? Number(path[1]) : null;
    const field = qi !== null ? path.slice(2).join(".") || "question" : path.join(".") || "racine";
    let message = i.message;
    if (i.code === "invalid_union" || (i.code === "invalid_value" && path.includes("type")))
      message = `Type de question inconnu. Types acceptés : ${QUESTION_TYPES.join(", ")}.`;
    return { questionIndex: Number.isFinite(qi) ? qi : null, field, message };
  });
}

export type ImportResult =
  | { ok: true; content: QuizContent; warnings: Issue[] }
  | { ok: false; error: string; issues: Issue[] };

/**
 * Analyse un document importé. Les erreurs de structure bloquent l'import ;
 * les règles de lancement (bonne réponse manquante…) sont renvoyées comme avertissements :
 * le questionnaire est importé en brouillon à corriger.
 */
export function parseImport(input: unknown): ImportResult {
  let data = input;
  if (typeof input === "string") {
    if (input.length > MAX_IMPORT_BYTES) return { ok: false, error: "Fichier trop volumineux (512 Ko maximum).", issues: [] };
    try {
      data = JSON.parse(input);
    } catch {
      return { ok: false, error: "Le fichier n'est pas un JSON valide.", issues: [] };
    }
  }
  if (!data || typeof data !== "object") return { ok: false, error: "Document vide ou invalide.", issues: [] };
  const doc = data as Loose;
  let quiz: unknown = doc;
  if ("format" in doc || "version" in doc || "quiz" in doc) {
    if (doc.format !== EXPORT_FORMAT) return { ok: false, error: `Format inattendu : « ${String(doc.format)} » (attendu : ${EXPORT_FORMAT}).`, issues: [] };
    if (doc.version !== EXPORT_VERSION) return { ok: false, error: `Version ${String(doc.version)} non prise en charge (version attendue : ${EXPORT_VERSION}).`, issues: [] };
    quiz = doc.quiz;
  }
  const parsed = QuizContentSchema.safeParse(fillIds(quiz));
  if (!parsed.success) return { ok: false, error: "Le questionnaire ne respecte pas le format attendu.", issues: zodIssues(parsed.error) };
  if (parsed.data.questions.length === 0) return { ok: false, error: "Le questionnaire ne contient aucune question.", issues: [] };
  return { ok: true, content: parsed.data, warnings: lintQuiz(parsed.data) };
}

/** Exemple complet, téléchargeable depuis l'éditeur (un exemple par type). */
export const EXAMPLE_QUIZ: QuizContent = {
  title: "Exemple — tous les types de questions",
  description: "Modèle d'import Quizroom (format quizroom.quiz, version 1).",
  questions: [
    {
      id: "q1",
      type: "single",
      prompt: "Quelle est la capitale du Canada ?",
      imageUrl: "",
      timeLimit: 20,
      explanation: "Ottawa est la capitale fédérale depuis 1857.",
      points: 1,
      choices: [
        { id: "a", text: "Toronto", correct: false },
        { id: "b", text: "Ottawa", correct: true },
        { id: "c", text: "Montréal", correct: false },
        { id: "d", text: "Vancouver", correct: false },
      ],
    },
    {
      id: "q2",
      type: "multiple",
      prompt: "Lesquels sont des nombres premiers ?",
      imageUrl: "",
      timeLimit: 30,
      explanation: "2, 3 et 7 n'ont que deux diviseurs.",
      points: 1,
      choices: [
        { id: "a", text: "2", correct: true },
        { id: "b", text: "3", correct: true },
        { id: "c", text: "4", correct: false },
        { id: "d", text: "7", correct: true },
      ],
    },
    { id: "q3", type: "truefalse", prompt: "La Lune est plus petite que la Terre.", imageUrl: "", timeLimit: null, explanation: "", points: 1, answer: true },
    {
      id: "q4",
      type: "shorttext",
      prompt: "Quel élément chimique a pour symbole « O » ?",
      imageUrl: "",
      timeLimit: 25,
      explanation: "",
      points: 1,
      acceptedAnswers: ["oxygène", "oxygene"],
      accentSensitive: false,
    },
    {
      id: "q5",
      type: "ordering",
      prompt: "Classez ces planètes de la plus proche à la plus éloignée du Soleil.",
      imageUrl: "",
      timeLimit: 40,
      explanation: "",
      points: 2,
      items: [
        { id: "a", text: "Mercure" },
        { id: "b", text: "Vénus" },
        { id: "c", text: "Terre" },
        { id: "d", text: "Mars" },
      ],
    },
    {
      id: "q6",
      type: "poll",
      prompt: "Quel format préférez-vous pour la prochaine séance ?",
      imageUrl: "",
      timeLimit: null,
      explanation: "",
      allowMultiple: false,
      choices: [
        { id: "a", text: "Atelier" },
        { id: "b", text: "Conférence" },
        { id: "c", text: "Jeu de rôle" },
      ],
    },
    { id: "q7", type: "scale", prompt: "Votre niveau d'énergie ce matin ?", imageUrl: "", timeLimit: null, explanation: "", min: 1, max: 5, minLabel: "Épuisé", maxLabel: "En pleine forme" },
    { id: "q8", type: "wordcloud", prompt: "Un mot pour décrire votre semaine ?", imageUrl: "", timeLimit: null, explanation: "", maxEntries: 1 },
    { id: "q9", type: "open", prompt: "Quelle question aimeriez-vous poser à l'intervenant ?", imageUrl: "", timeLimit: 60, explanation: "" },
  ],
};
