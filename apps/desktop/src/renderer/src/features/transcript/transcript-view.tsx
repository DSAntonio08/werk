import type { Attachment } from "@rokura/protocol";
import { CircleAlertIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { AttachmentChip } from "@/components/attachment-chip";
import { SpinnerIcon } from "@/components/icons";
import { Markdown } from "@/components/markdown";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { ActivityGroup } from "./activity-group";
import { ApprovalCard } from "./approval-card";
import { groupItems } from "./group-items";
import { ProposalCard } from "./proposal-card";
import type { Answer, Item } from "./transcript-reducer";

export function TranscriptView({ items, running, onAnswer }: { items: Item[]; running: boolean; onAnswer: Answer }) {
  const end = useRef<HTMLDivElement>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: scroll whenever new items arrive
  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [items]);

  return (
    <div className="mx-auto flex max-w-(--content-width) flex-col gap-3 px-6 pt-6 pb-4">
      {groupItems(items).map((item) => {
        switch (item.kind) {
          case "activity":
            return <ActivityGroup key={item.id} items={item.items} />;
          case "user":
            return (
              <div key={item.id} className="my-2 flex max-w-[80%] flex-col items-end gap-2 self-end">
                {item.attachments.length > 0 && (
                  <div className="flex flex-wrap justify-end gap-2">
                    {item.attachments.map((a) => (
                      <SentAttachment key={a.id} threadId={item.threadId} attachment={a} />
                    ))}
                  </div>
                )}
                {item.text && (
                  <div className="rounded-[20px] rounded-br-[6px] bg-surface-card px-4 py-2.5 whitespace-pre-wrap wrap-break-word text-ink">
                    {item.text}
                  </div>
                )}
              </div>
            );
          case "assistant":
            return (
              <div key={item.id} className="text-[14.5px] leading-[1.65] wrap-break-word text-body-strong">
                <Markdown text={item.text} />
              </div>
            );
          case "approval":
            return <ApprovalCard key={item.id} item={item} onAnswer={onAnswer} />;
          case "proposal":
            return <ProposalCard key={item.id} item={item.approval} call={item.call} onAnswer={onAnswer} />;
          case "notice":
            return (
              <Alert key={item.id} variant={item.tone === "error" ? "destructive" : "default"}>
                {item.tone === "error" && <CircleAlertIcon />}
                <AlertDescription>{item.text}</AlertDescription>
              </Alert>
            );
          default:
            return null;
        }
      })}
      {running && (
        <div className="inline-flex animate-thinking items-center gap-2 type-small text-muted-ink">
          <SpinnerIcon size={14} />
          Working…
        </div>
      )}
      <div ref={end} />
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
