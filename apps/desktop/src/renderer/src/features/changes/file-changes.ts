import type { Item } from "@/features/transcript";

export interface Hunk {
  removed: string[];
  added: string[];
}

export interface FileChange {
  path: string;
  /** True when the thread wrote the whole file at some point (it may be new). */
  written: boolean;
  hunks: Hunk[];
  additions: number;
  deletions: number;
}

const lines = (s: string) => (s === "" ? [] : s.replace(/\n$/, "").split("\n"));

/** Every file the thread's successful edit_file and write_file calls touched, in first-touched order. */
export function fileChanges(items: Item[]): FileChange[] {
  const byPath = new Map<string, FileChange>();
  for (const item of items) {
    if (item.kind !== "tool" || item.status !== "ok") continue;
    if (item.tool !== "edit_file" && item.tool !== "write_file") continue;
    const input = item.input as Record<string, unknown> | null;
    if (!input || typeof input.path !== "string") continue;

    let hunk: Hunk;
    if (item.tool === "edit_file") {
      if (typeof input.old_string !== "string" || typeof input.new_string !== "string") continue;
      hunk = { removed: lines(input.old_string), added: lines(input.new_string) };
    } else {
      if (typeof input.content !== "string") continue;
      hunk = { removed: [], added: lines(input.content) };
    }

    let change = byPath.get(input.path);
    if (!change) {
      change = { path: input.path, written: false, hunks: [], additions: 0, deletions: 0 };
      byPath.set(input.path, change);
    }
    // A full write replaces whatever came before it, so earlier hunks no longer describe the file.
    if (item.tool === "write_file") {
      change.written = true;
      change.hunks = [];
      change.additions = 0;
      change.deletions = 0;
    }
    change.hunks.push(hunk);
    change.additions += hunk.added.length;
    change.deletions += hunk.removed.length;
  }
  return [...byPath.values()];
}
