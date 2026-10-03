import { parseMcpToolName } from "@rokura/protocol";
import type { Item } from "./transcript-reducer";

export type ActivityItem = Extract<Item, { kind: "tool" | "approval" }>;

export type Grouped = Exclude<Item, { kind: "tool" }> | { kind: "activity"; id: string; items: ActivityItem[] };

/** Folds runs of tool calls (and already-answered approvals) into one collapsible line; pending approvals stay prominent. */
export function groupItems(items: Item[]): Grouped[] {
  const out: Grouped[] = [];
  for (const item of items) {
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

/** One piece of a group's summary; MCP calls carry their server so it can show its logo. */
export type LabelPart = { text: string; mcp?: { server: string; tool: string; count: number } };

export function activityLabel(items: ActivityItem[]): LabelPart[] {
  const counts = new Map<string, number>();
  for (const i of items) if (i.kind === "tool") counts.set(i.tool, (counts.get(i.tool) ?? 0) + 1);
  const parts = [...counts].map(([tool, n]): LabelPart => {
    const mcp = parseMcpToolName(tool);
    if (mcp) return { text: `${mcp.server} ${mcp.tool}`, mcp: { ...mcp, count: n } };
    const [verb, noun] = TOOL_VERBS[tool] ?? [tool.replace(/_/g, " "), "time"];
    return { text: `${verb} ${n} ${noun}${n === 1 ? "" : "s"}` };
  });
  if (parts.length === 0) return [{ text: "Reviewed changes" }];
  const first = parts[0]!;
  if (!first.mcp) parts[0] = { text: first.text.charAt(0).toUpperCase() + first.text.slice(1) };
  return parts;
}
