import { useSyncExternalStore } from "react";

export type Input = "tap" | "mic" | "midi";
export type Prefs = { theme: "dark" | "light"; input: Input; names: boolean; buddy: boolean; builder: boolean };
const KEY = "tk-settings";
const DEFAULTS: Prefs = { theme: "dark", input: "tap", names: true, buddy: true, builder: false };
/** Typed anywhere on the lesson, it unlocks the builder's shortcuts. Not a secret worth keeping. */
export const BUILDER_CODE = "1029384756";

let current: Prefs | null = null;
const listeners = new Set<() => void>();

export function prefs(): Prefs {
  if (current) return current;
  if (typeof window === "undefined") return DEFAULTS;
  try { current = { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") }; } catch { current = DEFAULTS; }
  return current!;
}

export function setPrefs(next: Partial<Prefs>) {
  current = { ...prefs(), ...next };
  try { localStorage.setItem(KEY, JSON.stringify(current)); } catch {}
  listeners.forEach((f) => f());
}

export const usePrefs = () =>
  useSyncExternalStore((f) => { listeners.add(f); return () => void listeners.delete(f); }, prefs, () => DEFAULTS);

/** Light and dark change places in a circle that opens from whatever was pressed. */
export function setTheme(theme: Prefs["theme"], from?: Element) {
  const root = document.documentElement;
  const apply = () => { root.dataset.theme = theme; setPrefs({ theme }); };
  const doc = document as Document & { startViewTransition?: (f: () => void) => { finished: Promise<void> } };
  if (!doc.startViewTransition || matchMedia("(prefers-reduced-motion: reduce)").matches) return apply();
  const r = from?.getBoundingClientRect();
  root.style.setProperty("--tx", `${r ? r.left + r.width / 2 : innerWidth}px`);
  root.style.setProperty("--ty", `${r ? r.top + r.height / 2 : 0}px`);
  root.classList.add("theming");
  void doc.startViewTransition(apply).finished.finally(() => root.classList.remove("theming"));
}
