import type { ApprovalPolicy, PendingAction } from "@rokura/protocol";
import type { Sandbox } from "@rokura/sandbox";
import type { z } from "zod";
import type { Decision } from "../policy/approval-policy.ts";

export interface ToolContext {
  sandbox: Sandbox;
  policy: ApprovalPolicy;
  signal: AbortSignal;
  onOutput: (chunk: string) => void;
}

export interface ToolResult {
  ok: boolean;
  /** Full text returned to the model. */
  output: string;
  /** One-line summary for UIs. */
  summary: string;
}

export interface ToolDef<S extends z.ZodType> {
  description: string;
  schema: S;
  /** Returns the action to approve, or null if the call never needs approval. */
  approval?: (input: z.infer<S>, ctx: ToolContext) => Promise<{ decision: Decision; action: PendingAction } | null>;
  run: (input: z.infer<S>, ctx: ToolContext) => Promise<ToolResult>;
}

export const defineTool = <S extends z.ZodType>(def: ToolDef<S>) => def;

export const ok = (output: string, summary: string): ToolResult => ({ ok: true, output, summary });
export const fail = (message: string): ToolResult => ({ ok: false, output: `Error: ${message}`, summary: message });

export function clip(s: string, max: number): string {
  return s.length > max ? `${s.slice(0, max)}\n…` : s;
}
