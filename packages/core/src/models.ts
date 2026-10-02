import { createAnthropic } from "@ai-sdk/anthropic";
import { createOpenAI } from "@ai-sdk/openai";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import type { LanguageModel, streamText } from "ai";
import { type AdapterId, type Catalog, defaultEffort, type ReasoningControl, validEffort } from "./catalog.ts";

export type ProviderOptions = NonNullable<Parameters<typeof streamText>[0]["providerOptions"]>;

/**
 * A model the user has enabled. It is self-contained: nothing else is needed to call it,
 * so it keeps working when the catalog changes or the model is custom.
 */
export interface ModelConfig {
  /** Stable identity, e.g. "anthropic/claude-sonnet-5-5" or "custom/3f2a…". */
  id: string;
  source: "catalog" | "custom";
  /** models.dev provider id, or "custom". */
  providerId: string;
  providerName: string;
  /** The id sent to the provider's API. */
  modelId: string;
  name: string;
  adapter: AdapterId;
  baseURL?: string;
  /** Environment variable that can supply the key when none is stored. */
  envKey?: string;
  contextWindow: number;
  maxOutput: number;
  reasoning: ReasoningControl | null;
  /** The chosen reasoning level; always one of `reasoning.levels`, or null without reasoning. */
  effort: string | null;
  /** The stored credential this model connects with. Managed by the app; the core only needs what it resolves to. */
  credentialId?: string;
}

/** What a model connects with: the key and endpoint of its credential, or keys by provider id (used by the CLI). */
export interface ModelKeys {
  providers?: Record<string, string | undefined>;
  /** The model's own key, e.g. from its credential. Wins over `providers` and the environment. */
  model?: string;
  /** Endpoint from the model's credential; overrides the model's own base URL. */
  baseURL?: string;
}

export interface ResolvedModel {
  model: LanguageModel;
  /** "Provider: Model name" */
  label: string;
  contextWindow: number;
  providerOptions?: ProviderOptions;
}

export type KeySource = "model" | "provider" | "env" | "missing";

/** Finds the key for a model: its own override, then its provider's, then the environment. */
export function findApiKey(
  config: Pick<ModelConfig, "providerId" | "envKey">,
  keys: ModelKeys = {},
  env: NodeJS.ProcessEnv = process.env,
): { key: string; source: Exclude<KeySource, "missing"> } | undefined {
  if (keys.model) return { key: keys.model, source: "model" };
  const provider = keys.providers?.[config.providerId];
  if (provider) return { key: provider, source: "provider" };
  const fromEnv = config.envKey ? env[config.envKey] : undefined;
  if (fromEnv) return { key: fromEnv, source: "env" };
  return undefined;
}

interface Adapter {
  create(modelId: string, opts: { apiKey: string; baseURL?: string; providerName: string }): LanguageModel;
  /** Translates the chosen level into the provider's own request options. */
  providerOptions(config: ModelConfig): ProviderOptions | undefined;
}

const ADAPTERS: Record<AdapterId, Adapter> = {
  anthropic: {
    create: (id, { apiKey, baseURL }) => createAnthropic({ apiKey, baseURL })(id),
    providerOptions({ reasoning, effort, maxOutput }) {
      if (!reasoning || !effort) return undefined;
      if (reasoning.via === "effort") {
        // Models that offer xhigh/max are the ones with adaptive thinking; older effort models don't accept it.
        const adaptive = reasoning.levels.includes("xhigh") || reasoning.levels.includes("max");
        return { anthropic: { effort, ...(adaptive ? { thinking: { type: "adaptive" } } : {}) } };
      }
      if (reasoning.via === "budget") {
        const budget = reasoning.budgets?.[reasoning.levels.indexOf(effort)];
        // Anthropic rejects a budget that isn't below the output cap.
        if (budget && (maxOutput === 0 || budget < maxOutput))
          return { anthropic: { thinking: { type: "enabled", budgetTokens: budget } } };
        return undefined;
      }
      return { anthropic: { thinking: { type: effort === "on" ? "adaptive" : "disabled" } } };
    },
  },
  openai: {
    create: (id, { apiKey, baseURL }) => createOpenAI({ apiKey, baseURL })(id),
    providerOptions({ reasoning, effort }) {
      if (reasoning?.via !== "effort" || !effort) return undefined;
      return { openai: { reasoningEffort: effort } };
    },
  },
  "openai-compatible": {
    create(id, { apiKey, baseURL, providerName }) {
      if (!baseURL) throw new Error(`${providerName} needs a base URL.`);
      return createOpenAICompatible({ name: "openaiCompatible", apiKey, baseURL })(id);
    },
    providerOptions({ reasoning, effort }) {
      // Most compatible servers ignore unknown options, and those that support effort use this field.
      if (reasoning?.via !== "effort" || !effort) return undefined;
      return { openaiCompatible: { reasoningEffort: effort } };
    },
  },
};

/** Builds the callable model for a config. Throws a user-readable error when no key can be found. */
export function resolveModel(
  config: ModelConfig,
  keys: ModelKeys = {},
  env: NodeJS.ProcessEnv = process.env,
): ResolvedModel {
  const found = findApiKey(config, keys, env);
  if (!found) {
    const hint = config.envKey ? ` Add one in Settings or set ${config.envKey}.` : " Add one in Settings.";
    throw new Error(`No API key for ${config.providerName}.${hint}`);
  }
  const adapter = ADAPTERS[config.adapter];
  const effort = validEffort(config.reasoning, config.effort);
  const model = adapter.create(config.modelId, {
    apiKey: found.key,
    baseURL: keys.baseURL || config.baseURL,
    providerName: config.providerName,
  });
  return {
    model,
    label: `${config.providerName}: ${config.name}`,
    contextWindow: config.contextWindow,
    providerOptions: adapter.providerOptions({ ...config, effort }),
  };
}

/** Builds a config for a catalog model, starting at its lowest reasoning effort. */
export function configFromCatalog(catalog: Catalog, providerId: string, modelId: string): ModelConfig | undefined {
  const provider = catalog[providerId];
  const model = provider?.models.find((m) => m.id === modelId);
  if (!provider || !model) return undefined;
  return {
    id: `${provider.id}/${model.id}`,
    source: "catalog",
    providerId: provider.id,
    providerName: provider.name,
    modelId: model.id,
    name: model.name,
    adapter: provider.adapter,
    baseURL: provider.baseURL,
    envKey: provider.env[0],
    contextWindow: model.contextWindow,
    maxOutput: model.maxOutput,
    reasoning: model.reasoning,
    effort: defaultEffort(model.reasoning),
  };
}

export interface CustomModelInput {
  name: string;
  modelId: string;
  adapter: AdapterId;
  baseURL?: string;
  contextWindow: number;
  /** Reasoning levels the model accepts, lowest first; empty for none. `toggle` for an on/off switch. */
  reasoning: string[] | "toggle";
}

/** Builds a config for a model the user described by hand. `id` must be unique among their models. */
export function configFromCustom(id: string, input: CustomModelInput): ModelConfig {
  const reasoning: ReasoningControl | null =
    input.reasoning === "toggle"
      ? { via: "toggle", levels: ["off", "on"] }
      : input.reasoning.length > 0
        ? { via: "effort", levels: input.reasoning }
        : null;
  return {
    id,
    source: "custom",
    providerId: "custom",
    providerName: "Custom",
    modelId: input.modelId,
    name: input.name,
    adapter: input.adapter,
    baseURL: input.baseURL || undefined,
    contextWindow: input.contextWindow,
    maxOutput: 0,
    reasoning,
    effort: defaultEffort(reasoning),
  };
}

/** What `--model` picks when it names only a provider. */
export const DEFAULT_MODELS: Record<string, string> = {
  anthropic: "claude-sonnet-5-5",
  openai: "gpt-5.5",
};

/**
 * Turns "anthropic", "openai/gpt-5.5" or "anthropic:claude-sonnet-5-5" into a config.
 * With no spec, picks the first preset provider whose key is in the environment.
 * A model the catalog doesn't list is still tried with default limits, since new models appear constantly.
 */
export function modelFromSpec(
  catalog: Catalog,
  spec: string | undefined,
  keys: ModelKeys = {},
  env: NodeJS.ProcessEnv = process.env,
): ModelConfig {
  let providerId: string;
  let modelId: string | undefined;

  if (spec) {
    const cut = spec.search(/[:/]/);
    providerId = cut === -1 ? spec : spec.slice(0, cut);
    modelId = cut === -1 ? undefined : spec.slice(cut + 1) || undefined;
    if (!catalog[providerId]) {
      throw new Error(`Unknown provider "${providerId}". Known providers: ${Object.keys(catalog).join(", ")}.`);
    }
  } else {
    const found = Object.keys(DEFAULT_MODELS).find(
      (p) => catalog[p] && findApiKey({ providerId: p, envKey: catalog[p]!.env[0] }, keys, env),
    );
    if (!found)
      throw new Error("No API key found. Add a provider key or set e.g. ANTHROPIC_API_KEY or OPENAI_API_KEY.");
    providerId = found;
  }

  const provider = catalog[providerId]!;
  modelId ??= DEFAULT_MODELS[providerId] ?? provider.models[0]?.id;
  if (!modelId) throw new Error(`${provider.name} has no models listed. Use ${providerId}:<model>.`);

  const known = configFromCatalog(catalog, providerId, modelId);
  if (known) return known;
  return {
    id: `${providerId}/${modelId}`,
    source: "catalog",
    providerId,
    providerName: provider.name,
    modelId,
    name: modelId,
    adapter: provider.adapter,
    baseURL: provider.baseURL,
    envKey: provider.env[0],
    contextWindow: 200_000,
    maxOutput: 0,
    reasoning: null,
    effort: null,
  };
}
