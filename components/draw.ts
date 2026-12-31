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

export const FULL: [number, number] = [21, 108];
/** How many white keys lie below a pitch. */
export const whiteIndex = (p: number) => { let n = 0; for (let q = FULL[0]; q < p; q++) if (!isBlack(q)) n++; return n; };

/** The keys seen through a window from white key `from` to `to`, which may be fractions. */
export function viewKeys(from: number, to: number, width: number): Key[] {
  const ww = width / (to - from);
  return layoutKeys(FULL[0], FULL[1], whiteIndex(FULL[1] + 1) * ww)
    .map((k) => ({ ...k, x: k.x - from * ww }))
    .filter((k) => k.x + k.w > 0 && k.x < width);
}

export function layoutKeys(lo: number, hi: number, width: number): Key[] {
  const whites: number[] = [];
  for (let p = lo; p <= hi; p++) if (!isBlack(p)) whites.push(p);
  const ww = width / whites.length;
  const keys: Key[] = whites.map((pitch, i) => ({ pitch, black: false, x: i * ww, w: ww }));
  for (let p = lo; p <= hi; p++) {
    if (!isBlack(p)) continue;
    const below = whites.indexOf(p - 1);
    if (below >= 0) keys.push({ pitch: p, black: true, x: (below + 1) * ww - ww * 0.29, w: ww * 0.58 });
  }
  return keys;
}

/** Taller on tall screens, but never so tall that narrow keys look like slats. */
export const keyboardHeight = (h: number, keys: Key[] = []) => {
  const white = keys.find((k) => !k.black)?.w ?? Infinity;
  return Math.round(Math.max(56, Math.min(220, Math.max(96, h * 0.36), white * 5.8)));
};

export function keyAt(keys: Key[], x: number, y: number, h: number): number | null {
  const kh = keyboardHeight(h, keys), top = h - kh;
  if (y < top) return null;
  if (y < top + kh * 0.62) {
    const b = keys.find((k) => k.black && x >= k.x && x <= k.x + k.w);
    if (b) return b.pitch;
  }
  return keys.find((k) => !k.black && x >= k.x && x < k.x + k.w)?.pitch ?? null;
}

export type View = { notes: boolean; keys: boolean; names: boolean; light: boolean };
const BADGE = ["#e8a657", "#86bfd6", "#a5d68e"];

/** Right hand: solid amber, round. Left hand: outlined blue, square. Each says its note. */
export function draw(ctx: CanvasRenderingContext2D, w: number, h: number, keys: Key[], c: Conductor, view: View) {
  const kh = keyboardHeight(h, keys), line = h - kh;
  const song = c.song, u = c.s.unit;
  const span = 2.6; // song seconds visible above the keys
  const px = line / span;
  const byPitch = new Map(keys.map((k) => [k.pitch, k]));
  ctx.clearRect(0, 0, w, h);

  // Lane guides at every C and F, and bar lines.
  ctx.fillStyle = view.light ? "rgba(60,38,18,.11)" : "rgba(239,228,210,.07)";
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
    // Notes of the chord being asked for sit together on the line.
    const at = target?.notes.includes(i) ? target.t : start;
    const y2 = line - (at - c.time) * px;
    const y1 = y2 - Math.max(18, dur * px - 2);
    const k = byPitch.get(pitch);
    if (!k || y1 > line || y2 < 0 || !view.notes) return;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, w, line);
    ctx.clip();
    ctx.globalAlpha = mine ? 1 : 0.2;
    const x = k.x + 2, bw = Math.max(6, k.w - 4), bh = y2 - y1;
    const wanted = !!target?.notes.includes(i) && mine;
    // Right is a solid bar of candle gold. Left is an outlined blue one: shape, not just colour.
    ctx.shadowColor = hand === "R" ? "rgba(240,179,90,.55)" : "rgba(134,191,214,.5)";
    ctx.shadowBlur = mine ? (wanted ? 22 : 10) : 0;
    ctx.beginPath();
    ctx.roundRect(x, y1, bw, bh, Math.min(hand === "R" ? 10 : 4, bw / 2));
    const g = ctx.createLinearGradient(0, y1, 0, y2);
    if (hand === "R") { g.addColorStop(0, "#c98a3c"); g.addColorStop(1, "#ffd08a"); }
    else { g.addColorStop(0, "#1f4152"); g.addColorStop(1, "#356a82"); }
    ctx.fillStyle = g;
    ctx.fill();
    ctx.shadowBlur = 0;
    if (hand === "L") { ctx.strokeStyle = "#a9dbee"; ctx.lineWidth = 2; ctx.stroke(); }
    if (wanted) { ctx.strokeStyle = "#fff6e4"; ctx.lineWidth = 2.5; ctx.stroke(); }
    // Letters fade in as the keys widen, so a zoom never makes them pop.
    const fade = view.names ? Math.min(1, (bw - 9) / 5) : 0;
    if (fade > 0) {
      ctx.globalAlpha *= fade;
      ctx.fillStyle = hand === "R" ? "#3a2408" : "#e6f6fd";
      ctx.font = `700 ${bw >= 18 ? 12 : 9}px system-ui, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "alphabetic";
      ctx.fillText(noteName(pitch), x + bw / 2, y2 - 5);
    }
    ctx.restore();
  });

  for (const i of target?.notes ?? []) lit.set(song.notes[i][0], c.handOf(i));
  const find = c.finding;
  if (find) {
    const marks = new Map<number, "L" | "R" | "X">([[find.target, "R"]]);
    if (find.here !== null && find.here !== find.target) marks.set(find.here, "X");
    keyboard(ctx, w, line, kh, keys, c, marks, view.names);
    // Numbered stepping stones: middle C, the right C, then the note.
    const anchor = Math.floor(find.target / 12) * 12;
    const stones = [...new Set([60, anchor, find.target])];
    stones.forEach((p, i) => {
      const k = keys.find((x) => x.pitch === p);
      if (!k) return;
      // On the key itself, so the card above can never hide it.
      const x = k.x + k.w / 2, y = line + kh * (k.black ? 0.45 : 0.76);
      ctx.fillStyle = BADGE[i];
      ctx.strokeStyle = "#1a1008";
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(x, y, 10, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = "#1a1008";
      ctx.font = "700 12px system-ui, sans-serif";
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText(String(i + 1), x, y + 0.5);
    });
    return;
  }
  // Wrong octave: only the key played and the key meant, whatever help is showing.
  if (c.octave) {
    const hand = target?.notes.find((i) => song.notes[i][0] === c.octave!.wanted);
    keyboard(ctx, w, line, kh, keys, c, new Map([[c.octave.wanted, hand === undefined ? "R" : c.handOf(hand)], [c.octave.played, "X"]]), view.names);
  } else keyboard(ctx, w, line, kh, keys, c, view.keys ? lit : new Map(), view.names);
}

/* A piano seen from the bench: felt strip, ivory with a front lip, ebony with a shine. */
function keyboard(ctx: CanvasRenderingContext2D, w: number, line: number, kh: number, keys: Key[], c: Conductor, lit: Map<number, "L" | "R" | "X">, names: boolean) {
  ctx.fillStyle = "#0b0706";
  ctx.fillRect(0, line, w, kh);
  const top = line + 7, full = kh - 7;
  const shade = (y0: number, y1: number, stops: [number, string][]) => {
    const g = ctx.createLinearGradient(0, y0, 0, y1);
    for (const [at, col] of stops) g.addColorStop(at, col);
    return g;
  };
  for (const black of [false, true]) {
    for (const k of keys) {
      if (k.black !== black) continue;
      const height = black ? full * 0.62 : full - 2;
      const flash = c.flash.get(k.pitch);
      const hand = lit.get(k.pitch);
      const down = c.down.has(k.pitch) || !!flash;
      const y = top + (down ? 2 : 0);
      const tint = flash ? (flash.verdict === "wrong" ? "#e0705a" : flash.verdict === "early" || flash.verdict === "late" ? "#e2c77e" : "#a5d68e")
        : hand ? (hand === "X" ? "#e0705a" : hand === "R" ? "#f4b861" : "#7fbdd6") : null;
      if (black) {
        ctx.fillStyle = "rgba(0,0,0,.45)";
        ctx.fillRect(k.x + 2, top, k.w, height + (down ? 1 : 5));
        ctx.beginPath();
        ctx.roundRect(k.x, y - 1, k.w, height, [0, 0, 4, 4]);
        ctx.fillStyle = "#0d0a09";
        ctx.fill();
        ctx.beginPath();
        ctx.roundRect(k.x + k.w * 0.14, y - 1, k.w * 0.72, height - (down ? 4 : 9), [0, 0, 3, 3]);
        ctx.fillStyle = tint ?? shade(y, y + height, [[0, "#14100e"], [0.75, "#2a221e"], [1, "#4a3e36"]]);
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.roundRect(k.x + 0.75, y, k.w - 1.5, height, [0, 0, 6, 6]);
        ctx.fillStyle = tint ?? shade(y, y + height, [[0, "#c9bda6"], [0.12, "#efe7d6"], [1, "#fffaf0"]]);
        ctx.fill();
        // The front lip.
        ctx.beginPath();
        ctx.roundRect(k.x + 0.75, y + height - (down ? 3 : 6), k.w - 1.5, down ? 3 : 6, [0, 0, 6, 6]);
        ctx.fillStyle = "rgba(74,52,30,.28)";
        ctx.fill();
      }
      ctx.textAlign = "center";
      ctx.textBaseline = "alphabetic";
      if (hand && names && k.w >= 11) {
        ctx.fillStyle = "#1a120c";
        ctx.font = "700 12px system-ui, sans-serif";
        ctx.fillText(noteName(k.pitch), k.x + k.w / 2, y + height - (black ? 14 : 24));
      }
      if (!black && k.pitch % 12 === 0 && k.w >= 11) {
        ctx.fillStyle = "#7a6650";
        ctx.font = "600 10px system-ui, sans-serif";
        ctx.fillText(`C${k.pitch / 12 - 1}`, k.x + k.w / 2, y + height - 10);
      }
    }
  }
  // The felt strip and the shadow of the case over the back of the keys.
  ctx.fillStyle = "#7a2a22";
  ctx.fillRect(0, line + 3, w, 4);
  ctx.fillStyle = "#e8a657";
  ctx.fillRect(0, line, w, 2);
  ctx.fillStyle = shade(top, top + 14, [[0, "rgba(0,0,0,.4)"], [1, "rgba(0,0,0,0)"]]);
  ctx.fillRect(0, top, w, 14);
}
