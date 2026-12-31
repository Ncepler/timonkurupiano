"use client";

import { useEffect, useMemo, useRef } from "react";
import type { Conductor } from "@/lib/conductor";
import { draw, FULL, keyAt, keyboardHeight, keyRange, noteName, viewKeys, whiteIndex, type View } from "./draw";

export const ZOOM_MS = 1200;

/* One canvas for the falling notes and the keys, so they can never drift apart. */
/** zoom: 0 shows the keys in play, 1 an octave or so more, 2 the whole piano. */
export default function Board({ conductor, view, zoom, buddy }: { conductor: Conductor; view: View; zoom: number; buddy?: React.RefObject<HTMLDivElement | null> }) {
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
  const find = conductor.finding;
  /** On a narrow screen the finder keeps only the stretch from middle C to the note. */
  const narrow = typeof window !== "undefined" && window.innerWidth < 700;
  const range: [number, number] = find ? (narrow ? keyRange([60, find.target, ...(find.here ? [find.here] : [])]) : FULL) : octave ? keyRange([fit[0] + 2, fit[1] - 2, octave.played, octave.wanted]) : zoom >= 2 ? FULL : zoom === 1 ? keyRange([fit[0] - 5, fit[1] + 5]) : fit;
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
    /** The little note stands on the felt, just beside the key that is next. */
    const place = () => {
      const el = buddy?.current;
      if (!el) return;
      const want = conductor.status === "playing" && conductor.waiting && viewRef.current.keys ? conductor.steps[conductor.cursor] : undefined;
      const top = want && Math.max(...want.notes.map((i) => conductor.song.notes[i][0]));
      const k = keys.current.find((x) => x.pitch === top);
      const size = el.offsetWidth;
      const x = k ? (k.x + k.w * 1.3 + size < w ? k.x + k.w * 1.3 : k.x - size - k.w * 0.3) : 8;
      el.dataset.edge = x < 70 ? "left" : x > w - size - 70 ? "right" : "";
      el.style.transform = `translate(${Math.round(Math.max(4, Math.min(w - size - 4, x)))}px, ${Math.round(h - keyboardHeight(h, keys.current) - el.offsetHeight + 8)}px)`;
    };
    const frame = (now: number) => {
      conductor.tick(Math.min(0.064, last ? (now - last) / 1000 : 0.016));
      last = now;
      const [lo, hi] = target.current;
      const to: [number, number] = [whiteIndex(lo), whiteIndex(hi) + 1];
      shown.current ??= to;
      if (goal !== `${to}`) { goal = `${to}`; from = shown.current; since = now; }
      const t = still ? 1 : Math.min(1, (now - since) / ZOOM_MS);
      const e = t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
      // A camera zoom: the width shrinks by the same ratio each frame, about one still point.
      const a = from[1] - from[0], b = to[1] - to[0];
      const span = a * (b / a) ** e;
      const along = Math.abs(a - b) < 0.01 ? e : (a - span) / (a - b);
      const lo0 = from[0] + (to[0] - from[0]) * along;
      shown.current = [lo0, lo0 + span];
      keys.current = viewKeys(shown.current[0], shown.current[1], w);
      draw(ctx, w, h, keys.current, conductor, viewRef.current);
      place();
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); };
  }, [conductor, buddy]);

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
