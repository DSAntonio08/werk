const THEME = "mailchimp";

export function applyTheme(): void {
  document.documentElement.dataset.theme = THEME;
}
