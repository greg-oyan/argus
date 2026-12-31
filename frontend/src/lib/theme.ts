import { useEffect, useState } from "react";

const KEY = "argus.theme.v1";
type Theme = "light" | "dark";

function readPreference(): Theme | null {
  try {
    const value = localStorage.getItem(KEY);
    return value === "light" || value === "dark" ? value : null;
  } catch {
    return null;
  }
}

export function useTheme() {
  const [preference, setPreference] = useState(readPreference);
  // Dark is the designed look; light is a choice, not something the computer decides.
  const theme = preference ?? "dark";

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  function toggleTheme() {
    const next = theme === "dark" ? "light" : "dark";
    setPreference(next);
    try { localStorage.setItem(KEY, next); } catch { /* Keep the session choice. */ }
    return next;
  }

  return { theme, toggleTheme };
}
