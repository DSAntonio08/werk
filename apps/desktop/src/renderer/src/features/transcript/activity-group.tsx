import { CheckIcon, ChevronRightIcon, SpinnerIcon, XIcon } from "@/components/icons";
import { cn } from "@/lib/utils";
import { type ActivityItem, activityLabel } from "./group-items";
import { ToolRow } from "./tool-row";
import type { Item } from "./transcript-reducer";

export function ActivityGroup({ items }: { items: ActivityItem[] }) {
  const tools = items.filter((i): i is Extract<Item, { kind: "tool" }> => i.kind === "tool");
  const running = tools.some((t) => t.status === "running");
  const failed = tools.filter((t) => t.status === "error").length;
  return (
    <details className="activity">
      <summary>
        <ChevronRightIcon size={12} className="activity-chevron" />
        <span className="activity-label">{activityLabel(items)}</span>
        {running ? (
          <span className="activity-meta">
            <SpinnerIcon size={11} />
          </span>
        ) : failed > 0 ? (
          <span className="activity-meta activity-failed">{failed} failed</span>
        ) : null}
      </summary>
      <div className="activity-body">
        {items.map((item) =>
          item.kind === "tool" ? <ToolRow key={item.id} item={item} /> : <ResolvedApproval key={item.id} item={item} />,
        )}
      </div>
    </details>
  );
}

export function ResolvedApproval({ item }: { item: Extract<Item, { kind: "approval" }> }) {
  const { action } = item;
  const verdict = item.status === "approved" ? "Approved" : "Rejected";
  return (
    <div className={cn("tool", "approval-line", item.status === "rejected" && "approval-line-rejected")}>
      <div className="approval-line-row">
        <span className="tool-status">
          {item.status === "approved" ? <CheckIcon size={12} /> : <XIcon size={12} />}
        </span>
        <span className="tool-name">{verdict}</span>
        <span className="tool-detail">{action.kind === "exec" ? action.command : action.path}</span>
      </div>
    </div>
  );
}
