import type { ApprovalPolicy, ContextBreakdown } from "@rokura/protocol";
import type { Sandbox } from "@rokura/sandbox";
import type { ModelMessage } from "ai";
import { toolDefinitionChars } from "../tools/registry.ts";
import { buildSystemPrompt } from "./system-prompt.ts";

export interface PromptSizes {
  /** System prompt characters, excluding project rules. */
  system: number;
  /** Characters from project rule files such as AGENTS.md. */
  rules: number;
  /** Characters of tool definitions; the built-in tools when absent. */
  tools?: number;
}

/** Split a measured prompt into the slices shown in the context panel. The parts sum to input + output. */
export function contextBreakdown(
  sizes: PromptSizes,
  messages: readonly ModelMessage[],
  input: number,
  output: number,
): ContextBreakdown {
  const toolChars = sizes.tools ?? toolDefinitionChars();
  const shares = allocate(input, [sizes.system, sizes.rules, toolChars, textLength(messages)]);
  return {
    system: shares[0] ?? 0,
    rules: shares[1] ?? 0,
    tools: shares[2] ?? 0,
    conversation: (shares[3] ?? 0) + output,
  };
}

/** Breakdown for a saved conversation whose total was recorded before breakdowns existed. */
export async function estimateContextBreakdown(
  sandbox: Sandbox,
  policy: ApprovalPolicy,
  messages: readonly ModelMessage[],
  contextTokens: number,
): Promise<ContextBreakdown> {
  const built = await buildSystemPrompt(sandbox, policy);
  return contextBreakdown(promptSizes(built), messages, contextTokens, 0);
}

export function promptSizes(built: { prompt: string; instructionChars: number }): PromptSizes {
  return { system: Math.max(0, built.prompt.length - built.instructionChars), rules: built.instructionChars };
}

/** Spread `total` across weights, keeping the sum exact. A zero weight stays zero. */
function allocate(total: number, weights: number[]): number[] {
  const safe = weights.map((w) => Math.max(0, w));
  const sum = safe.reduce((n, w) => n + w, 0);
  if (total <= 0 || sum <= 0) return safe.map(() => 0);
  const exact = safe.map((w) => (w / sum) * total);
  const floors = exact.map((n) => Math.floor(n));
  let leftover = total - floors.reduce((n, v) => n + v, 0);
  const order = exact.map((n, i) => ({ i, frac: n - floors[i]! })).sort((a, b) => b.frac - a.frac);
  for (const { i } of order) {
    if (leftover <= 0) break;
    if (safe[i] === 0) continue;
    floors[i]! += 1;
    leftover -= 1;
  }
  return floors;
}

function textLength(messages: readonly ModelMessage[]): number {
  return messages.reduce((n, message) => {
    const content = message.content;
    return n + (typeof content === "string" ? content.length : JSON.stringify(content).length);
  }, 0);
}
