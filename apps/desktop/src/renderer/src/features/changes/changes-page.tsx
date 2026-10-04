import { ChevronDownIcon, ChevronRightIcon } from "lucide-react";
import { useMemo, useState } from "react";
import { cn } from "@/lib/utils";
import { DiffViewer, type Draft } from "./diff-viewer";
import type { FileChange } from "./file-changes";
import { buildTree, treeOrder } from "./file-tree";
import { GH_BUTTON, GH_PRIMARY } from "./github";
import type { ReviewComment } from "./review";
import { fileStatus, type LoadedDiff, lineStats, totalStats } from "./use-file-diffs";

// The toolbar includes the gap above the first card, so a stuck file header keeps the same gap and the code
// scrolling past it stays hidden.
const TOOLBAR = "h-16 pb-4";
const BELOW_TOOLBAR = "top-16";

export function ChangesPage({
  diffs,
  changes,
  comments,
  running,
  viewed,
  onToggleViewed,
  onComments,
  onSend,
}: {
  diffs: Map<string, LoadedDiff>;
  changes: FileChange[];
  comments: ReviewComment[];
  /** The agent is mid-turn, so it can't take the review yet. */
  running: boolean;
  /** Files marked viewed, which stay collapsed. */
  viewed: Set<string>;
  onToggleViewed: (path: string) => void;
  onComments: (comments: ReviewComment[]) => void;
  onSend: (summary: string) => void;
}) {
  const [draft, setDraft] = useState<(Draft & { path: string }) | null>(null);
  const tree = useMemo(() => buildTree(changes), [changes]);
  const { additions, deletions } = totalStats(changes, diffs);

  return (
    <div className="min-h-full text-[14px] text-ink">
      <div className={cn(TOOLBAR, "sticky top-0 z-30 flex items-center gap-3 bg-surface-soft px-4")}>
        <span className="font-semibold">Files changed</span>
        <span className="rounded-full bg-surface-card px-1.5 text-[12px] font-medium">{changes.length}</span>
        <span className="font-mono text-[12px]">
          <span className="text-[#1a7f37]">+{additions}</span> <span className="text-[#d1242f]">−{deletions}</span>
        </span>
        <span className="ml-auto text-[12px] text-muted-ink">
          {viewed.size} / {changes.length} files viewed
        </span>
        <ReviewMenu count={comments.length} running={running} onSend={onSend} />
      </div>

      <div className="flex px-4 pb-4">
        <div className="flex min-w-0 flex-1 flex-col gap-4">
          {treeOrder(tree).map((change) => (
            <FileCard
              key={change.path}
              diff={diffs.get(change.path)}
              change={change}
              viewed={viewed.has(change.path)}
              onToggleViewed={() => onToggleViewed(change.path)}
              comments={comments.filter((c) => c.path === change.path)}
              reviewing={comments.length > 0}
              draft={draft?.path === change.path ? draft : null}
              onStartDraft={(d) => setDraft({ ...d, path: change.path })}
              onCancelDraft={() => setDraft(null)}
              onAddComment={(text) => {
                if (!draft) return;
                onComments([...comments, { id: crypto.randomUUID(), text, ...draft }]);
                setDraft(null);
              }}
              onDeleteComment={(id) => onComments(comments.filter((c) => c.id !== id))}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

export const anchor = (path: string) => `diff-${path.replace(/[^\w-]/g, "_")}`;
const split = (path: string) => {
  const i = Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\"));
  return { dir: i < 0 ? "" : path.slice(0, i), name: path.slice(i + 1) };
};

function DiffStat({ additions, deletions }: { additions: number; deletions: number }) {
  const total = additions + deletions;
  const green = total ? Math.round((additions / total) * 5) : 0;
  const red = total ? Math.min(5 - green, Math.round((deletions / total) * 5)) : 0;
  return (
    <span className="inline-flex items-center gap-2 font-mono text-[12px]">
      <span className="text-[#1a7f37]">+{additions}</span>
      <span className="text-[#d1242f]">−{deletions}</span>
      <span className="inline-flex gap-px">
        {Array.from({ length: 5 }, (_, i) => (
          <span
            // biome-ignore lint/suspicious/noArrayIndexKey: five fixed squares
            key={i}
            className={cn(
              "size-2 rounded-[2px]",
              i < green ? "bg-[#1a7f37]" : i < green + red ? "bg-[#d1242f]" : "bg-[#d1d9e0]",
            )}
          />
        ))}
      </span>
    </span>
  );
}

function FileCard({
  diff,
  change,
  viewed,
  onToggleViewed,
  comments,
  reviewing,
  draft,
  onStartDraft,
  onCancelDraft,
  onAddComment,
  onDeleteComment,
}: {
  /** Undefined while it loads. */
  diff: LoadedDiff | undefined;
  change: FileChange;
  viewed: boolean;
  onToggleViewed: () => void;
  comments: ReviewComment[];
  reviewing: boolean;
  draft: Draft | null;
  onStartDraft: (draft: Draft) => void;
  onCancelDraft: () => void;
  onAddComment: (text: string) => void;
  onDeleteComment: (id: string) => void;
}) {
  const [collapsed, setCollapsed] = useState(false);
  const open = !collapsed && !viewed;
  const { dir, name } = split(change.path);

  const status = fileStatus(diff);
  const isNew = status === "new";
  const isDeleted = status === "deleted";

  return (
    <section id={anchor(change.path)} className={cn("scroll-mt-16 rounded-md border bg-white", "border-hairline")}>
      {/* The backing covers the card's own top edge in the page colour, and the header draws its rounded border on
          it, so the header looks the same at rest and stuck, with code scrolling under its corners. */}
      <header className={cn("sticky z-20 -mx-px -mt-px bg-surface-soft", BELOW_TOOLBAR, !open && "-mb-px")}>
        <div
          className={cn(
            "flex h-11 items-center gap-2 rounded-t-md border border-hairline bg-surface px-2",
            !open && "rounded-b-md",
          )}
        >
          <button
            type="button"
            className="cursor-pointer rounded p-1 text-muted-ink hover:bg-surface-card"
            onClick={() => (viewed ? onToggleViewed() : setCollapsed((c) => !c))}
            title={open ? "Collapse file" : "Expand file"}
          >
            {open ? <ChevronDownIcon size={16} /> : <ChevronRightIcon size={16} />}
          </button>
          <DiffStat {...lineStats(change, diff)} />
          <span className="min-w-0 truncate font-mono text-[12px]" title={change.path}>
            {dir && <span className="text-muted-ink">{dir}/</span>}
            <span className="font-semibold">{name}</span>
          </span>
          {(isNew || isDeleted) && (
            <span
              className={cn(
                "rounded-full border px-1.5 text-[11px] leading-[18px]",
                isNew ? "border-[#1a7f37] text-[#1a7f37]" : "border-[#d1242f] text-[#d1242f]",
              )}
            >
              {isNew ? "New" : "Deleted"}
            </span>
          )}
          <label
            className={cn(
              "ml-auto inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-md border px-2 text-[12px] select-none",
              viewed
                ? "border-[#0969da33] bg-[#ddf4ff] text-[#0969da]"
                : "border-hairline bg-surface-soft text-muted-ink",
            )}
          >
            <input type="checkbox" className="accent-[#0969da]" checked={viewed} onChange={onToggleViewed} />
            Viewed
          </label>
        </div>
      </header>
      {open && (
        <div className="overflow-hidden rounded-b-md">
          {diff === undefined ? (
            <p className="px-4 py-6 text-center text-[12px] text-[#59636e]">Loading diff…</p>
          ) : "error" in diff ? (
            <p className="px-4 py-6 text-center text-[12px] text-[#d1242f]">{diff.error}</p>
          ) : (
            <DiffViewer
              path={change.path}
              original={diff.original}
              modified={diff.modified}
              comments={comments}
              draft={draft}
              reviewing={reviewing}
              onStartDraft={onStartDraft}
              onCancelDraft={onCancelDraft}
              onAddComment={onAddComment}
              onDeleteComment={onDeleteComment}
            />
          )}
        </div>
      )}
    </section>
  );
}

function ReviewMenu({
  count,
  running,
  onSend,
}: {
  count: number;
  running: boolean;
  onSend: (summary: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [summary, setSummary] = useState("");
  const canSend = !running && (count > 0 || summary.trim() !== "");
  return (
    <div className="relative">
      <button type="button" className={GH_PRIMARY} onClick={() => setOpen((o) => !o)}>
        Review changes
        {count > 0 && <span className="rounded-full bg-white/25 px-1.5 text-[11px]">{count}</span>}
        <ChevronDownIcon size={14} />
      </button>
      {open && (
        <>
          <button
            type="button"
            aria-label="Close"
            className="fixed inset-0 z-40 cursor-default"
            onClick={() => setOpen(false)}
          />
          <div
            className={cn(
              "absolute top-full right-0 z-50 mt-1 w-[440px] rounded-md border bg-surface shadow-(--shadow-md)",
              "border-hairline",
            )}
          >
            <div className={cn("border-b px-3 py-2 text-[14px] font-semibold", "border-hairline")}>
              Finish your review
            </div>
            <div className="p-3">
              <textarea
                ref={(el) => el?.focus()}
                value={summary}
                rows={5}
                placeholder="Leave a comment"
                className={cn(
                  "block w-full resize-y rounded-md border bg-surface-soft px-2 py-1.5 text-[14px] leading-[1.5] outline-none focus:border-[#0969da] focus:bg-surface focus:shadow-[inset_0_0_0_1px_#0969da]",
                  "border-hairline",
                )}
                onChange={(e) => setSummary(e.target.value)}
              />
              <p className="mt-2 text-[12px] text-muted-ink">
                {running
                  ? "The agent is still working. Send the review when it finishes."
                  : count === 0
                    ? "No pending comments. Click the + beside a line to add one."
                    : `${count} pending ${count === 1 ? "comment" : "comments"} will be sent to the agent.`}
              </p>
            </div>
            <div className={cn("flex justify-end gap-2 border-t px-3 py-2", "border-hairline")}>
              <button type="button" className={GH_BUTTON} onClick={() => setOpen(false)}>
                Cancel
              </button>
              <button
                type="button"
                className={GH_PRIMARY}
                disabled={!canSend}
                onClick={() => {
                  onSend(summary);
                  setSummary("");
                  setOpen(false);
                }}
              >
                Submit review
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
