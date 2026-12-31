import { groupNotes } from "./hands";
import type { Hand, Song } from "./types";

export type Step = { t: number; notes: number[] };
export type HandPick = Hand | "both";

export function stepsFor(song: Song, start: number, end: number, hand: HandPick): Step[] {
  const idx = song.notes.map((_, i) => i).filter((i) => {
    const s = song.notes[i][1];
    return s >= start && s < end && (hand === "both" || song.hands[i] === hand);
  });
  const sub = idx.map((i) => song.notes[i]);
  // Notes rolled within a tenth of a second or so are one chord to a learner.
  return groupNotes(sub, 0.12).map((g) => ({ t: sub[g[0]][1], notes: g.map((j) => idx[j]) }));
}

export const PERFECT_MS = 60;
export const OK_MS = 150;
/** A right note this close still counts as the note, just not as on time. */
export const WINDOW_MS = 300;

export type Verdict = "perfect" | "ok" | "early" | "late" | "wrong";

export type TimedRun = {
  expected: { i: number; step: number; pitch: number; t: number; hit: Verdict | null }[];
  extra: number;
};

export const timedRun = (song: Song, steps: Step[]): TimedRun => ({
  expected: steps.flatMap((s, step) => s.notes.map((i) => ({ i, step, pitch: song.notes[i][0], t: song.notes[i][1], hit: null }))),
  extra: 0,
});

/** `at` is the song time of the key press; `rate` turns song seconds into real ones. */
export function judge(run: TimedRun, pitch: number, at: number, rate: number): { verdict: Verdict; step: number | null } {
  let best: TimedRun["expected"][number] | null = null;
  let bestMs = Infinity;
  for (const e of run.expected) {
    if (e.hit || e.pitch !== pitch) continue;
    const ms = ((at - e.t) / rate) * 1000;
    if (Math.abs(ms) < Math.abs(bestMs)) { best = e; bestMs = ms; }
  }
  if (!best || Math.abs(bestMs) > WINDOW_MS) { run.extra++; return { verdict: "wrong", step: null }; }
  const off = Math.abs(bestMs);
  best.hit = off <= PERFECT_MS ? "perfect" : off <= OK_MS ? "ok" : bestMs < 0 ? "early" : "late";
  return { verdict: best.hit, step: best.step };
}

export type Score = { accuracy: number; onTime: number; clean: boolean };

export function scoreTimed(run: TimedRun): Score {
  const total = run.expected.length;
  if (!total) return { accuracy: 0, onTime: 0, clean: false };
  const hit = run.expected.filter((e) => e.hit).length;
  const onTime = run.expected.filter((e) => e.hit === "perfect" || e.hit === "ok").length / total;
  const accuracy = hit / (total + run.extra);
  return { accuracy, onTime, clean: accuracy >= 0.9 && onTime >= 0.8 };
}

export function scoreWait(right: number, wrong: number): Score {
  const accuracy = right + wrong ? right / (right + wrong) : 0;
  return { accuracy, onTime: 1, clean: right > 0 && accuracy >= 0.9 };
}
