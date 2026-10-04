import { ChevronRightIcon, GitCommitHorizontalIcon } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/utils";

/** A request for the agent to commit, shown as the files it names rather than the raw message; collapsed at first. */
export function CommitRequestCard({ paths }: { paths: string[] }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="overflow-hidden rounded-[16px] rounded-br-[6px] border border-hairline bg-surface-card">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="group flex w-full cursor-pointer items-center gap-2 px-4 py-2.5 text-left type-small font-medium text-ink"
      >
        <GitCommitHorizontalIcon size={14} className="text-muted-ink" />
        Commit changes
        <span className="type-caption font-normal text-muted-ink">
          · {paths.length} {paths.length === 1 ? "file" : "files"}
        </span>
        <ChevronRightIcon
          size={14}
          className={cn(
            "ml-1 text-muted-ink transition-transform duration-(--duration-fast) group-hover:text-ink",
            open && "rotate-90",
          )}
        />
      </button>
      {open && (
        <ul className="mx-2 mb-2 flex flex-col overflow-hidden rounded-[12px] border border-hairline-soft bg-surface py-1">
          {paths.map((path) => {
            const slash = path.lastIndexOf("/");
            return (
              <li key={path} className="min-w-0 truncate px-3 py-1 font-mono text-[12px]" title={path}>
                <span className="text-muted-ink">{path.slice(0, slash + 1)}</span>
                <span className="font-semibold text-ink">{path.slice(slash + 1)}</span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
