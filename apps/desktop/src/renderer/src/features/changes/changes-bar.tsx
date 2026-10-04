import { FileDiffIcon } from "lucide-react";
import type { FileChange } from "./file-changes";

/** A strip above the composer summing up the thread's file changes; opens the diff view. */
export function ChangesBar({ changes, onOpen }: { changes: FileChange[]; onOpen: () => void }) {
  if (changes.length === 0) return null;
  const additions = changes.reduce((n, c) => n + c.additions, 0);
  const deletions = changes.reduce((n, c) => n + c.deletions, 0);
  return (
    <button
      type="button"
      onClick={onOpen}
      className="flex w-full items-center gap-2 rounded-[12px] border border-hairline bg-surface px-3.5 py-2 text-left type-small text-ink shadow-(--shadow-sm) transition-[background-color] duration-(--duration-fast) ease-(--ease-out) hover:bg-surface-soft"
    >
      <FileDiffIcon size={15} className="shrink-0 text-muted-ink" />
      <span className="font-medium">
        {changes.length} {changes.length === 1 ? "file" : "files"} changed
      </span>
      <span className="font-mono text-[12px] text-success-ink">+{additions}</span>
      <span className="font-mono text-[12px] text-error-ink">−{deletions}</span>
      <span className="ml-auto text-muted-ink">Review changes</span>
    </button>
  );
}
