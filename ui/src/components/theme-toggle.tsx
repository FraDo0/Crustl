"use client";

import { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";

const KEY = "crustl-theme";

/** Dark/light switch. Persists to localStorage; the pre-paint script in
    layout.tsx applies the saved choice before first render. */
export function ThemeToggle() {
  const [light, setLight] = useState<boolean | null>(null);

  useEffect(() => {
    setLight(document.documentElement.classList.contains("light"));
  }, []);

  const toggle = () => {
    const el = document.documentElement;
    const next = !el.classList.contains("light");
    el.classList.toggle("light", next);
    el.classList.toggle("dark", !next);
    try {
      localStorage.setItem(KEY, next ? "light" : "dark");
    } catch {
      /* private mode — theme still applies for the session */
    }
    setLight(next);
  };

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={light ? "Switch to dark mode" : "Switch to light mode"}
      title={light ? "Dark mode" : "Light mode"}
      className="h-9 w-9 rounded-lg border border-border inline-flex items-center justify-center text-muted-foreground hover:bg-muted/50 hover:text-foreground transition-colors"
    >
      {light ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
    </button>
  );
}
