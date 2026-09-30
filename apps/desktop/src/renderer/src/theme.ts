const THEME = "allbirds";

export function applyTheme(): void {
  document.documentElement.dataset.theme = THEME;
}
