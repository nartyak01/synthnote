export const THEME_STORAGE_KEY = "synthnote.theme";

/** Light theme — single source of truth for CSS custom properties. */
export const LIGHT_THEME_VARS: Record<string, string> = {
  "--bg": "oklch(0.985 0.004 286)",
  "--surface": "oklch(1 0 0)",
  "--surface-2": "oklch(0.965 0.008 286)",
  "--border": "oklch(0.915 0.012 286)",
  "--text": "oklch(0.24 0.024 286)",
  "--text-2": "oklch(0.46 0.022 286)",
  "--text-3": "oklch(0.62 0.018 286)",
  "--primary": "oklch(0.55 0.215 286)",
  "--primary-2": "oklch(0.62 0.19 300)",
  "--primary-soft": "oklch(0.955 0.028 286)",
  "--font-sans": "'Be Vietnam Pro', system-ui, -apple-system, sans-serif",
  "--font-mono": "'JetBrains Mono', ui-monospace, monospace",
};

/** Dark theme — slightly lifted surfaces so cards read clearly on the page bg. */
export const DARK_THEME_VARS: Record<string, string> = {
  "--bg": "oklch(0.19 0.022 286)",
  "--surface": "oklch(0.24 0.026 286)",
  "--surface-2": "oklch(0.28 0.028 286)",
  "--border": "oklch(0.34 0.03 286)",
  "--text": "oklch(0.93 0.01 286)",
  "--text-2": "oklch(0.74 0.018 286)",
  "--text-3": "oklch(0.56 0.016 286)",
  "--primary": "oklch(0.68 0.19 286)",
  "--primary-2": "oklch(0.72 0.17 300)",
  "--primary-soft": "oklch(0.28 0.05 286)",
  "--font-sans": "'Be Vietnam Pro', system-ui, -apple-system, sans-serif",
  "--font-mono": "'JetBrains Mono', ui-monospace, monospace",
};

export function applyThemeVars(el: HTMLElement, dark: boolean) {
  const vars = dark ? DARK_THEME_VARS : LIGHT_THEME_VARS;
  for (const [key, value] of Object.entries(vars)) {
    el.style.setProperty(key, value);
  }
}

/** Blocking script for layout — applies theme before React hydrates. */
export function buildThemeInitScript(): string {
  const light = JSON.stringify(LIGHT_THEME_VARS);
  const dark = JSON.stringify(DARK_THEME_VARS);
  return `(function(){try{var k="${THEME_STORAGE_KEY}";var s=localStorage.getItem(k);var d=s==="dark"||(s!=="light"&&window.matchMedia("(prefers-color-scheme: dark)").matches);var v=d?${dark}:${light};var r=document.documentElement;r.classList.toggle("dark",d);r.style.colorScheme=d?"dark":"light";Object.keys(v).forEach(function(key){r.style.setProperty(key,v[key]);});}catch(e){}})();`;
}
