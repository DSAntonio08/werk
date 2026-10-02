import { useEffect, useRef, useState } from "react";
import { ArrowUpIcon, StopIcon } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

export function Composer({
  disabled,
  running,
  onSend,
  onStop,
  left,
  above,
  right,
  draft,
  docked = true,
}: {
  disabled: boolean;
  running: boolean;
  onSend: (text: string) => void;
  onStop: () => void;
  /** Controls in the bottom-left of the composer, e.g. model and policy. */
  left?: React.ReactNode;
  /** Shown directly above the text box, e.g. context usage. */
  above?: React.ReactNode;
  /** Status shown just before the send button, e.g. the context ring. */
  right?: React.ReactNode;
  /** Text to place in the composer and focus, e.g. a picked starter prompt. */
  draft?: { text: string };
  /** False when the composer sits in the page instead of the bottom dock. */
  docked?: boolean;
}) {
  const [text, setText] = useState("");
  const input = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (!draft) return;
    setText(draft.text);
    const el = input.current;
    el?.focus();
    el?.setSelectionRange(draft.text.length, draft.text.length);
  }, [draft]);
  const submit = () => {
    const t = text.trim();
    if (!t || running || disabled) return;
    onSend(t);
    setText("");
  };

  return (
    <div className={docked ? "composer-dock" : "composer-stack"}>
      {above}
      <div className={cn("composer", disabled && "composer-disabled")}>
        <Textarea
          ref={input}
          value={text}
          autoFocus={!docked}
          disabled={disabled}
          placeholder={disabled ? "Starting the agent…" : "Describe a task…"}
          rows={2}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              submit();
            }
          }}
        />
        <div className="composer-footer">
          <div className="composer-left">{left}</div>
          <div className="composer-right">
            {right}
            {running ? (
              <Button size="icon-sm" className="composer-send rounded-full" onClick={onStop} title="Stop">
                <StopIcon size={18} />
              </Button>
            ) : (
              <Button
                size="icon-sm"
                className="rounded-full"
                onClick={submit}
                disabled={disabled || !text.trim()}
                title="Send (Enter)"
              >
                <ArrowUpIcon />
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
