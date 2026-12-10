import { describe, expect, it } from "vitest";
import { EXAMPLE_QUIZ, exportQuiz, parseImport } from "@/lib/quiz/io";
import { lintQuiz, createQuestion, QUESTION_TYPES } from "@/lib/quiz/schema";
import { validateAiOutput, buildCopyPrompt, type AiOutput } from "@/lib/ai/format";
import { csvCell } from "@/lib/session/report";
import { checkNickname } from "@/server/nickname";
import { CODE_ALPHABET, newRoomCode, normalizeRoomCode } from "@/server/tokens";

describe("import / export JSON", () => {
  it("l'exemple est valide et prêt au lancement", () => {
    expect(lintQuiz(EXAMPLE_QUIZ)).toEqual([]);
    const r = parseImport(JSON.stringify(exportQuiz(EXAMPLE_QUIZ)));
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.content.questions).toHaveLength(9);
  });
  it("complète les identifiants manquants", () => {
    const r = parseImport({ format: "quizroom.quiz", version: 1, quiz: { title: "T", questions: [{ type: "truefalse", prompt: "Vrai ?", answer: true }] } });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.content.questions[0]!.id).toMatch(/^q/);
  });
  it("rejette un JSON invalide, une mauvaise version, un type inconnu", () => {
    expect(parseImport("{ pas du json")).toMatchObject({ ok: false, error: expect.stringContaining("JSON") });
    expect(parseImport({ format: "quizroom.quiz", version: 99, quiz: {} })).toMatchObject({ ok: false, error: expect.stringContaining("Version") });
    const bad = parseImport({ format: "quizroom.quiz", version: 1, quiz: { title: "T", questions: [{ type: "dessin", prompt: "?" }] } });
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.issues[0]?.questionIndex).toBe(0);
  });
  it("signale les règles de lancement non respectées sans bloquer l'import", () => {
    const r = parseImport({ title: "T", questions: [{ type: "single", prompt: "?", choices: [{ text: "A", correct: false }, { text: "B", correct: false }] }] });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.warnings.map((w) => w.field)).toContain("correct");
  });
  it("les questions neuves sont incomplètes jusqu'à la saisie", () => {
    for (const t of QUESTION_TYPES) {
      const issues = lintQuiz({ title: "T", questions: [createQuestion(t)] });
      expect(issues.some((i) => i.field === "prompt")).toBe(true);
    }
  });
});

const aiQ = (over: Partial<AiOutput["questions"][number]>): AiOutput["questions"][number] => ({
  type: "single",
  prompt: "Capitale de l'Italie ?",
  explanation: "Rome est la capitale depuis 1871.",
  choices: [
    { text: "Rome", correct: true },
    { text: "Milan", correct: false },
    { text: "Naples", correct: false },
  ],
  allowMultiple: null,
  answer: null,
  acceptedAnswers: null,
  items: null,
  min: null,
  max: null,
  minLabel: null,
  maxLabel: null,
  timeLimit: null,
  ...over,
});

describe("validation des sorties IA (fournisseur simulé)", () => {
  const req = { types: ["single", "truefalse", "shorttext", "poll"] as const, count: 10 };
  it("accepte une sortie cohérente", () => {
    const r = validateAiOutput({ title: "Italie", description: "", questions: [aiQ({}), aiQ({ type: "truefalse", prompt: "Rome est au sud de Milan.", choices: null, answer: true })] }, { ...req, types: [...req.types] });
    expect(r.questions).toHaveLength(2);
    expect(r.rejected).toHaveLength(0);
  });
  it("rejette les incohérences : aucune/plusieurs bonnes réponses, doublons, explication absente, type non demandé", () => {
    const r = validateAiOutput(
      {
        title: "T",
        description: "",
        questions: [
          aiQ({ choices: [{ text: "Rome", correct: true }, { text: "Milan", correct: true }] }),
          aiQ({ prompt: "Autre ?", choices: [{ text: "Rome", correct: false }, { text: "Rome", correct: false }] }),
          aiQ({ prompt: "Sans explication ?", explanation: "" }),
          aiQ({ prompt: "Ordre ?", type: "ordering", choices: null, items: ["a", "b", "c"] }),
          aiQ({ type: "truefalse", prompt: "Vrai ?", choices: null, answer: null }),
          aiQ({ type: "shorttext", prompt: "Capitale ?", choices: null, acceptedAnswers: [] }),
          aiQ({}),
          aiQ({}),
        ],
      },
      { ...req, types: [...req.types] },
    );
    expect(r.questions).toHaveLength(1);
    expect(r.rejected.map((x) => x.index)).toEqual([0, 1, 2, 3, 4, 5, 7]);
  });
  it("rejette une sortie hors format", () => {
    expect(() => validateAiOutput({ foo: 1 }, { ...req, types: [...req.types] })).toThrow();
  });
  it("le prompt à copier décrit le format importable", () => {
    const p = buildCopyPrompt({ topic: "Volcans", instructions: "", audience: "Collège", difficulty: "moyen", language: "français", count: 5, types: ["single", "open"], sourceText: "" });
    expect(p).toContain("quizroom.quiz");
    expect(p).toContain("Volcans");
  });
});

describe("divers", () => {
  it("CSV : neutralise les formules et échappe", () => {
    expect(csvCell("=SOMME(A1)")).toBe("'=SOMME(A1)");
    expect(csvCell("+33")).toBe("'+33");
    expect(csvCell("-1")).toBe("'-1");
    expect(csvCell("@cmd")).toBe("'@cmd");
    expect(csvCell('a;"b"')).toBe('"a;""b"""');
    expect(csvCell(-5)).toBe("-5");
  });
  it("pseudos contrôlés", () => {
    expect(checkNickname("  Zoé  ")).toMatchObject({ ok: true, nickname: "Zoé", key: "zoe" });
    expect(checkNickname("a").ok).toBe(false);
    expect(checkNickname("<script>").ok).toBe(false);
    expect(checkNickname("x".repeat(25)).ok).toBe(false);
    expect(checkNickname("Pute").ok).toBe(false);
  });
  it("codes de salle sans caractères ambigus", () => {
    for (let i = 0; i < 200; i++) {
      const c = newRoomCode();
      expect(c).toHaveLength(6);
      expect([...c].every((ch) => CODE_ALPHABET.includes(ch))).toBe(true);
    }
    expect(CODE_ALPHABET).not.toMatch(/[O0I1L]/);
    expect(normalizeRoomCode(" ac-d 34 ")).toBe("ACD34");
  });
});
