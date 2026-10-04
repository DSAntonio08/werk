import { describeProposal, describeQuestions } from "@rokura/protocol";
import { CheckIcon, ChevronRightIcon, SpinnerIcon, XIcon } from "@/components/icons";
import { McpLogo } from "@/features/mcp";
import { cn } from "@/lib/utils";
import { type ActivityItem, activityLabel } from "./group-items";
import { ToolRow } from "./tool-row";
import type { Item } from "./transcript-reducer";

export function ActivityGroup({ items }: { items: ActivityItem[] }) {
  const tools = items.filter((i): i is Extract<Item, { kind: "tool" }> => i.kind === "tool");
  const running = tools.some((t) => t.status === "running");
  const failed = tools.filter((t) => t.status === "error").length;
  return (
    <details className="group/activity">
      <summary className="flex cursor-pointer list-none items-center gap-1.5 rounded-(--radius-sm) px-1.5 py-[3px] type-small text-muted-soft transition-[color] duration-(--duration-fast) ease-(--ease-out) hover:text-ink [&::-webkit-details-marker]:hidden">
        <ChevronRightIcon
          size={12}
          className="shrink-0 transition-transform duration-(--duration-fast) ease-(--ease-out) group-open/activity:rotate-90"
        />
        <span className="inline-flex min-w-0 items-center gap-1.5">
          {activityLabel(items).map((part, i) => (
            <span key={part.text} className="inline-flex items-center gap-1.5">
              {i > 0 && <span className="-ml-1.5">,</span>}
              {part.mcp ? (
                <>
                  <McpLogo server={part.mcp.server} />
                  <span>
                    <span className="text-muted-ink">{part.mcp.server}</span> {part.mcp.tool}
                    {part.mcp.count > 1 && <span className="ml-1 tabular-nums opacity-70">×{part.mcp.count}</span>}
                  </span>
                </>
              ) : (
                part.text
              )}
            </span>
          ))}
        </span>
        {running ? (
          <span className="inline-flex items-center type-caption text-muted-soft">
            <SpinnerIcon size={11} />
          </span>
        ) : failed > 0 ? (
          <span className="inline-flex items-center type-caption text-error-ink">{failed} failed</span>
        ) : null}
      </summary>
      <div className="mt-0.5 mb-1 ml-[11px] border-l border-hairline pl-2">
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
    <div className="type-small">
      <div className="flex items-center gap-2 py-1.5 pr-2.5 pl-1.5 text-muted-ink">
        <span
          className={cn(
            "inline-flex size-5 shrink-0 items-center justify-center rounded-full",
            item.status === "approved" ? "bg-surface-card text-muted-ink" : "bg-warning-soft text-warning-ink",
          )}
        >
          {item.status === "approved" ? <CheckIcon size={12} /> : <XIcon size={12} />}
        </span>
        <span className="font-sans text-[12.5px] text-ink">{verdict}</span>
        {action.kind === "mcp" ? (
          <span className="inline-flex min-w-0 flex-1 items-center gap-1.5 text-[12.5px]">
            <McpLogo server={action.server} />
            <span className="truncate">{action.tool}</span>
          </span>
        ) : action.kind === "app" ? (
          <span className="min-w-0 flex-1 truncate text-[12.5px]">{describeProposal(action.proposal)}</span>
        ) : action.kind === "question" ? (
          <span className="min-w-0 flex-1 truncate text-[12.5px]">{describeQuestions(action.questions)}</span>
        ) : (
          <span className="min-w-0 flex-1 truncate font-mono text-[12px]">
            {action.kind === "exec" ? action.command : action.path}
          </span>
        )}
      </div>
    </div>
  );
}
