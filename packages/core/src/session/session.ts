import { randomUUID } from "node:crypto";
import {
  type ApprovalPolicy,
  type Attachment,
  ClientMsg,
  type CoreEvent,
  type CoreEventInput,
  type MessageIntent,
  type PendingAction,
  type Usage,
} from "@rokura/protocol";
import type { Sandbox } from "@rokura/sandbox";
import { type LanguageModel, type ModelMessage, streamText, type ToolResultPart } from "ai";
import { contextBreakdown, type PromptSizes, promptSizes, toolSizes } from "../context/context-breakdown.ts";
import { buildSystemPrompt, type PromptSection } from "../context/system-prompt.ts";
import type { ProviderOptions } from "../models/model-config.ts";
import type { Gate, ToolContext, ToolResult } from "../tools/define-tool.ts";
import { builtinTools, modelToolSet, type Tools } from "../tools/registry.ts";
import { type AttachmentReader, type ModelInputs, resolveAttachments, userContent } from "./attachments.ts";

/** Cap on tool output copied into events, so large reads don't flood clients. */
const MAX_EVENT_OUTPUT = 50_000;

export interface SessionOptions {
  model: LanguageModel;
  /** Provider-specific request options, e.g. the reasoning effort. */
  providerOptions?: ProviderOptions;
  sandbox: Sandbox;
  policy?: ApprovalPolicy;
  /** Maximum model calls per user turn. */
  maxSteps?: number;
  id?: string;
  /** Conversation to resume, as previously read from `history`. */
  history?: ModelMessage[];
  /** `seq` of the first event, so a resumed session continues its numbering. */
  firstSeq?: number;
  /** Tools beyond the built-in ones, such as MCP tools, loaded when the first turn starts. */
  loadTools?: () => Promise<ExtraTools>;
  /** Reads attached files. Without it, messages with attachments are refused. */
  readAttachment?: AttachmentReader;
  /** What the model accepts beyond text; other attachments reach it as text or as a note naming the file. */
  modelInputs?: ModelInputs;
  onEvent: (event: CoreEvent) => void;
}

export interface ExtraTools {
  tools: Tools;
  /** What the model should know about where these tools come from, placed in the system prompt by slot. */
  sections?: PromptSection[];
}

const NO_EXTRA_TOOLS: ExtraTools = { tools: {} };

/** Several sources of extra tools as one. */
export function mergeExtraTools(...parts: ExtraTools[]): ExtraTools {
  const sections = parts.flatMap((p) => p.sections ?? []);
  return { tools: Object.assign({}, ...parts.map((p) => p.tools)), ...(sections.length ? { sections } : {}) };
}

type ApprovalDecision = { approved: boolean; note?: string; revised?: PendingAction };

interface PendingCall {
  toolCallId: string;
  toolName: string;
  input: unknown;
  error?: string;
}

export class Session {
  readonly id: string;
  private readonly opts: Required<
    Omit<
      SessionOptions,
      "id" | "history" | "firstSeq" | "providerOptions" | "loadTools" | "readAttachment" | "modelInputs"
    >
  > &
    Pick<SessionOptions, "providerOptions" | "loadTools" | "readAttachment" | "modelInputs">;
  private readonly messages: ModelMessage[] = [];
  private readonly approvals = new Map<string, (d: ApprovalDecision) => void>();
  private tools: Tools = builtinTools;
  private systemPrompt: string | undefined;
  private promptSizes: PromptSizes | undefined;
  private toolsStale = false;
  private abort: AbortController | undefined;
  private seq: number;

  constructor({ id, history, firstSeq, ...opts }: SessionOptions) {
    this.id = id ?? randomUUID();
    this.opts = { policy: "ask", maxSteps: 50, ...opts };
    this.seq = firstSeq ?? 0;
    if (history) {
      this.messages.push(...history);
      this.repairHistory();
    }
  }

  get running(): boolean {
    return this.abort !== undefined;
  }

  /** The conversation so far, in a form that can be passed back as `history`. */
  get history(): readonly ModelMessage[] {
    return this.messages;
  }

  /** Entry point for all client messages, regardless of transport. */
  async handle(raw: unknown): Promise<void> {
    const msg = ClientMsg.parse(raw);
    switch (msg.type) {
      case "session.message":
        return this.runTurn(msg.text, msg.attachments ?? [], msg.intent);
      case "approval.respond":
        this.approvals.get(msg.requestId)?.({
          approved: msg.decision === "approve",
          note: msg.note,
          revised: msg.revised,
        });
        this.approvals.delete(msg.requestId);
        return;
      case "session.cancel":
        this.cancel();
        return;
    }
  }

  /** Loads the extra tools and their prompt sections again when the next turn starts, e.g. after MCP servers changed. */
  reloadTools(): void {
    this.toolsStale = true;
  }

  cancel(): void {
    this.abort?.abort();
    for (const resolve of this.approvals.values()) resolve({ approved: false, note: "Cancelled by user" });
    this.approvals.clear();
  }

  private emit(event: CoreEventInput): void {
    this.opts.onEvent({ ...event, sessionId: this.id, seq: this.seq++ } as CoreEvent);
  }

  private async runTurn(text: string, attachments: Attachment[], intent?: MessageIntent): Promise<void> {
    if (this.running) throw new Error("A turn is already running in this session");
    const read = this.opts.readAttachment;
    if (attachments.length && !read) throw new Error("This session can't receive attachments");
    const abort = new AbortController();
    this.abort = abort;
    const usage: Usage = { inputTokens: 0, outputTokens: 0 };
    const startedAt = Date.now();
    const durationMs = () => Date.now() - startedAt;

    this.emit({
      type: "turn.started",
      at: startedAt,
      text,
      ...(attachments.length ? { attachments } : {}),
      ...(intent ? { intent } : {}),
    });

    try {
      const inputs = this.opts.modelInputs ?? { image: true, pdf: false };
      this.messages.push({ role: "user", content: read ? await userContent(text, attachments, read, inputs) : text });
      if (!this.systemPrompt || this.toolsStale) {
        this.toolsStale = false;
        const extra = await (this.opts.loadTools?.() ?? NO_EXTRA_TOOLS);
        const built = await buildSystemPrompt(this.opts.sandbox, this.opts.policy, extra.sections);
        this.tools = { ...extra.tools, ...builtinTools };
        this.systemPrompt = built.prompt;
        const prompt = promptSizes(built, extra.sections);
        const toolParts = toolSizes(this.tools);
        this.promptSizes = {
          ...prompt,
          ...toolParts,
          // The skills and MCP prompt sections count with the tool definitions they describe.
          skills: (prompt.skills ?? 0) + (toolParts.skills ?? 0),
          mcp: (prompt.mcp ?? 0) + (toolParts.mcp ?? 0),
        };
      }

      for (let step = 0; step < this.opts.maxSteps; step++) {
        const calls = await this.modelStep(abort.signal, usage);
        if (calls.length === 0) {
          this.emit({ type: "turn.finished", status: "completed", usage, durationMs: durationMs() });
          return;
        }
        const results: ToolResultPart[] = [];
        for (const call of calls) results.push(await this.runTool(call, abort.signal));
        this.messages.push({ role: "tool", content: results });
      }
      this.emit({ type: "turn.finished", status: "step-limit", usage, durationMs: durationMs() });
    } catch (err) {
      this.repairHistory();
      if (abort.signal.aborted)
        this.emit({ type: "turn.finished", status: "cancelled", usage, durationMs: durationMs() });
      else
        this.emit({
          type: "turn.finished",
          status: "failed",
          error: errorMessage(err),
          usage,
          durationMs: durationMs(),
        });
    } finally {
      this.abort = undefined;
    }
  }

  /** One model call. Streams text to the client and returns the tool calls the model made. */
  private async modelStep(signal: AbortSignal, usage: Usage): Promise<PendingCall[]> {
    const result = streamText({
      model: this.opts.model,
      providerOptions: withCacheKey(this.opts.providerOptions, this.id),
      system: this.systemPrompt,
      messages: this.opts.readAttachment
        ? await resolveAttachments(this.messages, this.opts.readAttachment)
        : this.messages,
      tools: modelToolSet(this.tools),
      abortSignal: signal,
    });

    const calls: PendingCall[] = [];
    let streamError: unknown;
    for await (const part of result.fullStream) {
      switch (part.type) {
        case "text-delta":
          this.emit({ type: "assistant.delta", text: part.text });
          break;
        case "tool-call":
          calls.push({
            toolCallId: part.toolCallId,
            toolName: part.toolName,
            input: part.input,
            error: part.invalid ? errorMessage(part.error) : undefined,
          });
          break;
        case "finish": {
          const input = part.totalUsage.inputTokens ?? 0;
          const output = part.totalUsage.outputTokens ?? 0;
          usage.inputTokens += input;
          usage.outputTokens += output;
          // Each call resends the whole conversation, so this call's input plus its reply is the context size.
          if (input > 0) {
            this.emit({
              type: "context.updated",
              contextTokens: input + output,
              breakdown: contextBreakdown(this.promptSizes ?? { system: 0, rules: 0 }, this.messages, input, output),
              step: {
                inputTokens: input,
                outputTokens: output,
                cacheReadTokens: part.totalUsage.inputTokenDetails?.cacheReadTokens ?? 0,
                cacheWriteTokens: part.totalUsage.inputTokenDetails?.cacheWriteTokens ?? 0,
              },
            });
          }
          break;
        }
        case "error":
          streamError ??= part.error;
          break;
      }
    }
    if (signal.aborted) throw new Error("aborted");
    if (streamError) throw streamError;

    const responseMessages = await result.responseMessages;
    this.messages.push(...responseMessages);

    // The SDK already answers some invalid calls itself; don't answer those twice.
    const answered = new Set(
      responseMessages.flatMap((m) =>
        m.role === "tool" ? m.content.flatMap((p) => (p.type === "tool-result" ? [p.toolCallId] : [])) : [],
      ),
    );
    return calls.filter((c) => !answered.has(c.toolCallId));
  }

  private async runTool(call: PendingCall, signal: AbortSignal): Promise<ToolResultPart> {
    const { toolCallId, toolName } = call;
    const reply = (output: ToolResultPart["output"]): ToolResultPart => ({
      type: "tool-result",
      toolCallId,
      toolName,
      output,
    });
    const finish = (r: ToolResult) => {
      const output =
        r.output.length > MAX_EVENT_OUTPUT ? `${r.output.slice(0, MAX_EVENT_OUTPUT)}\n[truncated]` : r.output;
      this.emit({ type: "tool.finished", callId: toolCallId, ok: r.ok, summary: r.summary, output });
      return reply({ type: "text", value: r.output });
    };

    this.emit({ type: "tool.started", callId: toolCallId, tool: toolName, input: call.input });

    const def = Object.hasOwn(this.tools, toolName) ? this.tools[toolName] : undefined;
    if (!def) return finish(failure(`Unknown tool "${toolName}"`));
    if (call.error) return finish(failure(`Invalid arguments: ${call.error}`));

    const parsed = def.parse(call.input);
    if (!parsed.ok) return finish(failure(`Invalid arguments: ${parsed.error}`));
    const { input } = parsed;

    const ctx: ToolContext = {
      sandbox: this.opts.sandbox,
      policy: this.opts.policy,
      signal,
      onOutput: (chunk) => this.emit({ type: "tool.output", callId: toolCallId, chunk }),
    };

    try {
      const gate = def.approval ? await def.approval(input, ctx) : null;
      if (gate?.decision === "deny") {
        this.emit({ type: "tool.finished", callId: toolCallId, ok: false, summary: "Blocked by read-only policy" });
        return reply({
          type: "execution-denied",
          reason: `The "${this.opts.policy}" approval policy does not allow this action.`,
        });
      }
      if (gate?.decision === "ask") {
        const decision = await this.requestApproval(gate, toolCallId);
        if (!decision.approved) {
          this.emit({ type: "tool.finished", callId: toolCallId, ok: false, summary: "Rejected by user" });
          const note = decision.note ? ` User's note: ${decision.note}` : "";
          return reply({ type: "execution-denied", reason: `The user rejected this action.${note}` });
        }
        ctx.approved = decision.action;
      }
      return finish(await def.run(input, ctx));
    } catch (err) {
      if (signal.aborted) throw err;
      return finish(failure(errorMessage(err)));
    }
  }

  /** Asks the client about a gated call. Resolves with the action to run, which the user may have changed. */
  private requestApproval(
    gate: Gate,
    callId: string,
  ): Promise<{ approved: false; note?: string } | { approved: true; action: PendingAction }> {
    const requestId = randomUUID();
    return new Promise((resolve) => {
      this.approvals.set(requestId, ({ approved, note, revised }) => {
        if (!approved) {
          this.emit({ type: "approval.resolved", requestId, approved });
          return resolve({ approved, note });
        }
        let action = gate.action;
        if (revised && gate.revise) {
          try {
            action = gate.revise(revised);
          } catch (err) {
            this.emit({ type: "approval.resolved", requestId, approved: false });
            return resolve({ approved: false, note: `The changed request was invalid: ${errorMessage(err)}` });
          }
        }
        const changed = action !== gate.action;
        this.emit({ type: "approval.resolved", requestId, approved, ...(changed ? { action } : {}) });
        resolve({ approved, action });
      });
      this.emit({ type: "approval.request", requestId, callId, action: gate.action });
    });
  }

  /**
   * After a failed or cancelled turn, or when resuming an interrupted one, drop an unanswered trailing assistant message so the
   * history stays valid (every tool call must have a result) for the next turn.
   */
  private repairHistory(): void {
    const last = this.messages.at(-1);
    const hasToolCalls =
      last?.role === "assistant" && Array.isArray(last.content) && last.content.some((p) => p.type === "tool-call");
    if (hasToolCalls) this.messages.pop();
  }
}

function failure(message: string): ToolResult {
  return { ok: false, output: `Error: ${message}`, summary: message };
}

function errorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  return typeof err === "string" ? err : JSON.stringify(err);
}

/**
 * OpenAI caches long prompts by itself, but spreads requests over machines; a per-thread key keeps a thread's calls on the
 * machine that holds its cache. Options are keyed by provider, so other providers ignore it.
 */
function withCacheKey(options: ProviderOptions | undefined, threadId: string): ProviderOptions {
  return { ...options, openai: { promptCacheKey: threadId, ...options?.openai } };
}
