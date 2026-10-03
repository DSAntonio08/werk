import type { ThreadSummary } from "@shared/types";
import { MessageSquareIcon } from "lucide-react";
import { useState } from "react";
import { ChevronLeftIcon, ChevronRightIcon, SpinnerIcon, TrashIcon } from "@/components/icons";
import { ItemDetail, ItemIcon, ItemMain, ItemName, ItemRow, ItemText } from "@/components/item-row";
import { SettingsCard, SettingsGroup, SettingsGroupHead, SettingsGroupTitle } from "@/components/settings-group";
import { Button } from "@/components/ui/button";
import { relativeTime } from "@/lib/relative-time";

const PAGE_SIZE = 10;

/** The project's threads, most recently updated first, a page at a time. */
export function ThreadList({ threads, onOpen }: { threads: ThreadSummary[]; onOpen: (id: string) => void }) {
  const [page, setPage] = useState(0);
  const pageCount = Math.max(1, Math.ceil(threads.length / PAGE_SIZE));
  // Deleting the last thread on the last page would otherwise leave an empty page.
  const current = Math.min(page, pageCount - 1);
  const start = current * PAGE_SIZE;
  const visible = threads.slice(start, start + PAGE_SIZE);

  return (
    <SettingsGroup>
      <SettingsGroupHead>
        <SettingsGroupTitle>Threads</SettingsGroupTitle>
        <span className="settings-count">{threads.length}</span>
      </SettingsGroupHead>

      {threads.length === 0 ? (
        <SettingsCard>
          <div className="settings-empty">
            <span className="settings-empty-icon">
              <MessageSquareIcon size={16} />
            </span>
            <span className="settings-empty-text">
              <span className="settings-empty-title">No threads yet</span>
              <span className="settings-empty-detail">Threads appear here once you send a first message.</span>
            </span>
          </div>
        </SettingsCard>
      ) : (
        <SettingsCard>
          {visible.map((t) => (
            <ThreadItem key={t.id} thread={t} onOpen={() => onOpen(t.id)} />
          ))}
        </SettingsCard>
      )}

      {pageCount > 1 && (
        <div className="flex items-center justify-end gap-1">
          <span className="mr-2 type-caption text-muted-ink tabular-nums">
            {start + 1}–{start + visible.length} of {threads.length}
          </span>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            title="Previous page"
            aria-label="Previous page"
            disabled={current === 0}
            onClick={() => setPage(current - 1)}
          >
            <ChevronLeftIcon size={13} />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            title="Next page"
            aria-label="Next page"
            disabled={current === pageCount - 1}
            onClick={() => setPage(current + 1)}
          >
            <ChevronRightIcon size={13} />
          </Button>
        </div>
      )}
    </SettingsGroup>
  );
}

function ThreadItem({ thread, onOpen }: { thread: ThreadSummary; onOpen: () => void }) {
  const status = thread.status === "running" ? "Running" : thread.status === "waiting" ? "Needs approval" : null;

  return (
    <ItemRow className="cursor-pointer" onClick={onOpen}>
      <ItemMain>
        <ItemIcon>{thread.status === "running" ? <SpinnerIcon size={16} /> : <MessageSquareIcon size={16} />}</ItemIcon>
        <ItemText>
          <span className="flex min-w-0 items-center gap-2">
            <ItemName title={thread.title}>{thread.title}</ItemName>
            {status && <span className="shrink-0 type-caption font-normal text-muted-ink">{status}</span>}
          </span>
          <ItemDetail>
            Updated {relativeTime(thread.updatedAt)} · Started{" "}
            {new Date(thread.createdAt).toLocaleDateString(undefined, { dateStyle: "medium" })}
          </ItemDetail>
        </ItemText>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          title="Delete"
          aria-label="Delete thread"
          onClick={(e) => {
            e.stopPropagation();
            if (confirm(`Delete "${thread.title}"? This can't be undone.`)) void window.rokura.deleteThread(thread.id);
          }}
        >
          <TrashIcon size={13} />
        </Button>
      </ItemMain>
    </ItemRow>
  );
}
