import { cn } from "@/lib/utils";

const TONES = ["accent-1", "accent-2", "accent-3", "accent-4"] as const;
const KNOWN: Record<string, (typeof TONES)[number]> = { anthropic: "accent-4", openai: "accent-2" };

function toneFor(id: string): (typeof TONES)[number] | "neutral" {
  if (id === "custom") return "neutral";
  if (KNOWN[id]) return KNOWN[id]!;
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return TONES[h % TONES.length]!;
}

/** A tinted monogram tile that makes each provider recognizable at a glance. */
export function ProviderAvatar({ providerId, name, size = 36 }: { providerId: string; name: string; size?: number }) {
  const letters = name.trim().slice(0, 1).toUpperCase() || "?";
  return (
    <span
      className={cn("provider-avatar", `provider-avatar-${toneFor(providerId)}`)}
      style={{ width: size, height: size }}
      aria-hidden
    >
      {letters}
    </span>
  );
}
