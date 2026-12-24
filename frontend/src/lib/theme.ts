import { useEffect, useState } from "react";

const KEY = "argus.theme.v1";
const DARK = "(prefers-color-scheme: dark)";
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
  const [systemDark, setSystemDark] = useState(() => matchMedia(DARK).matches);
  const theme = preference ?? (systemDark ? "dark" : "light");

  useEffect(() => {
    const query = matchMedia(DARK);
    const update = () => setSystemDark(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);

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
