import type { Usage } from "@rokura/protocol";
import { Button, ComposeIcon, Popover, PopoverContent, PopoverTrigger, cx } from "./ui";

const WARN_AT = 0.7;
const CRITICAL_AT = 0.9;

export function ContextMeter({
  contextTokens,
  contextWindow,
  usage,
  lastTurn,
  onNewChat,
}: {
  contextTokens: number;
  contextWindow: number;
  usage: Usage;
  lastTurn: Usage | null;
  onNewChat: () => void;
}) {
  const ratio = Math.min(contextTokens / contextWindow, 1);
  const percent = Math.round(ratio * 100);
  const level = ratio >= CRITICAL_AT ? "critical" : ratio >= WARN_AT ? "warn" : "ok";

  return (
    <Popover>
      <PopoverTrigger className="context-trigger" aria-label={`Context ${percent}% used`}>
        <Ring ratio={ratio} level={level} />
      </PopoverTrigger>
      <PopoverContent align="end" className="w-72">
        <div className="context-panel">
          <div className="context-head">
            <span className="eyebrow">Context window</span>
            <span className={cx("context-percent", `context-${level}`)}>{percent}%</span>
          </div>
          <div className="context-bar">
            <div className={cx("context-bar-fill", `context-${level}`)} style={{ width: `${Math.max(ratio * 100, 1)}%` }} />
          </div>
          <p className="context-summary">
            {compact(contextTokens)} of {compact(contextWindow)} tokens used
          </p>

          <dl className="context-stats">
            <dt>This chat</dt>
            <dd>
              <Stat label="Input" value={usage.inputTokens} />
              <Stat label="Output" value={usage.outputTokens} />
            </dd>
            {lastTurn && (
              <>
                <dt>Last turn</dt>
                <dd>
                  <Stat label="Input" value={lastTurn.inputTokens} />
                  <Stat label="Output" value={lastTurn.outputTokens} />
                </dd>
              </>
            )}
          </dl>

          {level !== "ok" && (
            <div className="context-hint">
              <p>The agent may lose track of earlier details as the context fills up.</p>
              <Button size="sm" onClick={onNewChat}>
                <ComposeIcon size={13} />
                New chat
              </Button>
            </div>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}

function Ring({ ratio, level }: { ratio: number; level: string }) {
  const size = 16;
  const stroke = 3.5;
  const r = (size - stroke) / 2;
  const circumference = 2 * Math.PI * r;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className={cx("context-ring", `context-${level}`)} aria-hidden>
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

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <span className="context-stat">
      <span className="muted">{label}</span>
      <span className="context-stat-value">{value.toLocaleString()}</span>
    </span>
  );
}

function compact(n: number): string {
  if (n < 1000) return String(n);
  if (n < 1_000_000) return `${(n / 1000).toFixed(n < 10_000 ? 1 : 0).replace(/\.0$/, "")}k`;
  return `${(n / 1_000_000).toFixed(2).replace(/\.?0+$/, "")}M`;
}
