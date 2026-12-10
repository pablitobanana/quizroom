/**
 * Données de démonstration : un compte animateur et deux questionnaires en français.
 *   npm run db:seed
 * Idempotent : le compte et les questionnaires de démonstration sont recréés à l'identique.
 */
import "dotenv/config";
import { auth } from "../src/server/auth";
import { prisma } from "../src/server/db";
import { lintQuiz, type Question } from "../src/lib/quiz/schema";

export const DEMO_EMAIL = "demo@quizroom.local";
export const DEMO_PASSWORD = "quizroom-demo";

const cultureG: Question[] = [
  {
    id: "cg1",
    type: "single",
    prompt: "Quel est le plus long fleuve de France ?",
    imageUrl: "",
    timeLimit: 20,
    explanation: "La Loire parcourt environ 1 000 km, de l'Ardèche à l'Atlantique.",
    points: 1,
    choices: [
      { id: "a", text: "La Seine", correct: false },
      { id: "b", text: "La Loire", correct: true },
      { id: "c", text: "Le Rhône", correct: false },
      { id: "d", text: "La Garonne", correct: false },
    ],
  },
  {
    id: "cg2",
    type: "truefalse",
    prompt: "La tour Eiffel était initialement prévue pour être démontée après 20 ans.",
    imageUrl: "",
    timeLimit: 15,
    explanation: "Construite pour l'Exposition universelle de 1889, elle a été sauvée notamment grâce à son utilité pour la radio.",
    points: 1,
    answer: true,
  },
  {
    id: "cg3",
    type: "multiple",
    prompt: "Lesquels de ces pays ont une frontière terrestre avec la France métropolitaine ?",
    imageUrl: "",
    timeLimit: 25,
    explanation: "La France métropolitaine partage une frontière avec la Belgique, le Luxembourg, l'Allemagne, la Suisse, l'Italie, Monaco, l'Espagne et Andorre.",
    points: 1,
    choices: [
      { id: "a", text: "Belgique", correct: true },
      { id: "b", text: "Autriche", correct: false },
      { id: "c", text: "Andorre", correct: true },
      { id: "d", text: "Portugal", correct: false },
    ],
  },
  {
    id: "cg4",
    type: "shorttext",
    prompt: "Quel est le symbole chimique de l'or ?",
    imageUrl: "",
    timeLimit: 20,
    explanation: "« Au » vient du latin aurum.",
    points: 1,
    acceptedAnswers: ["Au"],
    accentSensitive: false,
  },
  {
    id: "cg5",
    type: "ordering",
    prompt: "Remettez ces événements dans l'ordre chronologique.",
    imageUrl: "",
    timeLimit: 40,
    explanation: "Prise de la Bastille (1789), sacre de Napoléon (1804), Commune de Paris (1871), premier vol des frères Wright (1903).",
    points: 2,
    items: [
      { id: "a", text: "Prise de la Bastille" },
      { id: "b", text: "Sacre de Napoléon Ier" },
      { id: "c", text: "Commune de Paris" },
      { id: "d", text: "Premier vol des frères Wright" },
    ],
  },
  {
    id: "cg6",
    type: "single",
    prompt: "Combien de joueurs une équipe de rugby à XV aligne-t-elle sur le terrain ?",
    imageUrl: "",
    timeLimit: 15,
    explanation: "Le nom le dit : quinze joueurs par équipe.",
    points: 1,
    choices: [
      { id: "a", text: "11", correct: false },
      { id: "b", text: "13", correct: false },
      { id: "c", text: "15", correct: true },
      { id: "d", text: "18", correct: false },
    ],
  },
  {
    id: "cg7",
    type: "truefalse",
    prompt: "Le Mont Blanc est le plus haut sommet d'Europe occidentale.",
    imageUrl: "",
    timeLimit: 15,
    explanation: "Avec environ 4 806 m, c'est le point culminant des Alpes et de l'Europe occidentale.",
    points: 1,
    answer: true,
  },
  {
    id: "cg8",
    type: "shorttext",
    prompt: "Quel écrivain a créé le commissaire Maigret ?",
    imageUrl: "",
    timeLimit: 25,
    explanation: "Georges Simenon a écrit plus de 70 romans de Maigret.",
    points: 1,
    acceptedAnswers: ["Simenon", "Georges Simenon"],
    accentSensitive: false,
  },
];

const formation: Question[] = [
  {
    id: "f1",
    type: "scale",
    prompt: "Comment vous sentez-vous en ce début d'atelier ?",
    imageUrl: "",
    timeLimit: 30,
    explanation: "",
    min: 1,
    max: 5,
    minLabel: "Fatigué·e",
    maxLabel: "Plein d'énergie",
  },
  {
    id: "f2",
    type: "wordcloud",
    prompt: "En un mot : qu'attendez-vous de cette formation ?",
    imageUrl: "",
    timeLimit: 45,
    explanation: "",
    maxEntries: 2,
  },
  {
    id: "f3",
    type: "poll",
    prompt: "Quel format de travail préférez-vous pour la suite ?",
    imageUrl: "",
    timeLimit: 30,
    explanation: "",
    allowMultiple: false,
    choices: [
      { id: "a", text: "Ateliers en petits groupes" },
      { id: "b", text: "Démonstrations pas à pas" },
      { id: "c", text: "Études de cas réels" },
      { id: "d", text: "Questions-réponses libres" },
    ],
  },
  {
    id: "f4",
    type: "poll",
    prompt: "Quels sujets voulez-vous approfondir ? (plusieurs choix possibles)",
    imageUrl: "",
    timeLimit: 40,
    explanation: "",
    allowMultiple: true,
    choices: [
      { id: "a", text: "Animation de réunions" },
      { id: "b", text: "Prise de parole" },
      { id: "c", text: "Gestion du temps" },
      { id: "d", text: "Feedback constructif" },
    ],
  },
  {
    id: "f5",
    type: "open",
    prompt: "Quelle question aimeriez-vous poser à l'intervenante ?",
    imageUrl: "",
    timeLimit: 90,
    explanation: "",
  },
  {
    id: "f6",
    type: "scale",
    prompt: "Dans quelle mesure recommanderiez-vous cet atelier à un collègue ?",
    imageUrl: "",
    timeLimit: 30,
    explanation: "",
    min: 0,
    max: 10,
    minLabel: "Pas du tout",
    maxLabel: "Sans hésiter",
  },
];

export async function seed() {
  for (const [title, qs] of [
    ["culture", cultureG],
    ["formation", formation],
  ] as const) {
    const issues = lintQuiz({ title, questions: qs });
    if (issues.length) throw new Error(`Questionnaire de démonstration invalide (${title}) : ${JSON.stringify(issues)}`);
  }

  let user = await prisma.user.findUnique({ where: { email: DEMO_EMAIL } });
  if (!user) {
    await auth.api.signUpEmail({ body: { email: DEMO_EMAIL, password: DEMO_PASSWORD, name: "Animateur démo" } });
    user = await prisma.user.findUniqueOrThrow({ where: { email: DEMO_EMAIL } });
  }
  await prisma.quiz.deleteMany({ where: { ownerId: user.id, title: { in: ["Culture générale — le grand mix", "Atelier formation — bilan et attentes"] } } });
  await prisma.quiz.create({
    data: {
      ownerId: user.id,
      title: "Culture générale — le grand mix",
      description: "Quiz compétitif de 8 questions : géographie, histoire, sciences et sport.",
      status: "READY",
      questions: cultureG,
      questionCount: cultureG.length,
    },
  });
  await prisma.quiz.create({
    data: {
      ownerId: user.id,
      title: "Atelier formation — bilan et attentes",
      description: "Questionnaire interactif sans points : échelle, nuage de mots, sondages et question ouverte.",
      status: "READY",
      questions: formation,
      questionCount: formation.length,
    },
  });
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
