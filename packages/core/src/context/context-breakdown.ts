import { type ApprovalPolicy, type ContextBreakdown, LOAD_SKILL, parseMcpToolName } from "@rokura/protocol";
import type { Sandbox } from "@rokura/sandbox";
import type { ModelMessage } from "ai";
import { countAttachmentRefs, IMAGE_CHARS } from "../session/attachments.ts";
import { type Tools, toolDefinitionChars, toolDefinitionSize } from "../tools/registry.ts";
import { buildSystemPrompt, type PromptSection } from "./system-prompt.ts";

export interface PromptSizes {
  /** System prompt characters, excluding project rules. */
  system: number;
  /** Characters from project rule files such as AGENTS.md. */
  rules: number;
  /** Characters of tool definitions; the built-in tools when absent. */
  tools?: number;
  /** Characters from the skills list and the `load_skill` tool. */
  skills?: number;
  /** Characters from MCP tool definitions and the MCP prompt section, in total. */
  mcp?: number;
  /** The tool-definition part of `mcp`, per server. */
  mcpServers?: Record<string, number>;
}

/** Tool definition characters, grouped by where the tools come from. */
export function toolSizes(set: Tools): Pick<PromptSizes, "tools" | "skills" | "mcp" | "mcpServers"> {
  let tools = 0;
  let skills = 0;
  const mcpServers: Record<string, number> = {};
  for (const [name, t] of Object.entries(set)) {
    const size = toolDefinitionSize(name, t);
    const mcp = parseMcpToolName(name);
    if (mcp) mcpServers[mcp.server] = (mcpServers[mcp.server] ?? 0) + size;
    else if (name === LOAD_SKILL) skills += size;
    else tools += size;
  }
  const mcp = Object.values(mcpServers).reduce((n, v) => n + v, 0);
  return { tools, skills, mcp, mcpServers };
}

/** Split a measured prompt into the slices shown in the context panel. The parts sum to input + output. */
export function contextBreakdown(
  sizes: PromptSizes,
  messages: readonly ModelMessage[],
  input: number,
  output: number,
): ContextBreakdown {
  const toolChars = sizes.tools ?? toolDefinitionChars();
  const servers = Object.entries(sizes.mcpServers ?? {});
  const shares = allocate(input, [
    sizes.system,
    sizes.rules,
    toolChars,
    sizes.skills ?? 0,
    sizes.mcp ?? 0,
    textLength(messages),
  ]);
  const mcp = shares[4] ?? 0;
  const perServer = allocate(
    mcp,
    servers.map(([, chars]) => chars),
  );
  return {
    system: shares[0] ?? 0,
    rules: shares[1] ?? 0,
    tools: shares[2] ?? 0,
    skills: shares[3] ?? 0,
    mcp,
    mcpServers: servers
      .map(([server], i) => ({ server, tokens: perServer[i] ?? 0 }))
      .filter((s) => s.tokens > 0)
      .sort((a, b) => b.tokens - a.tokens),
    conversation: (shares[5] ?? 0) + output,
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

export function promptSizes(
  built: { prompt: string; instructionChars: number },
  sections: readonly PromptSection[] = [],
): PromptSizes {
  // Skills and MCP sections are counted with their own slices, not the system prompt's.
  const chars = (slot: PromptSection["slot"]) =>
    sections.filter((x) => x.slot === slot).reduce((n, x) => n + `# ${x.title}\n${x.body}\n\n`.length, 0);
  const skills = chars("skills");
  const mcp = chars("mcp");
  return {
    system: Math.max(0, built.prompt.length - built.instructionChars - skills - mcp),
    rules: built.instructionChars,
    skills,
    mcp,
  };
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
  const text = messages.reduce((n, message) => {
    const content = message.content;
    return n + (typeof content === "string" ? content.length : JSON.stringify(content).length);
  }, 0);
  return text + countAttachmentRefs(messages) * IMAGE_CHARS;
}
