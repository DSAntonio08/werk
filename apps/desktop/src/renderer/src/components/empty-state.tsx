import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/utils";

interface EmptyStateParts {
  icon: ReactNode;
  title: ReactNode;
  detail: ReactNode;
}

const emptyStateClass =
  "flex w-full cursor-pointer items-center gap-3 p-4 text-left transition-[background-color] duration-(--duration-fast) ease-(--ease-out) hover:bg-surface";

function EmptyStateContent({ icon, title, detail }: EmptyStateParts) {
  return (
    <>
      <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-(--radius-control) border border-dashed border-muted-soft text-ink">
        {icon}
      </span>
      <span className="flex flex-col gap-0.5">
        <span className="type-small font-semibold text-ink">{title}</span>
        <span className="type-caption text-muted-ink">{detail}</span>
      </span>
    </>
  );
}

/** The placeholder row of an empty SettingsCard: a dashed icon tile, a title and a detail line. */
function EmptyState({
  icon,
  title,
  detail,
  className,
  ...props
}: EmptyStateParts & Omit<ComponentProps<"div">, "title">) {
  return (
    <div className={cn(emptyStateClass, className)} {...props}>
      <EmptyStateContent icon={icon} title={title} detail={detail} />
    </div>
  );
}

/** An EmptyState that starts the first add. */
function EmptyStateButton({
  icon,
  title,
  detail,
  className,
  type = "button",
  ...props
}: EmptyStateParts & Omit<ComponentProps<"button">, "title">) {
  return (
    <button type={type} className={cn(emptyStateClass, className)} {...props}>
      <EmptyStateContent icon={icon} title={title} detail={detail} />
    </button>
  );
}

export { EmptyState, EmptyStateButton };
