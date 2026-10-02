import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import type { Adapter } from "./adapter.ts";

export const openaiCompatible: Adapter = {
  create(id, { apiKey, baseURL, providerName }) {
    if (!baseURL) throw new Error(`${providerName} needs a base URL.`);
    return createOpenAICompatible({ name: "openaiCompatible", apiKey, baseURL })(id);
  },
  providerOptions({ reasoning, effort }) {
    // Most compatible servers ignore unknown options, and those that support effort use this field.
    if (reasoning?.via !== "effort" || !effort) return undefined;
    return { openaiCompatible: { reasoningEffort: effort } };
  },
};
