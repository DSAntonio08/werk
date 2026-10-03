import { useState } from "react";
import { CodePre } from "@/components/code-block";
import { ShieldIcon, TerminalIcon } from "@/components/icons";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import type { Item } from "./transcript-reducer";

export function ApprovalCard({
  item,
  onAnswer,
}: {
  item: Extract<Item, { kind: "approval" }>;
  onAnswer: (requestId: string, approved: boolean, note?: string) => void;
}) {
  const [note, setNote] = useState("");
  const { action } = item;
  const pending = item.status === "pending";

  return (
    <div className={cn("approval", `approval-${item.status}`)}>
      <div className="approval-header">
        <span className="approval-icon">
          {action.kind === "exec" ? <TerminalIcon size={12} /> : <ShieldIcon size={12} />}
        </span>
        <span className="approval-title">
          {action.kind === "exec" ? "Run this command?" : `${pending ? "Apply" : "Change to"} ${action.path}`}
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
        <CodePre className="code">{action.command}</CodePre>
      ) : (
        <CodePre className="code">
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
        <div className="approval-actions">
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
