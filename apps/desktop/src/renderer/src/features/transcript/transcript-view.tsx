import type { Attachment } from "@rokura/protocol";
import type { ModelPricing } from "@shared/types";
import { CircleAlertIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { AttachmentChip } from "@/components/attachment-chip";
import { CostTag } from "@/components/cost-tag";
import { ChevronRightIcon, ForkIcon } from "@/components/icons";
import { Markdown } from "@/components/markdown";
import { Mascot } from "@/components/mascot";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { totalCost } from "@/lib/cost";
import { parseReviewMessage } from "@/lib/review-message";
import { ActivityGroup } from "./activity-group";
import { ApprovalCard } from "./approval-card";
import { CommitRequestCard } from "./commit-request";
import { formatDuration, type Grouped, groupItems } from "./group-items";
import { ProposalCard } from "./proposal-card";
import { ReviewMessageCard } from "./review-message";
import type { Answer, Item } from "./transcript-reducer";

export function TranscriptView({
  items,
  running,
  pricing,
  onShowCost,
  onFork,
  onAnswer,
}: {
  items: Item[];
  running: boolean;
  /** Prices for showing what each turn cost; null hides costs. */
  pricing: ModelPricing | null;
  /** Opens the cost breakdown of the turn that has `turnsAfter` turns after it. */
  onShowCost?: (turnsAfter: number) => void;
  /** Starts a new thread with the first `turns` turns of this one; absent hides the fork buttons. */
  onFork?: (turns: number) => void;
  onAnswer: Answer;
}) {
  const end = useRef<HTMLDivElement>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: scroll whenever new items arrive
  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [items]);

  return (
    <div className="mx-auto flex max-w-(--content-width) flex-col gap-3 px-6 pt-6 pb-4">
      {groupItems(items).map((item) =>
        item.kind === "fork-point" ? (
          onFork && <ForkButton key={item.id} onClick={() => onFork(item.turns)} />
        ) : (
          <GroupedItem key={item.id} item={item} pricing={pricing} onShowCost={onShowCost} onAnswer={onAnswer} />
        ),
      )}
      {running && (
        <div className="-ml-1 inline-flex items-center gap-2.5 type-small text-muted-ink">
          <Mascot size={36} expression="thinking" />
          <span className="animate-thinking">Working…</span>
        </div>
      )}
      <div ref={end} />
    </div>
  );
}

function GroupedItem({
  item,
  pricing,
  onShowCost,
  onAnswer,
}: {
  item: Grouped;
  pricing: ModelPricing | null;
  onShowCost?: (turnsAfter: number) => void;
  onAnswer: Answer;
}) {
  switch (item.kind) {
    case "worked":
      return <WorkedGroup item={item} pricing={pricing} onShowCost={onShowCost} onAnswer={onAnswer} />;
    case "activity":
      return <ActivityGroup items={item.items} />;
    case "user": {
      const review = parseReviewMessage(item.text);
      const commitPaths = item.intent?.kind === "commit" ? item.intent.paths : null;
      return (
        <div className="my-2 flex max-w-[80%] flex-col items-end gap-2 self-end">
          {item.attachments.length > 0 && (
            <div className="flex flex-wrap justify-end gap-2">
              {item.attachments.map((a) => (
                <SentAttachment key={a.id} threadId={item.threadId} attachment={a} />
              ))}
            </div>
          )}
          {commitPaths ? (
            <CommitRequestCard paths={commitPaths} />
          ) : review ? (
            <ReviewMessageCard review={review} />
          ) : (
            item.text && (
              <div className="rounded-[20px] rounded-br-[6px] bg-surface-card px-4 py-2.5 whitespace-pre-wrap wrap-break-word text-ink">
                {item.text}
              </div>
            )
          )}
        </div>
      );
    }
    case "assistant":
      return (
        <div className="text-[14.5px] leading-[1.65] wrap-break-word text-body-strong">
          <Markdown text={item.text} />
        </div>
      );
    case "approval":
      return <ApprovalCard item={item} onAnswer={onAnswer} />;
    case "proposal":
      return <ProposalCard item={item.approval} call={item.call} onAnswer={onAnswer} />;
    case "notice":
      return (
        <Alert variant={item.tone === "error" ? "destructive" : "default"}>
          {item.tone === "error" && <CircleAlertIcon />}
          <AlertDescription>{item.text}</AlertDescription>
        </Alert>
      );
    default:
      return null;
  }
}

function WorkedGroup({
  item,
  pricing,
  onShowCost,
  onAnswer,
}: {
  item: Extract<Grouped, { kind: "worked" }>;
  pricing: ModelPricing | null;
  onShowCost?: (turnsAfter: number) => void;
  onAnswer: Answer;
}) {
  const cost = pricing && item.steps.length > 0 ? totalCost(item.steps, pricing) : null;
  return (
    <details className="group/worked border-b border-hairline pb-2">
      <summary className="flex cursor-pointer list-none items-center gap-1.5 px-1.5 py-[3px] type-small text-muted-soft transition-[color] duration-(--duration-fast) ease-(--ease-out) hover:text-ink [&::-webkit-details-marker]:hidden">
        {item.durationMs === undefined ? "Worked" : `Worked for ${formatDuration(item.durationMs)}`}
        <ChevronRightIcon
          size={12}
          className="shrink-0 transition-transform duration-(--duration-fast) ease-(--ease-out) group-open/worked:rotate-90"
        />
        {cost !== null && (
          <CostTag
            usd={cost}
            className="ml-auto opacity-70"
            onClick={onShowCost && (() => onShowCost(item.turnsAfter))}
          >
            Cost of this message
          </CostTag>
        )}
      </summary>
      <div className="mt-2 flex flex-col gap-3">
        {item.items.map((child) => (
          <GroupedItem key={child.id} item={child} pricing={pricing} onShowCost={onShowCost} onAnswer={onAnswer} />
        ))}
      </div>
    </details>
  );
}

/** Sits under a finished reply; faint until hovered, so it doesn't compete with the conversation. */
function ForkButton({ onClick }: { onClick: () => void }) {
  return (
    <div className="-mt-1 flex">
      <Tooltip>
        <TooltipTrigger
          render={<button type="button" />}
          onClick={onClick}
          aria-label="Start a new thread from this point"
          className="inline-flex cursor-pointer items-center rounded-md p-1.5 text-muted-soft opacity-60 transition-[color,opacity] duration-(--duration-fast) ease-(--ease-out) hover:text-ink hover:opacity-100 focus-visible:opacity-100"
        >
          <ForkIcon size={13} />
        </TooltipTrigger>
        <TooltipContent>Start a new thread from this point</TooltipContent>
      </Tooltip>
    </div>
  );
}

function SentAttachment({ threadId, attachment }: { threadId: string; attachment: Attachment }) {
  const [preview, setPreview] = useState<string | null>(null);
  useEffect(() => {
    if (!attachment.mediaType.startsWith("image/")) return;
    let live = true;
    window.rokura
      .attachmentPreview(threadId, attachment.id)
      .then((url) => live && setPreview(url))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [threadId, attachment]);
  return <AttachmentChip name={attachment.name} preview={preview} />;
}
