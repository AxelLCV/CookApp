import { z } from "zod/v4";
import { AppError } from "../errors/appError.js";
import { ErrorCodes } from "../errors/errorCode.js";

// The AI services the app can use. They all speak the same "chat completions"
// language, so adding one is adding a line. `extra` holds what only that
// service or model understands.
const PROVIDERS: Record<string, { url: string; model: string; extra?: object }> = {
  // Free, within 8,000 tokens a minute and 100 requests a day for the whole app.
  // Someone is waiting in front of their phone: it shouldn't think for long.
  groq: { url: "https://api.groq.com/openai/v1", model: "openai/gpt-oss-120b", extra: { reasoning_effort: "low" } },
  mistral: { url: "https://api.mistral.ai/v1", model: "mistral-small-latest" },
};
const DEFAULT_PROVIDER = "groq";
const TIMEOUT = 60_000;
// Free services count this as used, even when the answer is shorter.
const MAX_ANSWER_TOKENS = 2_000;

type Question<T> = { instructions: string; message: string; answer: z.ZodType<T> };

const completionSchema = z.object({
  choices: z.array(z.object({ finish_reason: z.string(), message: z.object({ content: z.string().nullish() }) })).min(1),
});

// Asks the AI one question and returns an answer in the requested shape. Needs
// the environment variable AI_API_KEY. Optional: AI_PROVIDER (a name above),
// AI_MODEL, and AI_API_URL for a service that isn't listed. Without the key
// everything else still works. Nothing here knows about meals, so any other AI
// feature can use it.
export async function askAi<T>({ instructions, message, answer }: Question<T>): Promise<T> {
  const { AI_API_KEY, AI_PROVIDER, AI_MODEL, AI_API_URL } = process.env;
  const provider = PROVIDERS[AI_PROVIDER || DEFAULT_PROVIDER];
  if (!AI_API_KEY || !provider) {
    throw new AppError(ErrorCodes.AI_NOT_CONFIGURED);
  }
  try {
    const response = await fetch(`${AI_API_URL || provider.url}/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${AI_API_KEY}` },
      signal: AbortSignal.timeout(TIMEOUT),
      body: JSON.stringify({
        model: AI_MODEL || provider.model,
        max_tokens: MAX_ANSWER_TOKENS,
        messages: [{ role: "system", content: instructions }, { role: "user", content: message }],
        response_format: { type: "json_schema", json_schema: { name: "answer", strict: true, schema: toSchema(answer) } },
        ...provider.extra,
      }),
    });
    if (response.status === 429) {
      throw new AppError(ErrorCodes.AI_BUSY);
    }
    if (!response.ok) {
      throw new Error(`${response.status} ${(await response.text()).slice(0, 500)}`);
    }
    const { finish_reason, message: reply } = completionSchema.parse(await response.json()).choices[0]!;
    // Anything else is an answer that was cut short or refused.
    if (finish_reason !== "stop") {
      throw new Error(`the answer ended with "${finish_reason}"`);
    }
    return answer.parse(JSON.parse(reply.content ?? ""));
  } catch (error) {
    if (error instanceof AppError) throw error;
    // The details stay in the server's log: they can mention the account.
    console.error("AI request failed:", error instanceof Error ? error.message : error);
    throw new AppError(ErrorCodes.AI_FAILED);
  }
}

// Number limits aren't understood by every service. They are still checked
// when the answer is read.
function toSchema(answer: z.ZodType) {
  const { $schema, ...schema } = z.toJSONSchema(answer, {
    override: ({ jsonSchema }) => {
      delete jsonSchema.minimum;
      delete jsonSchema.maximum;
    },
  });
  return schema;
}
