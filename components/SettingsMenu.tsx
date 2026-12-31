"use client";

/* The settings corner. The window grows out of its button using the morphing
   menu from the menu-navigations skill (vendor/menu), with our own controls in it. */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { engine, growFrom, h, newId, toggle } from "@/vendor/menu/menu-core";
import { setPrefs, setTheme, usePrefs } from "@/lib/settings";

export default function SettingsMenu({ page, children, onOpen }: { page: string; children?: ReactNode; onOpen?: () => void }) {
  const [host, setHost] = useState<HTMLElement | null>(null);
  const opened = useRef(onOpen);
  opened.current = onOpen;
  const prefs = usePrefs();

  useEffect(() => {
    const wrap = document.querySelector<HTMLElement>(page);
    if (!wrap) return;
    const id = newId();
    const button = toggle(id, { text: false, open: "dots" });
    const main = h("div.mn-main");
    const panel = h("nav.mn-panel", { id, "aria-label": "Settings" }, main);
    const menu = engine("morphing", { bar: h("div.mn-bar.tk-gear", {}, button), panel, scrim: h("div.mn-scrim"), button }, {
      page: wrap,
      onToggle: (open: boolean) => { button.setAttribute("aria-label", open ? "Close settings" : "Open settings"); if (open) opened.current?.(); },
    }, { grow: () => growFrom(main, button.querySelector(".mn-icons")) });
    for (const el of [panel, panel.previousElementSibling, panel.nextElementSibling]) el?.classList.add("tk-menu");
    button.setAttribute("aria-label", "Open settings");
    // Its own empty space, and anything React redraws inside it, is not "outside".
    main.addEventListener("click", (e: Event) => e.stopPropagation());
    setHost(main);
    return () => { menu.destroy(); setHost(null); };
  }, [page]);

  if (!host) return null;
  return createPortal(
    <div className="prefs">
      <h2>Settings</h2>
      {children}
      <div className="pref">
        <span>Look</span>
        <div className="seg" role="group" aria-label="Light or dark">
          {(["dark", "light"] as const).map((t) => (
            <button key={t} aria-pressed={prefs.theme === t} onClick={(e) => setTheme(t, e.currentTarget)}>{t === "dark" ? "Candlelight" : "Daylight"}</button>
          ))}
        </div>
      </div>
      <label className="pref row"><span>Little note friend</span><input type="checkbox" checked={prefs.buddy} onChange={(e) => setPrefs({ buddy: e.target.checked })} /></label>
    </div>,
    host,
  );
}
