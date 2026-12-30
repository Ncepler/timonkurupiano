"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { curtainLift } from "../vendor/kopp/kopp-preloaders.js";
import Embers from "./Embers";

const SEEN = "tk-curtain";

export default function Hero({ image, learn }: { image?: string; learn?: string }) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = ref.current!;
    let seen = false;
    try { seen = !!localStorage.getItem(SEEN); } catch {}
    if (seen) { el.removeAttribute("data-kp-pending"); return; }
    // First visit only. Any click, key or scroll skips it (the library's own rule).
    const fx = curtainLift(el, { logo: "Timon Kuru", color: "#2b1b12", hold: 350, ready: document.fonts.ready });
    // Stored once it has finished, so a dev double-mount does not eat the only play.
    void fx.finished.then(() => {
      if (!el.isConnected) return;
      try { localStorage.setItem(SEEN, "1"); } catch {}
      // The headline says the name from here on, so the travelling mark bows out.
      el.querySelector(".kp-cl-logo")?.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 600, fill: "forwards" });
    });
    return () => fx.remove();
  }, []);

  return (
    <section ref={ref} className="hero" data-kp-pending="" suppressHydrationWarning>
      <div data-kp-hero="">
        <div data-kp-media="">
          <div className="candle" aria-hidden="true" />
          {image && <div className="hero-shot" aria-hidden="true"><img src={image} alt="" fetchPriority="high" /></div>}
          <Embers />
        </div>
        <div data-kp-copy="">
          <div className="hero-copy">
            <h1>
              <span className="kp-mask"><span className="kp-mask-in" data-kp-line="">Timon</span></span>{" "}
              <span className="kp-mask"><span className="kp-mask-in" data-kp-line="">Kuru</span></span>
            </h1>
            <p data-kp-fade="">Composer</p>
            <div data-kp-fade="" className="hero-actions">
              {learn && <Link className="learn" href={learn}>Learn the theme</Link>}
              <a className="down" href="#pieces">Hear the music</a>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
