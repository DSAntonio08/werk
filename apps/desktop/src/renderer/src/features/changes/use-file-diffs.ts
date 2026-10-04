import type { FileDiff } from "@shared/types";
import { useEffect, useState } from "react";
import { ipcErrorMessage } from "@/lib/ipc-error";
import type { FileChange } from "./file-changes";

export type LoadedDiff = FileDiff | { error: string };
export type FileStatus = "new" | "deleted" | "modified";

export function fileStatus(diff: LoadedDiff | undefined): FileStatus | undefined {
  if (!diff || "error" in diff) return undefined;
  if (diff.original === "" && diff.modified !== "") return "new";
  if (diff.modified === "" && diff.original !== "") return "deleted";
  return "modified";
}

/** Each changed file's before and after text, loaded once for the review page and the sidebar's tree. */
export function useFileDiffs(
  threadId: string | null,
  changes: FileChange[],
  /** Changes when HEAD moves, e.g. after a commit, so the diffs load again. */
  version = 0,
): Map<string, LoadedDiff> {
  const [diffs, setDiffs] = useState<Map<string, LoadedDiff>>(() => new Map());
  const paths = changes.map((c) => c.path).join("\n");
  // Another edit to a file already listed changes its hunks, not its path, and should load it again.
  const edits = changes.reduce((n, c) => n + c.hunks.length, 0);

  // biome-ignore lint/correctness/useExhaustiveDependencies: `edits` and `version` only trigger a reload
  useEffect(() => {
    if (!threadId || !paths) return setDiffs(new Map());
    let live = true;
    for (const path of paths.split("\n")) {
      window.rokura
        .getFileDiff(threadId, path)
        .then((d): LoadedDiff => d)
        .catch((err): LoadedDiff => ({ error: ipcErrorMessage(err) }))
        .then((d) => live && setDiffs((prev) => new Map(prev).set(path, d)));
    }
    return () => {
      live = false;
    };
  }, [threadId, paths, edits, version]);

  return diffs;
}

/** Lines added and removed in a file: git's count once its diff has loaded, the agent's edits until then. */
export function lineStats(change: FileChange, diff: LoadedDiff | undefined): { additions: number; deletions: number } {
  return diff && !("error" in diff) ? diff : change;
}

export function totalStats(changes: FileChange[], diffs: Map<string, LoadedDiff>) {
  let additions = 0;
  let deletions = 0;
  for (const c of changes) {
    const s = lineStats(c, diffs.get(c.path));
    additions += s.additions;
    deletions += s.deletions;
  }
  return { additions, deletions };
}
