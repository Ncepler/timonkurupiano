"use client";

import { useEffect, useMemo, useRef } from "react";
import type { Conductor } from "@/lib/conductor";
import { draw, keyAt, keyRange, layoutKeys, noteName, type View } from "./draw";

/* One canvas for the falling notes and the keys, so they can never drift apart. */
export default function Board({ conductor, view }: { conductor: Conductor; view: View }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const keys = useRef<ReturnType<typeof layoutKeys>>([]);
  const pointers = useRef(new Map<number, number>());
  const viewRef = useRef(view);
  viewRef.current = view;

  const { unit, stage, hand } = conductor.s;
  const range = useMemo(() => {
    const song = conductor.song;
    return keyRange(song.notes.filter((n, i) => n[1] >= unit.start && n[1] < unit.end && (stage === "listen" || hand === "both" || song.hands[i] === hand)).map((n) => n[0]));
  }, [conductor, unit, stage, hand]);

  useEffect(() => {
    const el = canvas.current!;
    const ctx = el.getContext("2d")!;
    let raf = 0, last = 0, w = 0, h = 0;
    const size = () => {
      const r = el.getBoundingClientRect();
      const dpr = Math.min(2, devicePixelRatio || 1);
      w = r.width; h = r.height;
      el.width = Math.round(w * dpr); el.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      keys.current = layoutKeys(range[0], range[1], w);
    };
    const ro = new ResizeObserver(size);
    ro.observe(el);
    size();
    const frame = (now: number) => {
      conductor.tick(Math.min(0.064, last ? (now - last) / 1000 : 0.016));
      last = now;
      draw(ctx, w, h, keys.current, conductor, viewRef.current);
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); };
  }, [conductor, range]);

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
      aria-label={`Falling notes over a keyboard from ${noteName(range[0])}${Math.floor(range[0] / 12) - 1} to ${noteName(range[1])}${Math.floor(range[1] / 12) - 1}. Right hand notes are solid amber marked R, left hand notes are striped blue marked L.`}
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
