import type { ApprovalPolicy } from "@rokura/protocol";
import type { Sandbox } from "@rokura/sandbox";
import type { ExtraTools } from "../session/session.ts";
import { builtinTools } from "../tools/registry.ts";
import { buildSystemPrompt } from "./system-prompt.ts";

/** What every model request starts with, before the conversation: the system prompt and the tool definitions. */
export interface RequestPreamble {
  system: string;
  tools: { name: string; description: string; schema: unknown }[];
}

/** The system prompt and tool definitions a session sends with each model call, for showing what the model sees. */
export async function requestPreamble(
  sandbox: Sandbox,
  policy: ApprovalPolicy,
  extra: ExtraTools,
): Promise<RequestPreamble> {
  const built = await buildSystemPrompt(sandbox, policy, extra.sections);
  const tools = { ...extra.tools, ...builtinTools };
  return {
    system: built.prompt,
    tools: Object.entries(tools).map(([name, t]) => ({ name, description: t.description, schema: t.jsonSchema })),
  };
}
