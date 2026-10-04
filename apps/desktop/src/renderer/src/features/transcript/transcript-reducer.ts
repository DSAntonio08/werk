import type {
  Attachment,
  ContextBreakdown,
  CoreEvent,
  MessageIntent,
  PendingAction,
  StepUsage,
  Usage,
} from "@rokura/protocol";

export type Item =
  | {
      kind: "user";
      id: string;
      text: string;
      threadId: string;
      attachments: Attachment[];
      /** Set when the app wrote the message for the user, e.g. asking the agent to commit. */
      intent?: MessageIntent;
    }
  | { kind: "assistant"; id: string; text: string }
  | {
      kind: "tool";
      id: string;
      tool: string;
      input: unknown;
      output: string;
      status: "running" | "ok" | "error";
      summary?: string;
    }
  | {
      kind: "approval";
      id: string;
      /** The tool call waiting for it. */
      callId?: string;
      /** What was asked, or what was approved when the user changed it. */
      action: PendingAction;
      status: "pending" | "approved" | "rejected";
    }
  | { kind: "notice"; id: string; tone: "info" | "error"; text: string }
  /** Marks the end of a turn; its items fold into a "Worked for…" block. */
  | { kind: "turn-end"; id: string; durationMs?: number; steps: StepUsage[] };

/** Answers an approval; `revised` carries the action as the user changed it, for actions that allow it. */
export type Answer = (requestId: string, approved: boolean, note?: string, revised?: PendingAction) => Promise<void>;

export interface Transcript {
  items: Item[];
  running: boolean;
  /** Token totals for the whole chat. */
  usage: Usage;
  /** Usage of the most recent finished turn. */
  lastTurn: Usage | null;
  /** Tokens the conversation currently occupies in the context window. */
  contextTokens: number;
  /** What fills that window. Null for threads saved before the breakdown existed. */
  contextBreakdown: ContextBreakdown | null;
  /** Every model call in the thread, for pricing it. Older threads lack these. */
  steps: StepUsage[];
  /** The model calls of the running turn. */
  turnSteps: StepUsage[];
}

export type Action =
  /** Replaces the transcript with one rebuilt from a thread's saved events. */
  { type: "load"; events: CoreEvent[] } | { type: "event"; event: CoreEvent } | { type: "error"; text: string };

export const emptyTranscript: Transcript = {
  items: [],
  running: false,
  usage: { inputTokens: 0, outputTokens: 0 },
  lastTurn: null,
  contextTokens: 0,
  contextBreakdown: null,
  steps: [],
  turnSteps: [],
};

let nextId = 0;
const localId = () => `local-${nextId++}`;

const MAX_TOOL_OUTPUT = 50_000;

export function reduce(state: Transcript, action: Action): Transcript {
  switch (action.type) {
    case "load":
      return action.events.reduce(applyEvent, emptyTranscript);
    case "error":
      return {
        ...state,
        running: false,
        items: [...state.items, { kind: "notice", id: localId(), tone: "error", text: action.text }],
      };
    case "event":
      return applyEvent(state, action.event);
  }
}

function applyEvent(state: Transcript, e: CoreEvent): Transcript {
  switch (e.type) {
    case "turn.started":
      return {
        ...state,
        running: true,
        turnSteps: [],
        items: [
          ...state.items,
          {
            kind: "user",
            id: localId(),
            text: e.text,
            threadId: e.sessionId,
            attachments: e.attachments ?? [],
            intent: e.intent,
          },
        ],
      };

    case "assistant.delta": {
      const last = state.items.at(-1);
      if (last?.kind === "assistant") {
        return { ...state, items: [...state.items.slice(0, -1), { ...last, text: last.text + e.text }] };
      }
      return { ...state, items: [...state.items, { kind: "assistant", id: localId(), text: e.text }] };
    }

    case "tool.started":
      return {
        ...state,
        items: [
          ...state.items,
          { kind: "tool", id: e.callId, tool: e.tool, input: e.input, output: "", status: "running" },
        ],
      };

    case "tool.output":
      return update(state, e.callId, (item) =>
        item.kind === "tool" ? { ...item, output: (item.output + e.chunk).slice(-MAX_TOOL_OUTPUT) } : item,
      );

    case "tool.finished":
      return update(state, e.callId, (item) =>
        item.kind === "tool"
          ? { ...item, status: e.ok ? "ok" : "error", summary: e.summary, output: e.output ?? item.output }
          : item,
      );

    case "context.updated":
      return {
        ...state,
        contextTokens: e.contextTokens,
        contextBreakdown: e.breakdown ?? null,
        ...(e.step ? { steps: [...state.steps, e.step], turnSteps: [...state.turnSteps, e.step] } : {}),
      };

    case "approval.request":
      return {
        ...state,
        items: [
          ...state.items,
          { kind: "approval", id: e.requestId, callId: e.callId, action: e.action, status: "pending" },
        ],
      };

    case "approval.resolved":
      return update(state, e.requestId, (item) =>
        item.kind === "approval"
          ? { ...item, status: e.approved ? "approved" : "rejected", action: e.action ?? item.action }
          : item,
      );

    case "turn.finished": {
      const usage = {
        inputTokens: state.usage.inputTokens + e.usage.inputTokens,
        outputTokens: state.usage.outputTokens + e.usage.outputTokens,
      };
      // Anything still pending can no longer be answered.
      const items = state.items.map(
        (item): Item =>
          item.kind === "approval" && item.status === "pending" ? { ...item, status: "rejected" } : item,
      );
      if (e.status === "failed")
        items.push({ kind: "notice", id: localId(), tone: "error", text: e.error ?? "The turn failed." });
      if (e.status === "cancelled") items.push({ kind: "notice", id: localId(), tone: "info", text: "Stopped." });
      if (e.status === "step-limit") {
        items.push({
          kind: "notice",
          id: localId(),
          tone: "info",
          text: "Stopped after reaching the step limit. Send a message to continue.",
        });
      }
      items.push({ kind: "turn-end", id: localId(), durationMs: e.durationMs, steps: state.turnSteps });
      return { ...state, items, running: false, usage, lastTurn: e.usage, turnSteps: [] };
    }
  }
}

function update(state: Transcript, id: string, fn: (item: Item) => Item): Transcript {
  return { ...state, items: state.items.map((item) => (item.id === id ? fn(item) : item)) };
}
