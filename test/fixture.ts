import type { Note } from "../lib/types";

/* A made-up exercise for tests only: it is not a piece by anyone and never ships.
   8 bars of 4/4 at 90 bpm: A A' B A. */
export function fixture() {
  const beat = 60 / 90;
  const notes: Note[] = [];
  const bar = (n: number, melody: number[], bass: [number, number]) => {
    const t = 0.5 + n * beat * 4;
    melody.forEach((p, i) => notes.push([p, t + i * beat, beat * (i === melody.length - 1 ? (4 - i) * 0.8 : 0.9), 80]));
    notes.push([bass[0], t, beat * 1.9, 60], [bass[1], t + beat * 2, beat * 1.9, 60]);
  };
  const A: [number[], [number, number]][] = [[[72, 74, 76, 79], [48, 55]], [[77, 76, 74], [43, 50]]];
  const B: [number[], [number, number]][] = [[[81, 79, 77, 76], [53, 57]], [[74, 76, 72], [48, 43]]];
  [A, A, B, A].forEach((section, s) => section.forEach(([m, b], i) => bar(s * 2 + i, m, b)));
  return { tempo: { bpm: 90, beatsPerBar: 4, downbeat: 0.5 }, notes, pedal: [] };
}
