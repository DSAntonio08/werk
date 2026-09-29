export const THEMES = [
  { value: "allbirds", label: "Allbirds" },
  { value: "clay", label: "Clay" },
  { value: "hoa", label: "Hoa" },
  { value: "hoa-night", label: "Hoa Night" },
] as const;

export type Theme = (typeof THEMES)[number]["value"];

const STORAGE_KEY = "roku.theme";

export function loadTheme(): Theme {
  const saved = localStorage.getItem(STORAGE_KEY);
  return THEMES.some((t) => t.value === saved) ? (saved as Theme) : "allbirds";
}

export function applyTheme(theme: Theme): void {
  document.documentElement.dataset.theme = theme;
  localStorage.setItem(STORAGE_KEY, theme);
}
