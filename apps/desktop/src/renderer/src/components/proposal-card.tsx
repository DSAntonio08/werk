import type { AppProposal } from "@rokura/protocol";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/utils";

/** What every domain's card for an app proposal gets. */
export interface ProposalCardProps<P extends AppProposal = AppProposal> {
  proposal: P;
  status: "pending" | "approved" | "rejected";
  /** The tool call applying it: still running, or how it went. */
  result?: { status: "running" | "ok" | "error"; summary?: string };
  /** Approves (with `revised` when the user changed the proposal) or declines it. */
  onAnswer: (approved: boolean, revised?: P) => Promise<void>;
}

/** The frame of a proposal waiting for the user. */
export function ProposalFrame({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "flex flex-col gap-3 rounded-(--radius-card) border border-[color-mix(in_srgb,var(--color-attention)_45%,var(--color-hairline))] bg-surface px-4 py-3",
        className,
      )}
      {...props}
    />
  );
}

/** One quiet line for a proposal that's done with, e.g. declined. */
export function ProposalNote({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <div className="flex items-center gap-2 px-1.5 py-1 type-small text-muted-ink">
      <span className="inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-surface-card">
        {icon}
      </span>
      <span className="min-w-0 flex-1 truncate">{children}</span>
    </div>
  );
}
