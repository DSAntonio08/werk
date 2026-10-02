import type { ContextBreakdown } from "@rokura/protocol";
import { ComposeIcon } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const WARN_AT = 0.7;
const CRITICAL_AT = 0.9;

const SLICES = [
  { key: "system", label: "System prompt" },
  { key: "tools", label: "Tool definitions" },
  { key: "rules", label: "Rules" },
  { key: "conversation", label: "Conversation" },
] as const;

function usage(contextTokens: number, contextWindow: number) {
  const ratio = contextWindow > 0 ? Math.min(contextTokens / contextWindow, 1) : 0;
  const level = ratio >= CRITICAL_AT ? "critical" : ratio >= WARN_AT ? "warn" : "ok";
  return { ratio, percent: Math.round(ratio * 100), level };
}

/** The ring beside the send button. Toggles the context panel above the composer. */
export function ContextToggle({
  contextTokens,
  contextWindow,
  open,
  onToggle,
}: {
  contextTokens: number;
  contextWindow: number;
  open: boolean;
  onToggle: () => void;
}) {
  const { ratio, percent, level } = usage(contextTokens, contextWindow);
  return (
    <button
      type="button"
      className={cn("context-trigger", open && "context-trigger-open")}
      aria-label={`Context ${percent}% full`}
      aria-expanded={open}
      title={open ? "Hide context usage" : "Show context usage"}
      onClick={onToggle}
    >
      <Ring ratio={ratio} level={level} />
    </button>
  );
}

export function ContextPanel({
  contextTokens,
  contextWindow,
  breakdown,
  onNewChat,
}: {
  contextTokens: number;
  contextWindow: number;
  breakdown: ContextBreakdown | null;
  onNewChat: () => void;
}) {
  const { percent, level } = usage(contextTokens, contextWindow);
  const rows = slices(contextTokens, breakdown);

  return (
    <section className="context-usage" aria-label="Context usage">
      <div className="context-usage-head">
        <span className="context-usage-title">Context Usage</span>
      </div>
      <div className="context-usage-meta">
        <span className="context-usage-full">{percent}% Full</span>
        <span className="context-usage-count">
          ~{compact(contextTokens)} / {compact(contextWindow)} Tokens
        </span>
      </div>
      <div className="context-bar" aria-hidden>
        {rows.map((row) => (
          <div
            key={row.key}
            className={cn("context-bar-seg", `context-slice-${row.key}`)}
            style={{ width: `${(row.tokens / contextWindow) * 100}%` }}
          />
        ))}
      </div>
      {rows.length > 0 && (
        <ul className="context-legend">
          {rows.map((row) => (
            <li key={row.key}>
              <span className={cn("context-swatch", `context-slice-${row.key}`)} />
              <span>{row.label}</span>
              <span className="context-legend-value">{compact(row.tokens)}</span>
            </li>
          ))}
        </ul>
      )}
      {level !== "ok" && (
        <div className="context-hint">
          <p>The agent may lose track of earlier details as the context fills up.</p>
          <Button size="sm" onClick={onNewChat}>
            <ComposeIcon size={13} />
            New chat
          </Button>
        </div>
      )}
    </section>
  );
}

function slices(
  contextTokens: number,
  breakdown: ContextBreakdown | null,
): { key: (typeof SLICES)[number]["key"]; label: string; tokens: number }[] {
  if (contextTokens <= 0) return [];
  const source = breakdown ?? { system: 0, tools: 0, rules: 0, conversation: contextTokens };
  return SLICES.flatMap((slice) => {
    const tokens = source[slice.key];
    return tokens > 0 ? [{ ...slice, tokens }] : [];
  });
}

function Ring({ ratio, level }: { ratio: number; level: string }) {
  const size = 16;
  const stroke = 3.5;
  const r = (size - stroke) / 2;
  const circumference = 2 * Math.PI * r;
  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      className={cn("context-ring", `context-${level}`)}
      aria-hidden
    >
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} className="context-ring-track" />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        strokeWidth={stroke}
        strokeLinecap="round"
        strokeDasharray={circumference}
        strokeDashoffset={circumference * (1 - ratio)}
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
        className="context-ring-fill"
      />
    </svg>
  );
}

function compact(n: number): string {
  if (n < 1000) return n.toLocaleString();
  if (n < 1_000_000) return `${scaled(n / 1000)}K`;
  return `${scaled(n / 1_000_000)}M`;
}

function scaled(n: number): string {
  const rounded = Math.round(n * 10) / 10;
  return Number.isInteger(rounded) || rounded >= 100 ? String(Math.round(rounded)) : rounded.toFixed(1);
}
