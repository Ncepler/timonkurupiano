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
  const doc = document as Document & { startViewTransition?: (f: () => void) => { ready: Promise<void>; finished: Promise<void> } };
  if (!doc.startViewTransition || matchMedia("(prefers-reduced-motion: reduce)").matches) return apply();
  // Measured before anything changes, and handed to the animation as plain numbers:
  // Safari ignores CSS variables there and opens the circle from the middle.
  const r = from?.getBoundingClientRect();
  const x = r ? r.left + r.width / 2 : innerWidth, y = r ? r.top + r.height / 2 : 0;
  const far = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  root.classList.add("theming");
  const change = doc.startViewTransition(apply);
  void change.ready.then(() => root.animate(
    { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${far}px at ${x}px ${y}px)`] },
    { duration: 700, easing: "cubic-bezier(0.77, 0, 0.175, 1)", pseudoElement: "::view-transition-new(root)" },
  )).catch(() => {});
  void change.finished.finally(() => root.classList.remove("theming"));
}
