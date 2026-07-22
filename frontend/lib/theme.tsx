"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  THEME_STORAGE_KEY,
  applyThemeVars,
} from "./theme-tokens";

export { THEME_STORAGE_KEY } from "./theme-tokens";

type ThemeContextValue = {
  dark: boolean;
  setDark: (dark: boolean) => void;
  toggle: () => void;
  ready: boolean;
};

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function readStoredDark(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const stored = localStorage.getItem(THEME_STORAGE_KEY);
    if (stored === "dark") return true;
    if (stored === "light") return false;
  } catch {
    // ignore
  }
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

export function applyTheme(dark: boolean) {
  const el = document.documentElement;
  el.classList.toggle("dark", dark);
  el.style.colorScheme = dark ? "dark" : "light";
  applyThemeVars(el, dark);
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [dark, setDarkState] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const initial = readStoredDark();
    setDarkState(initial);
    applyTheme(initial);
    setReady(true);
  }, []);

  const setDark = useCallback((next: boolean) => {
    setDarkState(next);
    applyTheme(next);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, next ? "dark" : "light");
    } catch {
      // ignore
    }
  }, []);

  const toggle = useCallback(() => {
    setDarkState((prev) => {
      const next = !prev;
      applyTheme(next);
      try {
        localStorage.setItem(THEME_STORAGE_KEY, next ? "dark" : "light");
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  const value = useMemo(
    () => ({ dark, setDark, toggle, ready }),
    [dark, setDark, toggle, ready],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error("useTheme must be used within ThemeProvider");
  return ctx;
}

const ICONS = {
  sun: "M12 1v2 M12 21v2 M4.22 4.22l1.42 1.42 M18.36 18.36l1.42 1.42 M1 12h2 M21 12h2 M4.22 19.78l1.42-1.42 M18.36 5.64l1.42-1.42 M12 17a5 5 0 100-10 5 5 0 000 10z",
  moon: "M21 12.79A9 9 0 1111.21 3 7 7 0 0021 12.79z",
};

function ThemeIcon({ name, size = 11, stroke, sw = 2 }: { name: keyof typeof ICONS; size?: number; stroke: string; sw?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={stroke} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}>
      <path d={ICONS[name]} />
    </svg>
  );
}

export function ThemeToggle() {
  const { dark, toggle } = useTheme();

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={dark ? "Chuyển sang chế độ sáng" : "Chuyển sang chế độ tối"}
      style={{
        position: "relative",
        width: 52,
        height: 28,
        borderRadius: 999,
        border: "1.5px solid var(--border)",
        background: dark ? "var(--primary)" : "var(--surface-2)",
        cursor: "pointer",
        padding: 0,
        transition: "background .25s, border-color .25s",
        flexShrink: 0,
      }}
    >
      <span
        style={{
          position: "absolute",
          top: 3,
          left: dark ? 26 : 3,
          width: 20,
          height: 20,
          borderRadius: "50%",
          background: "var(--surface)",
          boxShadow: "0 1px 4px rgba(0,0,0,.22)",
          transition: "left .22s cubic-bezier(.4,0,.2,1)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <ThemeIcon
          name={dark ? "moon" : "sun"}
          stroke={dark ? "var(--primary)" : "oklch(0.65 0.18 60)"}
        />
      </span>
    </button>
  );
}
