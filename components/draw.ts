import type { Conductor } from "@/lib/conductor";
import { barLines } from "@/lib/types";

export type Key = { pitch: number; black: boolean; x: number; w: number };
const BLACK = new Set([1, 3, 6, 8, 10]);
export const isBlack = (p: number) => BLACK.has(p % 12);
export const noteName = (p: number) => ["C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B"][p % 12];

export const RIGHT = "#f0b35a";
export const LEFT = "#86bfd6";
const INK = "#efe4d2";

/** The stretch of keyboard worth showing: the notes in play, at least two octaves. */
export function keyRange(pitches: number[], minWhite = 14): [number, number] {
  let lo = pitches.length ? Math.min(...pitches) - 2 : 55;
  let hi = pitches.length ? Math.max(...pitches) + 2 : 77;
  const whites = () => { let n = 0; for (let p = lo; p <= hi; p++) if (!isBlack(p)) n++; return n; };
  for (let grow = 0; isBlack(lo) || isBlack(hi) || whites() < minWhite; grow++) {
    if (isBlack(lo)) lo--;
    else if (isBlack(hi)) hi++;
    else if (grow % 2) lo--;
    else hi++;
  }
  return [Math.max(21, lo), Math.min(108, hi)];
}

export function layoutKeys(lo: number, hi: number, width: number): Key[] {
  const whites: number[] = [];
  for (let p = lo; p <= hi; p++) if (!isBlack(p)) whites.push(p);
  const ww = width / whites.length;
  const keys: Key[] = whites.map((pitch, i) => ({ pitch, black: false, x: i * ww, w: ww }));
  for (let p = lo; p <= hi; p++) {
    if (!isBlack(p)) continue;
    const below = whites.indexOf(p - 1);
    if (below >= 0) keys.push({ pitch: p, black: true, x: (below + 1) * ww - ww * 0.31, w: ww * 0.62 });
  }
  return keys;
}

export const keyboardHeight = (h: number) => Math.round(Math.min(190, Math.max(92, h * 0.34)));

export function keyAt(keys: Key[], x: number, y: number, h: number): number | null {
  const kh = keyboardHeight(h), top = h - kh;
  if (y < top) return null;
  if (y < top + kh * 0.62) {
    const b = keys.find((k) => k.black && x >= k.x && x <= k.x + k.w);
    if (b) return b.pitch;
  }
  return keys.find((k) => !k.black && x >= k.x && x < k.x + k.w)?.pitch ?? null;
}

let stripes: CanvasPattern | null = null;
function hatch(ctx: CanvasRenderingContext2D) {
  if (stripes) return stripes;
  const c = document.createElement("canvas");
  c.width = c.height = 8;
  const g = c.getContext("2d")!;
  g.strokeStyle = "rgba(10,20,28,.55)";
  g.lineWidth = 2.5;
  for (const o of [-8, 0, 8]) { g.beginPath(); g.moveTo(o, 8); g.lineTo(o + 8, 0); g.stroke(); }
  return (stripes = ctx.createPattern(c, "repeat"));
}

export type View = { notes: boolean; keys: boolean };

/** Right hand: solid amber, round. Left hand: blue, striped, square. Both lettered. */
export function draw(ctx: CanvasRenderingContext2D, w: number, h: number, keys: Key[], c: Conductor, view: View) {
  const kh = keyboardHeight(h), line = h - kh;
  const song = c.song, u = c.s.unit;
  const span = 2.6; // song seconds visible above the keys
  const px = line / span;
  const byPitch = new Map(keys.map((k) => [k.pitch, k]));
  ctx.clearRect(0, 0, w, h);

  // Lane guides at every C and F, and bar lines.
  ctx.fillStyle = "rgba(239,228,210,.07)";
  for (const k of keys) if (!k.black && (k.pitch % 12 === 0 || k.pitch % 12 === 5)) ctx.fillRect(k.x, 0, 1, line);
  for (const t of barLines(song.tempo, c.time, c.time + span)) {
    const y = line - (t - c.time) * px;
    if (y < line) ctx.fillRect(0, y, w, 1);
  }

  const target = c.waiting ? c.steps[c.cursor] : undefined;
  const lit = new Map<number, "L" | "R">();
  const shown = c.handShown;

  song.notes.forEach(([pitch, start, dur], i) => {
    const hand = c.handOf(i);
    const mine = shown === "both" || hand === shown;
    if (start < u.start || start >= u.end) return;
    const sounding = !c.waiting && start <= c.time && start + dur > c.time && c.status === "playing";
    if (sounding && (mine || c.listening)) lit.set(pitch, hand);
    const y2 = line - (start - c.time) * px;
    const y1 = y2 - Math.max(10, dur * px - 2);
    const k = byPitch.get(pitch);
    if (!k || y1 > line || y2 < 0 || !view.notes) return;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, w, line);
    ctx.clip();
    ctx.globalAlpha = mine ? 1 : 0.22;
    const x = k.x + 1.5, bw = Math.max(5, k.w - 3);
    ctx.beginPath();
    ctx.roundRect(x, y1, bw, y2 - y1, hand === "R" ? Math.min(9, bw / 2) : 2);
    ctx.fillStyle = hand === "R" ? RIGHT : LEFT;
    ctx.fill();
    if (hand === "L") { ctx.fillStyle = hatch(ctx)!; ctx.fill(); }
    if (target?.notes.includes(i) && mine) { ctx.strokeStyle = INK; ctx.lineWidth = 2.5; ctx.stroke(); }
    if (bw >= 12 && y2 - y1 >= 14) {
      ctx.fillStyle = hand === "R" ? "#2a1a05" : "#06222d";
      ctx.beginPath();
      ctx.arc(x + bw / 2, y2 - 9, 7, 0, Math.PI * 2);
      ctx.fillStyle = INK;
      ctx.fill();
      ctx.fillStyle = "#1a120c";
      ctx.font = "700 9px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(hand, x + bw / 2, y2 - 8.5);
    }
    ctx.restore();
  });

  for (const i of target?.notes ?? []) lit.set(song.notes[i][0], c.handOf(i));

  // Keyboard
  ctx.fillStyle = "#5a2f22";
  ctx.fillRect(0, line, w, 3);
  const top = line + 3;
  for (const black of [false, true]) {
    for (const k of keys) {
      if (k.black !== black) continue;
      const height = black ? (kh - 3) * 0.62 : kh - 3;
      const flash = c.flash.get(k.pitch);
      const hand = view.keys ? lit.get(k.pitch) : undefined;
      const pressed = c.down.has(k.pitch);
      let fill = black ? "#1b1411" : "#eadfca";
      if (hand) fill = hand === "R" ? RIGHT : LEFT;
      if (pressed) fill = black ? "#6b5a48" : "#c3ab86";
      if (flash) fill = flash.verdict === "wrong" ? "#d8604a" : flash.verdict === "early" || flash.verdict === "late" ? "#d9c27a" : "#9fce8a";
      ctx.beginPath();
      ctx.roundRect(k.x + 0.5, top, k.w - 1, height, [0, 0, 4, 4]);
      ctx.fillStyle = fill;
      ctx.fill();
      if (hand === "L" && !flash) { ctx.fillStyle = hatch(ctx)!; ctx.fill(); }
      ctx.textAlign = "center";
      ctx.textBaseline = "alphabetic";
      if (hand) {
        ctx.fillStyle = "#1a120c";
        ctx.font = "700 11px system-ui, sans-serif";
        ctx.fillText(hand, k.x + k.w / 2, top + height - (black ? 8 : 22));
      }
      if (!black && k.pitch % 12 === 0) {
        ctx.fillStyle = "#6d5a45";
        ctx.font = "600 10px system-ui, sans-serif";
        ctx.fillText(`C${k.pitch / 12 - 1}`, k.x + k.w / 2, top + height - 7);
      }
    }
  }
}
