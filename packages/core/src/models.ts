import { createAnthropic } from "@ai-sdk/anthropic";
import { createOpenAI } from "@ai-sdk/openai";
import type { LanguageModel } from "ai";

export const DEFAULT_MODELS = {
  anthropic: "claude-sonnet-5-5",
  openai: "gpt-5.5",
} as const;

export type Provider = keyof typeof DEFAULT_MODELS;

export interface ResolvedModel {
  model: LanguageModel;
  label: string;
}

export interface ApiKeys {
  anthropic?: string;
  openai?: string;
}

/**
 * Resolves a model spec like "anthropic:claude-sonnet-5-5", "openai:gpt-5.5" or just "openai".
 * With no spec, picks whichever provider has an API key, preferring Anthropic.
 * Keys default to ANTHROPIC_API_KEY / OPENAI_API_KEY.
 */
export function resolveModel(spec = process.env.ROKU_MODEL, keys: ApiKeys = {}): ResolvedModel {
  const apiKeys = {
    anthropic: keys.anthropic || process.env.ANTHROPIC_API_KEY,
    openai: keys.openai || process.env.OPENAI_API_KEY,
  };
  let provider: Provider;
  let modelId: string | undefined;

  if (spec) {
    const [p, ...rest] = spec.split(":");
    if (p !== "anthropic" && p !== "openai") {
      throw new Error(`Unknown provider "${p}" in model spec "${spec}". Use anthropic:<model> or openai:<model>.`);
    }
    provider = p;
    modelId = rest.join(":") || undefined;
  } else if (apiKeys.anthropic) {
    provider = "anthropic";
  } else if (apiKeys.openai) {
    provider = "openai";
  } else {
    throw new Error("No API key found. Add an Anthropic or OpenAI API key.");
  }

  const apiKey = apiKeys[provider];
  if (!apiKey) throw new Error(`No API key set for ${provider}.`);

  const id = modelId ?? DEFAULT_MODELS[provider];
  const model = provider === "anthropic" ? createAnthropic({ apiKey })(id) : createOpenAI({ apiKey })(id);
  return { model, label: `${provider}:${id}` };
}
