import { useState } from "react";
import { ArrowUpIcon, StopIcon } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

/** The strip under the transcript that holds the composer, or an error in its place. */
export function ComposerDock({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      className={cn("mx-auto flex w-full max-w-(--content-width) shrink-0 flex-col gap-2 px-6 pt-2 pb-4", className)}
      {...props}
    />
  );
}

export function Composer({
  disabled,
  running,
  onSend,
  onStop,
  left,
  above,
  right,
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
  /** False when the composer sits in the page instead of the bottom dock. */
  docked?: boolean;
}) {
  const [text, setText] = useState("");
  const submit = () => {
    const t = text.trim();
    if (!t || running || disabled) return;
    onSend(t);
    setText("");
  };
  const Stack = docked ? ComposerDock : "div";

  return (
    <Stack className={docked ? undefined : "flex flex-col gap-2"}>
      {above}
      <div
        className={cn(
          "flex flex-col gap-1 rounded-(--radius-composer) border border-hairline bg-surface pt-3 pr-3 pb-2 pl-4 shadow-(--shadow-md) ring-focus-ring transition-[border-color,box-shadow] duration-(--duration-fast) ease-(--ease-out) has-[textarea:focus]:border-hairline-strong has-[textarea:focus]:ring-3",
          disabled && "bg-surface-soft shadow-none",
        )}
      >
        <Textarea
          className="field-sizing-fixed min-h-0 resize-none border-0 px-0 py-1 text-[14.5px]/[1.5] text-ink placeholder:text-muted-soft focus-visible:ring-0 disabled:bg-transparent md:text-[14.5px]/[calc(1.25/0.875)]"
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
        <div className="flex items-center justify-between gap-2">
          {/* Pulled left so the chips' text lines up with the textarea. */}
          <div className="-ml-2 flex min-w-0 items-center gap-0.5">{left}</div>
          <div className="flex min-w-0 items-center gap-2">
            {right}
            {running ? (
              <Button size="icon-sm" className="rounded-full" onClick={onStop} title="Stop">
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
    </Stack>
  );
}
