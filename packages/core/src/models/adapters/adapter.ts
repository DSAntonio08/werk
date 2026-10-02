import type { LanguageModel } from "ai";
import type { ModelConfig, ProviderOptions } from "../model-config.ts";

/** How Rokura talks to one family of provider APIs. */
export interface Adapter {
  create(modelId: string, opts: { apiKey: string; baseURL?: string; providerName: string }): LanguageModel;
  /** Translates the chosen level into the provider's own request options. */
  providerOptions(config: ModelConfig): ProviderOptions | undefined;
}
