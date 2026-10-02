import { createAnthropic } from "@ai-sdk/anthropic";
import type { Adapter } from "./adapter.ts";

export const anthropic: Adapter = {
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
};
