import { APP_TOOLS, LOAD_SKILL, parseMcpToolName } from "@rokura/protocol";
import type { Item } from "./transcript-reducer";

export type ToolItem = Extract<Item, { kind: "tool" }>;
export type ApprovalItem = Extract<Item, { kind: "approval" }>;
export type ActivityItem = ToolItem | ApprovalItem;

export type Grouped =
  | Exclude<Item, { kind: "tool" }>
  | { kind: "activity"; id: string; items: ActivityItem[] }
  /** A change to Rokura the agent proposed, with the tool call applying it. */
  | { kind: "proposal"; id: string; approval: ApprovalItem; call?: ToolItem };

/**
 * Folds runs of tool calls (and already-answered approvals) into one collapsible line; pending approvals stay
 * prominent, and proposals stay as cards that stand in for their tool call.
 */
export function groupItems(items: Item[]): Grouped[] {
  const proposalCalls = new Set(
    items.flatMap((i) => (i.kind === "approval" && i.action.kind === "app" && i.callId ? [i.callId] : [])),
  );
  const calls = new Map(
    items.flatMap((i) => (i.kind === "tool" && proposalCalls.has(i.id) ? [[i.id, i] as const] : [])),
  );
  const out: Grouped[] = [];
  for (const item of items) {
    if (item.kind === "tool" && proposalCalls.has(item.id)) continue;
    if (item.kind === "approval" && item.action.kind === "app") {
      out.push({
        kind: "proposal",
        id: item.id,
        approval: item,
        call: item.callId ? calls.get(item.callId) : undefined,
      });
      continue;
    }
    const quiet = item.kind === "tool" || (item.kind === "approval" && item.status !== "pending");
    if (!quiet) {
      out.push(item as Grouped);
      continue;
    }
    const last = out.at(-1);
    if (last?.kind === "activity") last.items.push(item as ActivityItem);
    else out.push({ kind: "activity", id: `activity-${item.id}`, items: [item as ActivityItem] });
  }
  return out;
}

export const TOOL_VERBS: Record<string, [string, string]> = {
  read_file: ["read", "file"],
  list_files: ["listed", "folder"],
  run_command: ["ran", "command"],
  search: ["searched", "time"],
  grep: ["searched", "time"],
  write_file: ["wrote", "file"],
  edit_file: ["edited", "file"],
};

/** How reads by the tools that manage Rokura are summed up; their changes show as cards instead. */
export const APP_TOOL_LABELS: Record<string, string> = {
  [APP_TOOLS.mcp]: "checked MCP servers",
  [APP_TOOLS.settings]: "checked settings",
};

/** One piece of a group's summary; MCP calls carry their server so it can show its logo. */
export type LabelPart = { text: string; mcp?: { server: string; tool: string; count: number } };

export function activityLabel(items: ActivityItem[]): LabelPart[] {
  const counts = new Map<string, number>();
  for (const i of items) if (i.kind === "tool") counts.set(i.tool, (counts.get(i.tool) ?? 0) + 1);
  const parts = [...counts].map(([tool, n]): LabelPart => {
    const mcp = parseMcpToolName(tool);
    if (mcp) return { text: `${mcp.server} ${mcp.tool}`, mcp: { ...mcp, count: n } };
    if (tool in APP_TOOL_LABELS) return { text: APP_TOOL_LABELS[tool]! };
    if (tool === LOAD_SKILL) {
      const names = new Set(items.flatMap((i) => (i.kind === "tool" && i.tool === tool ? [skillName(i.input)] : [])));
      return { text: `loaded ${names.size === 1 ? "skill" : "skills"} ${[...names].join(", ")}` };
    }
    const [verb, noun] = TOOL_VERBS[tool] ?? [tool.replace(/_/g, " "), "time"];
    return { text: `${verb} ${n} ${noun}${n === 1 ? "" : "s"}` };
  });
  if (parts.length === 0) return [{ text: "Reviewed changes" }];
  const first = parts[0]!;
  if (!first.mcp) parts[0] = { text: first.text.charAt(0).toUpperCase() + first.text.slice(1) };
  return parts;
}

function skillName(input: unknown): string {
  const name = input && typeof input === "object" ? (input as { name?: unknown }).name : undefined;
  return typeof name === "string" ? name : "skill";
}
