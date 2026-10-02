import { CircleAlertIcon } from "lucide-react";
import { useEffect, useRef } from "react";
import { SpinnerIcon } from "@/components/icons";
import { Markdown } from "@/components/markdown";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { ActivityGroup } from "./activity-group";
import { ApprovalCard } from "./approval-card";
import { groupItems } from "./group-items";
import type { Item } from "./transcript-reducer";

export function TranscriptView({
  items,
  running,
  onAnswer,
}: {
  items: Item[];
  running: boolean;
  onAnswer: (requestId: string, approved: boolean, note?: string) => void;
}) {
  const end = useRef<HTMLDivElement>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: scroll whenever new items arrive
  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [items]);

  return (
    <div className="items">
      {groupItems(items).map((item) => {
        switch (item.kind) {
          case "activity":
            return <ActivityGroup key={item.id} items={item.items} />;
          case "user":
            return (
              <div key={item.id} className="msg msg-user">
                {item.text}
              </div>
            );
          case "assistant":
            return (
              <div key={item.id} className="msg-assistant">
                <Markdown text={item.text} />
              </div>
            );
          case "approval":
            return <ApprovalCard key={item.id} item={item} onAnswer={onAnswer} />;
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
        <div className="thinking">
          <SpinnerIcon size={14} />
          Working…
        </div>
      )}
      <div ref={end} />
    </div>
  );
}
