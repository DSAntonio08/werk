import { ChevronRightIcon, FileDiffIcon } from "lucide-react";
import type { FileChange } from "./file-changes";
import { type LoadedDiff, totalStats } from "./use-file-diffs";

/** A strip above the composer summing up the thread's file changes; opens the diff view. */
export function ChangesBar({
  changes,
  diffs,
  onOpen,
}: {
  changes: FileChange[];
  diffs: Map<string, LoadedDiff>;
  onOpen: () => void;
}) {
  if (changes.length === 0) return null;
  const { additions, deletions } = totalStats(changes, diffs);
  return (
    // A tab narrower than the composer, tucked under its top edge: the extra bottom padding and negative margin
    // run beneath the composer, which covers them.
    <button
      type="button"
      onClick={onOpen}
      className="group mx-5 -mb-[18px] flex cursor-pointer items-center gap-1.5 rounded-t-[10px] border border-hairline bg-surface px-3 pt-2 pb-[18px] text-left type-caption text-ink transition-[background-color] duration-(--duration-fast) ease-(--ease-out) hover:bg-[color-mix(in_oklab,var(--color-surface),var(--color-surface-soft)_35%)]"
    >
      <FileDiffIcon size={12} className="shrink-0 text-muted-ink" />
      <span className="font-medium">
        {changes.length} {changes.length === 1 ? "file" : "files"} changed
      </span>
      <span className="font-mono text-[11px] text-success-ink">+{additions}</span>
      <span className="font-mono text-[11px] text-error-ink">−{deletions}</span>
      <span className="ml-auto inline-flex items-center gap-0.5 text-muted-ink transition-colors group-hover:text-ink">
        Review
        <ChevronRightIcon size={12} />
      </span>
    </button>
  );
}
