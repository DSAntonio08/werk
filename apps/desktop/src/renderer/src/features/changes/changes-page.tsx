import { ArrowLeftIcon, ChevronRightIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { FileChange } from "./file-changes";

/** A pull-request style review of every file the thread changed. */
export function ChangesPage({ changes, onBack }: { changes: FileChange[]; onBack: () => void }) {
  const additions = changes.reduce((n, c) => n + c.additions, 0);
  const deletions = changes.reduce((n, c) => n + c.deletions, 0);
  return (
    <div className="mx-auto flex w-full max-w-(--content-width) flex-col gap-4 px-6 py-6">
      <div className="flex items-center gap-3">
        <Button variant="ghost" size="sm" onClick={onBack}>
          <ArrowLeftIcon />
          Back to thread
        </Button>
        <div className="ml-auto type-small text-muted-ink">
          {changes.length} {changes.length === 1 ? "file" : "files"} changed{" "}
          <span className="font-mono text-success-ink">+{additions}</span>{" "}
          <span className="font-mono text-error-ink">−{deletions}</span>
        </div>
      </div>
      {changes.map((change) => (
        <FileDiff key={change.path} change={change} />
      ))}
    </div>
  );
}

function FileDiff({ change }: { change: FileChange }) {
  return (
    <details open className="group/file overflow-hidden rounded-[10px] border border-hairline bg-surface">
      <summary className="flex cursor-pointer list-none items-center gap-2 border-b border-hairline bg-surface-soft px-3 py-2 type-small [&::-webkit-details-marker]:hidden group-not-open/file:border-b-0">
        <ChevronRightIcon size={14} className="shrink-0 text-muted-ink transition-[rotate] group-open/file:rotate-90" />
        <span className="min-w-0 flex-1 truncate font-mono text-[12.5px] text-ink">{change.path}</span>
        {change.written && (
          <span className="rounded-full bg-surface-card px-2 text-[11px] text-muted-ink">written</span>
        )}
        <span className="font-mono text-[12px] text-success-ink">+{change.additions}</span>
        <span className="font-mono text-[12px] text-error-ink">−{change.deletions}</span>
      </summary>
      <div className="overflow-x-auto font-mono text-[12px]/[1.55]">
        {change.hunks.map((hunk, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: static list of hunks
          <div key={i} className={cn(i > 0 && "border-t border-hairline")}>
            {hunk.removed.map((text, j) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: static list of lines
              <Row key={`-${j}`} sign="-" text={text} />
            ))}
            {hunk.added.map((text, j) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: static list of lines
              <Row key={`+${j}`} sign="+" text={text} />
            ))}
          </div>
        ))}
      </div>
    </details>
  );
}

function Row({ sign, text }: { sign: "+" | "-"; text: string }) {
  return (
    <div
      className={cn(
        "flex w-max min-w-full whitespace-pre",
        sign === "-" ? "bg-error-soft text-error-ink" : "bg-success-soft text-success-ink",
      )}
    >
      <span className="w-8 shrink-0 text-center select-none opacity-70">{sign}</span>
      <span className="pr-3">{text}</span>
    </div>
  );
}
