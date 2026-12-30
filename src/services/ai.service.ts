import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import type { z } from "zod/v4";
import { AppError } from "../errors/appError.js";
import { ErrorCodes } from "../errors/errorCode.js";

const DEFAULT_MODEL = "claude-opus-5-6";
const TIMEOUT = 60_000;

type Question<T> = { instructions: string; message: string; answer: z.ZodType<T> };

// Asks Claude one question and returns an answer in the requested shape. Needs
// the environment variable ANTHROPIC_API_KEY; AI_MODEL is optional. Without the
// key everything else still works. Nothing here knows about meals, so any other
// AI feature can use it.
export async function askAi<T>({ instructions, message, answer }: Question<T>): Promise<T> {
  const { ANTHROPIC_API_KEY, AI_MODEL } = process.env;
  if (!ANTHROPIC_API_KEY) {
    throw new AppError(ErrorCodes.AI_NOT_CONFIGURED);
  }
  const client = new Anthropic({ apiKey: ANTHROPIC_API_KEY, timeout: TIMEOUT, maxRetries: 1 });
  try {
    const response = await client.beta.messages.create({
      model: AI_MODEL || DEFAULT_MODEL,
      max_tokens: 16_000,
      system: instructions,
      messages: [{ role: "user", content: message }],
      // Someone is waiting in front of their phone: a quick answer matters.
      output_config: { effort: "low", format: zodOutputFormat(answer) },
      // If the model declines by mistake, another one answers instead.
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
    });
    // Anything else is an answer that was cut short or refused.
    if (response.stop_reason !== "end_turn") {
      throw new AppError(ErrorCodes.AI_FAILED, { reason: response.stop_reason });
    }
    const text = response.content.reduce((last, block) => (block.type === "text" ? block.text : last), "");
    return answer.parse(JSON.parse(text));
  } catch (error) {
    if (error instanceof AppError) throw error;
    // The details stay in the server's log: they can mention the account.
    console.error("AI request failed:", error instanceof Error ? error.message : error);
    throw new AppError(error instanceof Anthropic.RateLimitError ? ErrorCodes.AI_BUSY : ErrorCodes.AI_FAILED);
  }
}
