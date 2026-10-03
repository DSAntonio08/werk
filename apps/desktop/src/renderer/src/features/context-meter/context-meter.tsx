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

const SLICE_COLOR = {
  system: "bg-[#8d8d8d]",
  tools: "bg-[#7a4ea3]",
  rules: "bg-[#3c8f55]",
  conversation: "bg-[#cbb6ff]",
} as const;

const LEVEL_COLOR = {
  ok: "text-body",
  warn: "text-warning-ink",
  critical: "text-error-ink",
} as const;

function usage(contextTokens: number, contextWindow: number) {
  const ratio = contextWindow > 0 ? Math.min(contextTokens / contextWindow, 1) : 0;
  const level: keyof typeof LEVEL_COLOR = ratio >= CRITICAL_AT ? "critical" : ratio >= WARN_AT ? "warn" : "ok";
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
      className="inline-flex size-7 cursor-pointer items-center justify-center rounded-full border-0 bg-transparent p-0 transition-[background-color] duration-(--duration-fast) ease-(--ease-out) hover:bg-surface-soft aria-expanded:bg-surface-soft"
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
    <section
      className="flex animate-context-open flex-col gap-2.5 rounded-[12px] border border-hairline bg-surface px-3.5 py-3 shadow-(--shadow-md)"
      aria-label="Context usage"
    >
      <div className="flex items-baseline justify-between gap-3">
        <span className="type-body-strong text-ink">Context Usage</span>
      </div>
      <div className="flex items-baseline justify-between gap-3">
        <span className="type-body-strong text-ink">{percent}% Full</span>
        <span className="type-small text-muted-ink tabular-nums">
          ~{compact(contextTokens)} / {compact(contextWindow)} Tokens
        </span>
      </div>
      <div className="flex h-2 overflow-hidden rounded-(--radius-pill) bg-surface-card" aria-hidden>
        {rows.map((row) => (
          <div
            key={row.key}
            className={cn("h-full", SLICE_COLOR[row.key])}
            style={{ width: `${(row.tokens / contextWindow) * 100}%` }}
          />
        ))}
      </div>
      {rows.length > 0 && (
        <ul className="mt-0.5 flex list-none flex-col gap-2 p-0 type-small text-body">
          {rows.map((row) => (
            <li key={row.key} className="grid grid-cols-[10px_1fr_auto] items-center gap-2.5">
              <span className={cn("size-2.5 rounded-[2px]", SLICE_COLOR[row.key])} />
              <span>{row.label}</span>
              <span className="text-ink tabular-nums">{compact(row.tokens)}</span>
            </li>
          ))}
        </ul>
      )}
      {level !== "ok" && (
        <div className="mt-1 flex flex-col items-start gap-2 border-hairline-soft border-t pt-3 type-caption text-body">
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

function Ring({ ratio, level }: { ratio: number; level: keyof typeof LEVEL_COLOR }) {
  const size = 16;
  const stroke = 3.5;
  const r = (size - stroke) / 2;
  const circumference = 2 * Math.PI * r;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className={LEVEL_COLOR[level]} aria-hidden>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} className="stroke-hairline" />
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
        className="stroke-current transition-[stroke-dashoffset] duration-400 ease-(--ease-out)"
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
