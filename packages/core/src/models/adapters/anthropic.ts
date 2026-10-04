import { createAnthropic } from "@ai-sdk/anthropic";
import type { JSONObject } from "@ai-sdk/provider";
import type { ModelConfig } from "../model-config.ts";
import type { Adapter } from "./adapter.ts";

export const anthropic: Adapter = {
  create: (id, { apiKey, baseURL }) => createAnthropic({ apiKey, baseURL })(id),
  providerOptions(config) {
    // Anthropic only caches when asked. A request-level cache point makes it cache the whole prompt
    // (tools, system, messages) and move the point forward on every call.
    return { anthropic: { cacheControl: { type: "ephemeral" }, ...thinking(config) } };
  },
};

function thinking({ reasoning, effort, maxOutput }: ModelConfig): JSONObject {
  if (!reasoning || !effort) return {};
  if (reasoning.via === "effort") {
    // Models that offer xhigh/max are the ones with adaptive thinking; older effort models don't accept it.
    const adaptive = reasoning.levels.includes("xhigh") || reasoning.levels.includes("max");
    return { effort, ...(adaptive ? { thinking: { type: "adaptive" } } : {}) };
  }
  if (reasoning.via === "budget") {
    const budget = reasoning.budgets?.[reasoning.levels.indexOf(effort)];
    // Anthropic rejects a budget that isn't below the output cap.
    if (budget && (maxOutput === 0 || budget < maxOutput))
      return { thinking: { type: "enabled", budgetTokens: budget } };
    return {};
  }
  return { thinking: { type: effort === "on" ? "adaptive" : "disabled" } };
}
