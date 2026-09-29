import { useEffect, useRef, useState, type ReactNode } from "react";
import { cx } from "./primitives";

const CLOSE_DELAY_MS = 150;

/**
 * A panel anchored to a trigger button. Hovering previews it; clicking pins it open until the
 * trigger is clicked again, the user clicks elsewhere, or presses Escape.
 */
export function Popover({
  label,
  trigger,
  children,
  align = "end",
  triggerClassName,
}: {
  /** Accessible name for the trigger. */
  label: string;
  trigger: ReactNode;
  children: ReactNode;
  align?: "start" | "end";
  triggerClassName?: string;
}) {
  const [hovered, setHovered] = useState(false);
  const [pinned, setPinned] = useState(false);
  const root = useRef<HTMLSpanElement>(null);
  const closeTimer = useRef<number | undefined>(undefined);
  const open = hovered || pinned;

  useEffect(() => {
    if (!pinned) return;
    const onDown = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) setPinned(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setPinned(false);
        setHovered(false);
      }
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [pinned]);

  useEffect(() => () => window.clearTimeout(closeTimer.current), []);

  return (
    <span
      ref={root}
      className="popover-root"
      onMouseEnter={() => {
        window.clearTimeout(closeTimer.current);
        setHovered(true);
      }}
      onMouseLeave={() => {
        closeTimer.current = window.setTimeout(() => setHovered(false), CLOSE_DELAY_MS);
      }}
    >
      <button
        type="button"
        className={cx("popover-trigger", pinned && "popover-trigger-pinned", triggerClassName)}
        aria-label={label}
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => setPinned((p) => !p)}
      >
        {trigger}
      </button>
      {open && (
        <div className={cx("popover", `popover-${align}`)} role="dialog" aria-label={label}>
          {children}
        </div>
      )}
    </span>
  );
}
