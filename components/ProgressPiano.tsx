"use client";

import { useEffect, useState } from "react";
import Buddy from "./Buddy";

const KEYS = 24;

/* The little break between steps: the keys you have earned light up one after
   another and the buddy hops along to where you have got to. */
export default function ProgressPiano({ from, to, buddy }: { from: number; to: number; buddy: boolean }) {
  const [shown, setShown] = useState(from);
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return setShown(to);
    let raf = 0;
    const began = performance.now() + 350;
    const step = (now: number) => {
      const t = Math.min(1, Math.max(0, (now - began) / 1400));
      setShown(from + (to - from) * (1 - (1 - t) ** 3));
      if (t < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [from, to]);
  const lit = Math.max(to > 0 ? 1 : 0, Math.round((shown / 100) * KEYS));
  return (
    <div className="earned" role="img" aria-label={`${to}% of the way through the piece`}>
      <p className="earned-pct" aria-hidden="true">{Math.round(shown)}<span>%</span></p>
      <div className="earned-keys" aria-hidden="true">
        {Array.from({ length: KEYS }, (_, i) => <i key={i} data-on={i < lit || undefined} />)}
        {buddy && <span className="earned-buddy" style={{ left: `${(Math.max(0.5, lit - 0.5) / KEYS) * 100}%` }}><Buddy mood="cheer" /></span>}
      </div>
      <p className="earned-note">of the way there</p>
    </div>
  );
}
