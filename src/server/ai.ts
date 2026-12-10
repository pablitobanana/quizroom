/**
 * Génération de questionnaires par IA, toujours côté serveur.
 * Fournisseur : Anthropic (SDK officiel, sortie JSON structurée), activé par ANTHROPIC_API_KEY.
 * Sans clé, l'interface propose le mode « copier le prompt » puis l'import JSON.
 */
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { AiOutputSchema, AiQuestionSchema, buildSystemPrompt, buildUserPrompt, validateAiOutput, type AiRequest, type ValidatedGeneration } from "@/lib/ai/format";
import type { Question, QuestionType } from "@/lib/quiz/schema";

export class AiError extends Error {
  constructor(
    public code: "not_configured" | "timeout" | "rate_limited" | "provider" | "invalid_output" | "refused",
    message: string,
  ) {
    super(message);
  }
}

/** Interface d'un fournisseur : renvoie un objet JSON brut, validé ensuite par `validateAiOutput`. */
export interface AiProvider {
  name: string;
  generate(system: string, user: string, schema: "quiz" | "question"): Promise<unknown>;
}

const SingleQuestionOutput = z.object({ question: AiQuestionSchema });

export function anthropicProvider(apiKey: string): AiProvider {
  const client = new Anthropic({ apiKey, timeout: Number(process.env.AI_TIMEOUT_MS ?? 90_000), maxRetries: 1 });
  const model = process.env.AI_MODEL || "claude-opus-5-5";
  return {
    name: "anthropic",
    async generate(system, user, schema) {
      try {
        const res = await client.beta.messages.parse({
          model,
          max_tokens: 16000,
          betas: ["server-side-fallback-2026-07-01"],
          // Repli côté serveur si le modèle principal décline la demande.
          fallbacks: "default",
          output_config: {
            effort: "low",
            format: betaZodOutputFormat(schema === "quiz" ? AiOutputSchema : SingleQuestionOutput),
          },
          system,
          messages: [{ role: "user", content: user }],
        });
        if (res.stop_reason === "refusal") throw new AiError("refused", "Le fournisseur IA a refusé cette demande. Reformulez le thème.");
        if (res.stop_reason === "max_tokens") throw new AiError("invalid_output", "Réponse IA tronquée : réduisez le nombre de questions.");
        if (!res.parsed_output) throw new AiError("invalid_output", "Réponse du fournisseur IA illisible.");
        return res.parsed_output;
      } catch (e) {
        if (e instanceof AiError) throw e;
        if (e instanceof Anthropic.APIConnectionTimeoutError) throw new AiError("timeout", "Le fournisseur IA n'a pas répondu à temps. Réessayez avec moins de questions.");
        if (e instanceof Anthropic.RateLimitError) throw new AiError("rate_limited", "Limite du fournisseur IA atteinte. Réessayez dans une minute.");
        if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError)
          throw new AiError("not_configured", "La clé du fournisseur IA est refusée. Vérifiez ANTHROPIC_API_KEY.");
        if (e instanceof Anthropic.APIError) throw new AiError("provider", `Le fournisseur IA a renvoyé une erreur (${e.status ?? "réseau"}).`);
        throw new AiError("provider", "Le fournisseur IA est injoignable.");
      }
    },
  };
}

const g = globalThis as unknown as { __quizroomAiOverride?: AiProvider | null };

/** Permet aux tests d'injecter un fournisseur simulé. */
export function setAiProviderForTests(p: AiProvider | null) {
  g.__quizroomAiOverride = p;
}

export function getAiProvider(): AiProvider | null {
  if (g.__quizroomAiOverride) return g.__quizroomAiOverride;
  const key = process.env.ANTHROPIC_API_KEY;
  return key ? anthropicProvider(key) : null;
}

export const aiConfigured = () => !!getAiProvider();

export async function generateQuiz(req: AiRequest): Promise<ValidatedGeneration> {
  const provider = getAiProvider();
  if (!provider) throw new AiError("not_configured", "Aucun fournisseur IA n'est configuré sur ce serveur.");
  const raw = await provider.generate(buildSystemPrompt(), buildUserPrompt(req), "quiz");
  let result: ValidatedGeneration;
  try {
    result = validateAiOutput(raw, req);
  } catch (e) {
    throw new AiError("invalid_output", (e as Error).message);
  }
  if (result.questions.length === 0) throw new AiError("invalid_output", "Aucune question générée n'a passé les contrôles de cohérence. Réessayez ou reformulez.");
  return result;
}

export async function regenerateQuestion(req: AiRequest, current: Question, others: string[]): Promise<Question> {
  const provider = getAiProvider();
  if (!provider) throw new AiError("not_configured", "Aucun fournisseur IA n'est configuré sur ce serveur.");
  const types: QuestionType[] = [current.type];
  const user = [
    buildUserPrompt({ ...req, count: 1, types }),
    `Rédige UNE nouvelle question de type ${current.type}, différente de celle-ci : « ${current.prompt} ».`,
    others.length ? `Évite aussi de reprendre ces questions déjà présentes :\n${others.slice(0, 30).map((p) => `- ${p}`).join("\n")}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
  for (let attempt = 0; attempt < 2; attempt++) {
    const raw = (await provider.generate(buildSystemPrompt(), user, "question")) as { question?: unknown };
    try {
      const v = validateAiOutput({ title: "", description: "", questions: [raw?.question] }, { types, count: 1 });
      if (v.questions[0]) return v.questions[0];
    } catch {
      /* nouvel essai */
    }
  }
  throw new AiError("invalid_output", "La question régénérée ne passe pas les contrôles de cohérence. Réessayez.");
}
