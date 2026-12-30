"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { doubtful } from "@/lib/build";
import { nameChunks } from "@/lib/chunks";
import { barLines, type Note, type Song, type SongMeta } from "@/lib/types";

const PX = 110; // per second
const ROW = 9;
const TOP = 26; // ruler
const NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
const label = (p: number) => `${NAMES[p % 12]}${Math.floor(p / 12) - 1}`;
const round = (n: number) => Math.round(n * 1000) / 1000;

export default function Edit() {
  const [songs, setSongs] = useState<SongMeta[]>([]);
  const [slug, setSlug] = useState("");
  const [song, setSong] = useState<Song | null>(null);
  const [sel, setSel] = useState<number | null>(null);
  const [dirty, setDirty] = useState(false);
  const [status, setStatus] = useState("");
  const undo = useRef<Song[]>([]);
  const canvas = useRef<HTMLCanvasElement>(null);
  const media = useRef<HTMLVideoElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const drag = useRef<number | null>(null);
  const meta = songs.find((s) => s.slug === slug);

  useEffect(() => {
    fetch("/api/edit").then((r) => r.json()).then((list: SongMeta[]) => { setSongs(list); setSlug(list[0]?.slug ?? ""); });
  }, []);
  useEffect(() => {
    if (!slug) return;
    fetch(`/api/edit?slug=${slug}`).then((r) => r.json()).then((s) => { setSong(s); setSel(null); setDirty(false); undo.current = []; });
  }, [slug]);
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (dirty) e.preventDefault(); };
    addEventListener("beforeunload", warn);
    return () => removeEventListener("beforeunload", warn);
  }, [dirty]);

  const odd = useMemo(() => (song ? doubtful(song) : []), [song]);
  const [lo, hi] = useMemo(() => {
    if (!song?.notes.length) return [48, 84];
    const p = song.notes.map((n) => n[0]);
    return [Math.min(...p) - 3, Math.max(...p) + 3];
  }, [song]);
  const length = song ? Math.max(...song.notes.map((n) => n[1] + n[2]), ...song.chunks.map((c) => c.end), 4) + 2 : 0;
  const height = TOP + (hi - lo + 1) * ROW;

  const paint = useCallback(() => {
    const el = canvas.current, box = scroller.current;
    if (!el || !box || !song) return;
    const dpr = devicePixelRatio || 1, w = box.clientWidth, left = box.scrollLeft;
    if (el.width !== Math.round(w * dpr) || el.height !== Math.round(height * dpr)) {
      el.width = Math.round(w * dpr); el.height = Math.round(height * dpr);
      el.style.width = `${w}px`; el.style.height = `${height}px`;
    }
    const g = el.getContext("2d")!;
    g.setTransform(dpr, 0, 0, dpr, -left * dpr, 0);
    g.clearRect(left, 0, w, height);
    for (let p = lo; p <= hi; p++) {
      const y = TOP + (hi - p) * ROW;
      g.fillStyle = [1, 3, 6, 8, 10].includes(p % 12) ? "#171310" : "#201a15";
      g.fillRect(left, y, w, ROW - 1);
      if (p % 12 === 0) { g.fillStyle = "#8a7a64"; g.font = "9px system-ui"; g.fillText(label(p), left + 2, y + 8); }
    }
    const beat = 60 / song.tempo.bpm;
    const bars = barLines(song.tempo, 0, length);
    for (let i = 0; i < bars.length - 1; i++) {
      const step = bars.length > i + 1 ? (bars[i + 1] - bars[i]) / song.tempo.beatsPerBar : beat;
      for (let b = 0; b < song.tempo.beatsPerBar; b++) {
        g.fillStyle = b ? "rgba(255,255,255,.05)" : "rgba(255,255,255,.18)";
        g.fillRect((bars[i] + b * step) * PX, TOP, 1, height);
      }
    }
    const marked = new Set(odd.map((o) => o.i));
    song.notes.forEach(([p, s, d], i) => {
      const x = s * PX, y = TOP + (hi - p) * ROW;
      if (x + d * PX < left || x > left + w) return;
      g.fillStyle = song.hands[i] === "R" ? "#f0b35a" : "#86bfd6";
      g.fillRect(x, y, Math.max(3, d * PX - 1), ROW - 1);
      g.fillStyle = "#14100c";
      g.font = "8px system-ui";
      if (d * PX > 9) g.fillText(song.hands[i], x + 1, y + 7);
      if (marked.has(i)) { g.fillStyle = "#e5533d"; g.fillRect(x, y, 3, ROW - 1); }
      if (i === sel) { g.strokeStyle = "#fff"; g.lineWidth = 2; g.strokeRect(x - 1, y - 1, Math.max(3, d * PX - 1) + 2, ROW + 1); }
    });
    song.chunks.forEach((c) => {
      g.fillStyle = "#e8a657";
      g.fillRect(c.start * PX, 0, 2, height);
      g.fillRect(c.end * PX - 2, 0, 1, height);
      g.font = "600 12px system-ui";
      g.fillText(c.name, c.start * PX + 6, 16);
    });
    g.fillStyle = "#fff";
    g.fillRect((media.current?.currentTime ?? 0) * PX, 0, 1, height);
  }, [song, sel, odd, lo, hi, length, height]);

  useEffect(() => {
    let raf = 0;
    const tick = () => {
      const m = media.current, box = scroller.current;
      if (m && box && !m.paused) {
        const x = m.currentTime * PX;
        if (x > box.scrollLeft + box.clientWidth * 0.85 || x < box.scrollLeft) box.scrollLeft = x - 80;
      }
      paint();
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [paint]);

  const change = (next: Song) => { undo.current.push(song!); if (undo.current.length > 200) undo.current.shift(); setSong(next); setDirty(true); setStatus(""); };
  const setNote = (i: number, n: Partial<{ pitch: number; start: number; dur: number }>) => {
    const notes = song!.notes.map((x, j) => (j === i ? ([n.pitch ?? x[0], round(Math.max(0, n.start ?? x[1])), round(Math.max(0.03, n.dur ?? x[2])), x[3]] as Note) : x));
    change({ ...song!, notes });
  };
  const flip = (i: number) => change({ ...song!, hands: song!.hands.slice(0, i) + (song!.hands[i] === "L" ? "R" : "L") + song!.hands.slice(i + 1) });
  const remove = (i: number) => { change({ ...song!, notes: song!.notes.filter((_, j) => j !== i), hands: song!.hands.slice(0, i) + song!.hands.slice(i + 1) }); setSel(null); };
  const chunksTo = (chunks: Song["chunks"]) => change({ ...song!, chunks: nameChunks(song!.notes, chunks, song!.tempo) });
  const splitAtPlayhead = () => {
    const t = round(media.current?.currentTime ?? 0);
    const i = song!.chunks.findIndex((c) => t > c.start + 0.2 && t < c.end - 0.2);
    if (i < 0) return setStatus("Put the playhead inside a chunk first (click the ruler).");
    const c = song!.chunks[i];
    chunksTo([...song!.chunks.slice(0, i), { ...c, end: t }, { ...c, start: t }, ...song!.chunks.slice(i + 1)]);
  };
  const mergeNext = () => {
    const t = media.current?.currentTime ?? 0;
    const i = song!.chunks.findIndex((c) => t >= c.start && t < c.end);
    if (i < 0 || i === song!.chunks.length - 1) return setStatus("Put the playhead in the first of the two chunks.");
    chunksTo([...song!.chunks.slice(0, i), { ...song!.chunks[i], end: song!.chunks[i + 1].end }, ...song!.chunks.slice(i + 2)]);
  };
  const save = async () => {
    const r = await fetch(`/api/edit?slug=${slug}`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(song) });
    setStatus(r.ok ? "Saved." : `Not saved: ${await r.text()}`);
    if (r.ok) setDirty(false);
  };
  const stepBack = () => { const prev = undo.current.pop(); if (prev) { setSong(prev); setSel(null); setDirty(true); } };

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (!song || e.target instanceof HTMLInputElement) return;
      if ((e.metaKey || e.ctrlKey) && e.key === "z") { e.preventDefault(); return stepBack(); }
      if ((e.metaKey || e.ctrlKey) && e.key === "s") { e.preventDefault(); return void save(); }
      if (e.code === "Space") { e.preventDefault(); const m = media.current!; return m.paused ? void m.play() : m.pause(); }
      if (sel === null) return;
      const [p, s] = song.notes[sel];
      if (e.key === "f") flip(sel);
      else if (e.key === "Delete" || e.key === "Backspace") remove(sel);
      else if (e.key === "ArrowUp") setNote(sel, { pitch: Math.min(108, p + 1) });
      else if (e.key === "ArrowDown") setNote(sel, { pitch: Math.max(21, p - 1) });
      else if (e.key === "ArrowLeft") setNote(sel, { start: s - 0.01 });
      else if (e.key === "ArrowRight") setNote(sel, { start: s + 0.01 });
      else return;
      e.preventDefault();
    };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  });

  const at = (e: React.PointerEvent) => {
    const r = canvas.current!.getBoundingClientRect();
    const x = e.clientX - r.left + scroller.current!.scrollLeft, y = e.clientY - r.top;
    return { t: x / PX, y, p: hi - Math.floor((y - TOP) / ROW) };
  };
  const hit = (t: number, p: number) => song!.notes.findIndex(([q, s, d]) => q === p && t >= s && t <= s + Math.max(d, 4 / PX));

  if (!songs.length) return <main style={{ padding: 24 }}>No song has notes yet. Run <code>npm run build-song</code> first.</main>;
  const note = sel !== null ? song?.notes[sel] : null;

  return (
    <main style={{ padding: 12, fontSize: 14 }}>
      <style>{`.ed button,.ed select,.ed input{border:1px solid #4a3a2b;border-radius:4px;padding:4px 10px;background:#1e1611;color:inherit}.ed{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin:8px 0}`}</style>
      <div className="ed">
        <select value={slug} onChange={(e) => { if (!dirty || confirm("Drop unsaved changes?")) setSlug(e.target.value); }}>{songs.map((s) => <option key={s.slug} value={s.slug}>{s.title}</option>)}</select>
        <button onClick={() => void save()}>Save{dirty ? " *" : ""}</button>
        <button onClick={stepBack}>Undo</button>
        <button onClick={splitAtPlayhead}>Split chunk at playhead</button>
        <button onClick={mergeNext}>Merge chunk with next</button>
        <label>Speed <select defaultValue="1" onChange={(e) => { media.current!.playbackRate = Number(e.target.value); media.current!.defaultPlaybackRate = Number(e.target.value); }}><option value="1">100%</option><option value="0.5">50%</option><option value="0.25">25%</option></select></label>
        <span role="status">{status}</span>
      </div>
      <p style={{ color: "#b7a58d" }}>Click a note to select it: F flips hand, Delete removes, arrows move pitch and start. Double click an empty row to add a note. Drag an orange line to move a chunk boundary. Click the ruler to move the playhead; Space plays.</p>
      {meta && <video key={slug} ref={media} src={meta.video ?? meta.audio} poster={meta.poster} controls playsInline style={{ maxHeight: meta.video ? 260 : 48, maxWidth: "100%" }} />}
      <div ref={scroller} style={{ overflowX: "auto", marginTop: 8 }}>
        <div style={{ width: length * PX, height }}>
          <canvas
            ref={canvas}
            style={{ position: "sticky", left: 0, display: "block" }}
            onPointerDown={(e) => {
              if (!song) return;
              const { t, y, p } = at(e);
              const edge = song.chunks.findIndex((c, i) => i > 0 && Math.abs(c.start - t) * PX < 6);
              if (edge > 0) { undo.current.push(song); drag.current = edge; e.currentTarget.setPointerCapture(e.pointerId); return; }
              if (y < TOP) { if (media.current) media.current.currentTime = t; return; }
              const i = hit(t, p);
              setSel(i < 0 ? null : i);
            }}
            onPointerMove={(e) => {
              const i = drag.current;
              if (i === null || !song) return;
              const c = song.chunks;
              const t = round(Math.min(c[i].end - 0.2, Math.max(c[i - 1].start + 0.2, at(e).t)));
              setSong({ ...song, chunks: c.map((x, j) => (j === i ? { ...x, start: t } : j === i - 1 ? { ...x, end: t } : x)) });
              setDirty(true);
            }}
            onPointerUp={() => { if (drag.current !== null && song) { setSong({ ...song, chunks: nameChunks(song.notes, song.chunks, song.tempo) }); drag.current = null; } }}
            onDoubleClick={(e) => {
              if (!song) return;
              const { t, y, p } = at(e as unknown as React.PointerEvent);
              if (y < TOP || hit(t, p) >= 0) return;
              change({ ...song, notes: [...song.notes, [p, round(t), round(60 / song.tempo.bpm), 70]], hands: song.hands + (p < 60 ? "L" : "R") });
              setSel(song.notes.length);
            }}
          />
        </div>
      </div>
      {note && sel !== null && (
        <div className="ed">
          <b>{label(note[0])}</b>
          <label>start <input type="number" step="0.01" value={note[1]} onChange={(e) => setNote(sel, { start: Number(e.target.value) })} style={{ width: 90 }} /></label>
          <label>length <input type="number" step="0.05" value={note[2]} onChange={(e) => setNote(sel, { dur: Number(e.target.value) })} style={{ width: 80 }} /></label>
          <label>pitch <input type="number" min={21} max={108} value={note[0]} onChange={(e) => setNote(sel, { pitch: Number(e.target.value) })} style={{ width: 70 }} /></label>
          <button onClick={() => flip(sel)}>Hand: {song!.hands[sel]} (flip)</button>
          <button onClick={() => remove(sel)}>Delete</button>
        </div>
      )}
      <h2 style={{ fontSize: 22, marginTop: 16 }}>Check these against the video ({odd.length})</h2>
      <ul>
        {odd.map(({ i, why }) => (
          <li key={i}>
            <button style={{ textDecoration: "underline", padding: 4 }} onClick={() => { const n = song!.notes[i]; setSel(i); if (media.current) media.current.currentTime = Math.max(0, n[1] - 0.6); scroller.current!.scrollLeft = n[1] * PX - 300; }}>
              {song!.notes[i][1].toFixed(2)}s {label(song!.notes[i][0])}
            </button>{" "}{why}
          </li>
        ))}
      </ul>
    </main>
  );
}
