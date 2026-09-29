import type {
  ButtonHTMLAttributes,
  HTMLAttributes,
  InputHTMLAttributes,
  ReactNode,
  SelectHTMLAttributes,
  TextareaHTMLAttributes,
} from "react";
import { AlertIcon } from "./icons";

export function cx(...classes: (string | false | null | undefined)[]): string {
  return classes.filter(Boolean).join(" ");
}

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "ghost" | "danger";
  size?: "sm" | "md" | "lg";
  /** Square button sized for a single icon; pass a `title` for its accessible name. */
  icon?: boolean;
};

export function Button({ variant = "secondary", size = "md", icon, className, type = "button", ...rest }: ButtonProps) {
  return (
    <button
      type={type}
      className={cx("btn", `btn-${variant}`, size !== "md" && `btn-${size}`, icon && "btn-icon", className)}
      aria-label={icon ? rest.title : undefined}
      {...rest}
    />
  );
}

type BadgeProps = HTMLAttributes<HTMLSpanElement> & {
  tone?: "neutral" | "success" | "warning" | "error";
  outline?: boolean;
  mono?: boolean;
  dot?: boolean;
};

export function Badge({ tone = "neutral", outline, mono, dot, className, ...rest }: BadgeProps) {
  return (
    <span
      className={cx(
        "badge",
        tone !== "neutral" && `badge-${tone}`,
        outline && "badge-outline",
        mono && "badge-mono",
        dot && "badge-dot",
        className,
      )}
      {...rest}
    />
  );
}

export function Card({ soft, className, ...rest }: HTMLAttributes<HTMLDivElement> & { soft?: boolean }) {
  return <div className={cx("card", soft && "card-soft", className)} {...rest} />;
}

/** Accent slots for feature cards; each theme fills them in. Rotate tones; avoid the same tone twice in a row. */
export type Tone = "accent-1" | "accent-2" | "accent-3" | "accent-4" | "neutral";

type FeatureCardProps = {
  tone: Tone;
  title: ReactNode;
  children?: ReactNode;
  className?: string;
  /** When set, the card renders as a button. */
  onClick?: () => void;
  disabled?: boolean;
};

export function FeatureCard({ tone, title, children, className, onClick, disabled }: FeatureCardProps) {
  const cls = cx("feature-card", `tone-${tone}`, className);
  const body = (
    <>
      <h3>{title}</h3>
      {children}
    </>
  );
  return onClick ? (
    <button type="button" className={cls} onClick={onClick} disabled={disabled}>
      {body}
    </button>
  ) : (
    <div className={cls}>{body}</div>
  );
}

export function Field({ label, hint, children }: { label: ReactNode; hint?: ReactNode; children: ReactNode }) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      {children}
      {hint && <span className="field-hint">{hint}</span>}
    </label>
  );
}

export function Input({ className, ...rest }: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={cx("input", className)} {...rest} />;
}

export function Textarea({ className, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={cx("textarea", className)} {...rest} />;
}

export function Select({ size = "md", className, ...rest }: Omit<SelectHTMLAttributes<HTMLSelectElement>, "size"> & { size?: "sm" | "md" }) {
  return <select className={cx("select", size === "sm" && "select-sm", className)} {...rest} />;
}

export function Alert({ tone = "info", children }: { tone?: "info" | "error"; children: ReactNode }) {
  return (
    <div className={cx("alert", `alert-${tone}`)} role={tone === "error" ? "alert" : "status"}>
      {tone === "error" && <AlertIcon size={14} />}
      <div>{children}</div>
    </div>
  );
}

export function Dialog({ onClose, children }: { onClose: () => void; children: ReactNode }) {
  return (
    <div
      className="dialog-overlay"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
      onKeyDown={(e) => e.key === "Escape" && onClose()}
    >
      <div className="dialog" role="dialog" aria-modal="true">
        {children}
      </div>
    </div>
  );
}
