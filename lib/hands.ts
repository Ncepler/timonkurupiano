import type { Hand, Note } from "./types";

/* Splits notes into left and right hand by cost. Notes that start together form a
   group; inside a group the lower ones go left, so each group only needs a split
   point. A beam search keeps the cheapest histories, so a choice can be paid for
   by what comes after it. */

const MAX_NOTES = 5;
const REACH = 12; // an octave is comfortable
const STRETCH = 16; // a tenth is the limit

type Pos = { lo: number; hi: number; t: number; end: number; held: { p: number; end: number }[] };
type State = { L: Pos | null; R: Pos | null; cost: number; path: number[] };

export function groupNotes(notes: Note[], tolerance = 0.045): number[][] {
  const order = notes.map((_, i) => i).sort((a, b) => notes[a][1] - notes[b][1] || notes[a][0] - notes[b][0]);
  const groups: number[][] = [];
  let first = -Infinity;
  for (const i of order) {
    if (notes[i][1] - first > tolerance) { groups.push([i]); first = notes[i][1]; }
    else groups[groups.length - 1].push(i);
  }
  for (const g of groups) g.sort((a, b) => notes[a][0] - notes[b][0]);
  return groups;
}

function handCost(pitches: number[], prev: Pos | null, other: Pos | null, t: number, hand: Hand) {
  if (!pitches.length) return 0;
  let cost = 0;
  const lo = pitches[0], hi = pitches[pitches.length - 1], span = hi - lo;
  if (pitches.length > MAX_NOTES) cost += 80 * (pitches.length - MAX_NOTES);
  if (span > REACH) cost += (span - REACH) * 3;
  if (span > STRETCH) cost += 60 + (span - STRETCH) * 8;

  // Keys this hand is still holding count toward its reach (the pedal frees short ones).
  const held = prev?.held.filter((h) => h.end > t + 0.05) ?? [];
  if (held.length) {
    const all = [...held.map((h) => h.p), ...pitches];
    const spread = Math.max(...all) - Math.min(...all);
    if (spread > STRETCH) cost += Math.min(14, (spread - STRETCH) * 0.7);
    if (held.length + pitches.length > MAX_NOTES) cost += 8;
  }

  // Bringing in a hand that has not played yet costs its distance from home.
  if (!prev) cost += Math.abs((lo + hi) / 2 - (hand === "L" ? 48 : 72)) * 0.1;

  // Jumps cost more the less time there is to make them.
  if (prev) {
    const move = Math.abs((lo + hi) / 2 - (prev.lo + prev.hi) / 2);
    const gap = Math.max(0.08, t - prev.t);
    // The first few keys are free: the fingers are already there.
    cost += (Math.max(0, move - 4) * 0.18) / Math.min(1.5, gap * 2);
    if (move > REACH && gap < 0.25) cost += (move - REACH) * 2;
  }

  // Each hand has a home side of the keyboard.
  const centre = (lo + hi) / 2;
  if (hand === "L" && centre > 62) cost += (centre - 62) * 0.55;
  if (hand === "R" && centre < 60) cost += (60 - centre) * 0.55;

  // Crossing: this hand reaching past where the other one is.
  if (other && t - other.t < 0.6) {
    if (hand === "L" && hi >= other.lo) cost += 6 + (hi - other.lo);
    if (hand === "R" && lo <= other.hi) cost += 6 + (other.hi - lo);
  }
  return cost;
}

function advance(prev: Pos | null, idx: number[], notes: Note[], t: number): Pos | null {
  if (!idx.length) return prev;
  const ps = idx.map((i) => notes[i][0]);
  const held = [...(prev?.held.filter((h) => h.end > t + 0.05) ?? []), ...idx.map((i) => ({ p: notes[i][0], end: notes[i][1] + notes[i][2] }))];
  return { lo: ps[0], hi: ps[ps.length - 1], t, end: Math.max(...held.map((h) => h.end)), held };
}

export function splitHands(notes: Note[], beam = 64): string {
  let states: State[] = [{ L: null, R: null, cost: 0, path: [] }];
  const groups = groupNotes(notes);
  for (const g of groups) {
    const t = notes[g[0]][1];
    const next = new Map<string, State>();
    for (const s of states) {
      for (let k = 0; k <= g.length; k++) {
        const l = g.slice(0, k), r = g.slice(k);
        const lp = l.map((i) => notes[i][0]), rp = r.map((i) => notes[i][0]);
        let cost = s.cost + handCost(lp, s.L, s.R, t, "L") + handCost(rp, s.R, s.L, t, "R");
        // Two hands splitting a close cluster is awkward.
        if (lp.length && rp.length && rp[0] - lp[lp.length - 1] < 3) cost += 3;
        const L = advance(s.L, l, notes, t), R = advance(s.R, r, notes, t);
        const key = `${L?.lo},${L?.hi},${R?.lo},${R?.hi}`;
        const had = next.get(key);
        if (!had || cost < had.cost) next.set(key, { L, R, cost, path: [...s.path, k] });
      }
    }
    states = [...next.values()].sort((a, b) => a.cost - b.cost).slice(0, beam);
  }
  const out: Hand[] = Array(notes.length).fill("R");
  states[0]?.path.forEach((k, gi) => groups[gi].forEach((i, j) => { out[i] = j < k ? "L" : "R"; }));
  return out.join("");
}
