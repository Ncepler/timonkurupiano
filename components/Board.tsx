"use client";

import { useEffect, useMemo, useRef } from "react";
import type { Conductor } from "@/lib/conductor";
import { draw, FULL, keyAt, keyRange, noteName, viewKeys, whiteIndex, type View } from "./draw";

export const ZOOM_MS = 900;

/* One canvas for the falling notes and the keys, so they can never drift apart. */
/** zoom: 0 shows the keys in play, 1 an octave or so more, 2 the whole piano. */
export default function Board({ conductor, view, zoom }: { conductor: Conductor; view: View; zoom: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const keys = useRef<ReturnType<typeof viewKeys>>([]);
  /** The white keys on screen now; eases toward the range asked for. */
  const shown = useRef<[number, number] | null>(null);
  const pointers = useRef(new Map<number, number>());
  const viewRef = useRef(view);
  viewRef.current = view;

  const { unit, stage, hand } = conductor.s;
  const fit = useMemo(() => {
    const song = conductor.song;
    return keyRange(song.notes.filter((n, i) => n[1] >= unit.start && n[1] < unit.end && (stage === "listen" || hand === "both" || song.hands[i] === hand)).map((n) => n[0]));
  }, [conductor, unit, stage, hand]);
  const octave = conductor.octave;
  const range: [number, number] = octave ? keyRange([fit[0] + 2, fit[1] - 2, octave.played, octave.wanted]) : zoom >= 2 ? FULL : zoom === 1 ? keyRange([fit[0] - 5, fit[1] + 5]) : fit;
  const target = useRef(range);
  target.current = range;

  useEffect(() => {
    const el = canvas.current!;
    const ctx = el.getContext("2d")!;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf = 0, last = 0, w = 0, h = 0;
    let from: [number, number] = [0, 0], goal = "", since = 0;
    const size = () => {
      const r = el.getBoundingClientRect();
      const dpr = Math.min(2, devicePixelRatio || 1);
      w = r.width; h = r.height;
      el.width = Math.round(w * dpr); el.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    const ro = new ResizeObserver(size);
    ro.observe(el);
    size();
    const frame = (now: number) => {
      conductor.tick(Math.min(0.064, last ? (now - last) / 1000 : 0.016));
      last = now;
      const [lo, hi] = target.current;
      const to: [number, number] = [whiteIndex(lo), whiteIndex(hi) + 1];
      shown.current ??= to;
      if (goal !== `${to}`) { goal = `${to}`; from = shown.current; since = now; }
      const t = still ? 1 : Math.min(1, (now - since) / ZOOM_MS);
      const e = t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
      shown.current = [from[0] + (to[0] - from[0]) * e, from[1] + (to[1] - from[1]) * e];
      keys.current = viewKeys(shown.current[0], shown.current[1], w);
      draw(ctx, w, h, keys.current, conductor, viewRef.current);
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); };
  }, [conductor]);

  const lift = (id: number) => {
    const p = pointers.current.get(id);
    if (p === undefined) return;
    pointers.current.delete(id);
    conductor.lift(p);
  };

  return (
    <canvas
      ref={canvas}
      className="board"
      role="img"
      aria-label={`Falling notes over a keyboard from ${noteName(range[0])}${Math.floor(range[0] / 12) - 1} to ${noteName(range[1])}${Math.floor(range[1] / 12) - 1}. Right hand notes are solid amber, left hand notes are outlined blue. Each shows its note name.`}
      data-range={range.join("-")}
      onPointerDown={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        const pitch = keyAt(keys.current, e.clientX - r.left, e.clientY - r.top, r.height);
        if (pitch === null) return;
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        pointers.current.set(e.pointerId, pitch);
        // A tapped key always sounds: it is the only piano on a phone.
        conductor.press(pitch, e.timeStamp, true);
      }}
      onPointerUp={(e) => lift(e.pointerId)}
      onPointerCancel={(e) => lift(e.pointerId)}
      onLostPointerCapture={(e) => lift(e.pointerId)}
    />
  );
}
