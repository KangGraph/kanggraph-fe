import { useSyncExternalStore } from "react";

export type Theme = "system" | "light" | "dark";
const mediaQuery = "(prefers-color-scheme: dark)";

function getSnapshot() {
  const saved = localStorage.getItem("theme");
  if (saved === "light" || saved === "dark") return saved;
  return matchMedia(mediaQuery).matches ? "system-dark" : "system-light";
}

function subscribe(notify: () => void) {
  const media = matchMedia(mediaQuery);
  const apply = () => {
    document.documentElement.classList.toggle(
      "dark",
      getSnapshot().endsWith("dark"),
    );
    notify();
  };
  apply();
  media.addEventListener("change", apply);
  window.addEventListener("storage", apply);
  window.addEventListener("chat-theme", apply);
  return () => {
    media.removeEventListener("change", apply);
    window.removeEventListener("storage", apply);
    window.removeEventListener("chat-theme", apply);
  };
}

function setTheme(theme: Theme) {
  localStorage.setItem("theme", theme);
  window.dispatchEvent(new Event("chat-theme"));
}

export function useTheme() {
  const snapshot = useSyncExternalStore(
    subscribe,
    getSnapshot,
    () => "system-light" as const,
  );
  const theme =
    snapshot === "light" || snapshot === "dark" ? snapshot : "system";
  return { theme, dark: snapshot.endsWith("dark"), setTheme } as const;
}
