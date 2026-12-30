"use client";

import { useEffect, useRef } from "react";

/* A few sparks rising off the candlelight, only in the hero. Stops when it is off
   screen or the tab is hidden; reduced motion gets a still scatter. */
export default function Embers() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = ref.current!, ctx = el.getContext("2d")!;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let w = 0, h = 0, raf = 0, last = 0, seen = true;
    let dots: { x: number; y: number; r: number; v: number; a: number; phase: number }[] = [];
    const size = () => {
      const r = el.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1);
      w = r.width; h = r.height;
      el.width = w * dpr; el.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const count = Math.min(26, Math.round((w * h) / 42000));
      dots = Array.from({ length: count }, (_, i) => ({
        x: ((i * 0.618) % 1) * w, y: ((i * 0.377 + 0.2) % 1) * h,
        r: 0.7 + ((i * 0.29) % 1) * 1.3, v: 6 + ((i * 0.53) % 1) * 12,
        a: 0.15 + ((i * 0.71) % 1) * 0.4, phase: i,
      }));
      paint(0);
    };
    const paint = (t: number) => {
      ctx.clearRect(0, 0, w, h);
      for (const d of dots) {
        ctx.globalAlpha = d.a;
        ctx.fillStyle = "#f3b765";
        ctx.beginPath();
        ctx.arc(d.x + Math.sin(t / 2400 + d.phase) * 10, d.y, d.r, 0, Math.PI * 2);
        ctx.fill();
      }
    };
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000 || 0.016);
      last = now;
      for (const d of dots) { d.y -= d.v * dt; if (d.y < -4) d.y = h + 4; }
      paint(now);
      raf = requestAnimationFrame(tick);
    };
    const run = () => {
      cancelAnimationFrame(raf);
      raf = 0;
      if (!still && seen && !document.hidden) { last = performance.now(); raf = requestAnimationFrame(tick); }
    };
    const ro = new ResizeObserver(size);
    ro.observe(el);
    const io = new IntersectionObserver(([e]) => { seen = e.isIntersecting; run(); });
    io.observe(el);
    document.addEventListener("visibilitychange", run);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); document.removeEventListener("visibilitychange", run); };
  }, []);
  return <canvas ref={ref} className="embers" aria-hidden="true" />;
}
