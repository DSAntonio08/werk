import type { ModelKeySource, ModelReasoning } from "../../shared/api";

/** 1_050_000 -> "1.05M", 200_000 -> "200K" */
export function formatTokens(n: number): string {
  if (n >= 1_000_000) return `${+(n / 1_000_000).toFixed(2)}M`;
  return `${Math.round(n / 1000)}K`;
}

export const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** "low -> max", or "On/off" for a toggle; null when the model has no reasoning control. */
export function reasoningSummary(r: ModelReasoning | null): string | null {
  if (!r) return null;
  if (r.via === "toggle") return "Reasoning on/off";
  return `Reasoning ${r.levels[0]}–${r.levels[r.levels.length - 1]}`;
}

export function keyStatus(source: ModelKeySource): { label: string; tone: "success" | "warning" } {
  switch (source) {
    case "credential":
      return { label: "Connected", tone: "success" };
    case "env":
      return { label: "From environment", tone: "success" };
    case "missing":
      return { label: "No key", tone: "warning" };
  }
}

/** How many of three signal bars a level lights: the lowest level lights one, the highest three. A toggle's "off" lights none. */
export function effortBars(r: ModelReasoning, effort: string): 0 | 1 | 2 | 3 {
  if (r.via === "toggle") return effort === "on" ? 3 : 0;
  const i = Math.max(0, r.levels.indexOf(effort));
  const last = Math.max(1, r.levels.length - 1);
  return (1 + Math.round((i / last) * 2)) as 1 | 2 | 3;
}
