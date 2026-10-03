import { useState } from "react";
import { CodePre } from "@/components/code-block";
import { ShieldIcon, TerminalIcon } from "@/components/icons";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { McpLogo } from "@/features/mcp";
import { cn } from "@/lib/utils";
import type { Answer, Item } from "./transcript-reducer";

export function ApprovalCard({ item, onAnswer }: { item: Extract<Item, { kind: "approval" }>; onAnswer: Answer }) {
  const [note, setNote] = useState("");
  const { action } = item;
  const pending = item.status === "pending";
  // App proposals have their own cards; see ProposalCard.
  if (action.kind === "app") return null;

  return (
    <div
      className={cn(
        "flex flex-col gap-2 rounded-(--radius-control) border border-hairline bg-surface px-3 py-2.5",
        item.status === "pending" && "border-[color-mix(in_srgb,var(--color-attention)_45%,var(--color-hairline))]",
        item.status === "rejected" && "opacity-65",
      )}
    >
      <div className="flex items-center gap-2">
        <span className="inline-flex size-[22px] shrink-0 items-center justify-center rounded-(--radius-control) bg-surface-soft text-muted-ink">
          {action.kind === "exec" ? (
            <TerminalIcon size={12} />
          ) : action.kind === "mcp" ? (
            <McpLogo server={action.server} size={16} />
          ) : (
            <ShieldIcon size={12} />
          )}
        </span>
        <span className="min-w-0 flex-1 truncate type-body-strong">
          {action.kind === "exec"
            ? "Run this command?"
            : action.kind === "mcp"
              ? `Use ${action.tool} from ${action.server}?`
              : `${pending ? "Apply" : "Change to"} ${action.path}`}
        </span>
        {pending ? (
          <Badge variant="warning">Needs approval</Badge>
        ) : (
          <Badge variant={item.status === "approved" ? "success" : "secondary"}>
            {item.status === "approved" ? "Approved" : "Rejected"}
          </Badge>
        )}
      </div>
      {action.kind === "exec" ? (
        <CodePre className="px-2.5 py-2">{action.command}</CodePre>
      ) : action.kind === "mcp" ? (
        <CodePre className="px-2.5 py-2">{JSON.stringify(action.input, null, 2)}</CodePre>
      ) : (
        <CodePre className="px-2.5 py-2">
          {action.preview.split("\n").map((line, i) => (
            <div
              // biome-ignore lint/suspicious/noArrayIndexKey: diff lines repeat and never reorder
              key={i}
              className={cn(
                line.startsWith("+ ") && "bg-success-soft text-success-ink",
                line.startsWith("- ") && "bg-error-soft text-error-ink",
              )}
            >
              {line}
            </div>
          ))}
        </CodePre>
      )}
      {pending && (
        <div className="flex gap-2">
          <Input
            className="min-w-0 flex-1"
            placeholder="Optional feedback if rejecting…"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && onAnswer(item.id, false, note || undefined)}
          />
          <Button variant="outline" size="sm" onClick={() => onAnswer(item.id, false, note || undefined)}>
            Reject
          </Button>
          <Button size="sm" onClick={() => onAnswer(item.id, true)} autoFocus>
            Approve
          </Button>
        </div>
      )}
    </div>
  );
}
