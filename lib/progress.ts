import type { Chunk, Song } from "./types";

export type Stage = "listen" | "right" | "left" | "together" | "memory";
export type Mode = "wait" | "timed";
export const STAGES: Stage[] = ["listen", "right", "left", "together", "memory"];
export const START_TEMPO = 65;
const MIN_TEMPO = 35;

/** A unit is one chunk, two neighbouring chunks joined, or the whole song. */
export type Unit = { id: string; name: string; start: number; end: number; kind: "chunk" | "join" | "full"; chunks: number[] };

export type UnitState = {
  stage: Stage;
  /** Only "together" has two parts: waiting first, then in time. */
  mode: Mode;
  tempo: number;
  streak: number;
  fails: number;
  mastered: boolean;
  done: Stage[];
};

export type Progress = {
  v: 1; units: Record<string, UnitState>; at: number; current?: string;
  /** The exact note reached, so a refresh mid-step loses nothing. */
  pos?: { unit: string; stage: Stage; mode: Mode; cursor: number };
};

export const emptyProgress = (): Progress => ({ v: 1, units: {}, at: 0 });

export const unitKey = (c: Chunk) => `${c.id}@${c.start}-${c.end}`; // moving a boundary resets that chunk

/* A, B, A+B, C, B+C, ... then the whole song. */
export function pathFor(song: Song): Unit[] {
  const c = song.chunks;
  const units: Unit[] = [];
  c.forEach((x, i) => {
    units.push({ id: unitKey(x), name: x.name, start: x.start, end: x.end, kind: "chunk", chunks: [i] });
    if (i > 0) units.push({ id: `${unitKey(c[i - 1])}+${unitKey(x)}`, name: `${c[i - 1].name} + ${x.name}`, start: c[i - 1].start, end: x.end, kind: "join", chunks: [i - 1, i] });
  });
  if (c.length > 2) units.push({ id: `full:${c.map(unitKey).join(",")}`, name: "Whole piece", start: c[0].start, end: c[c.length - 1].end, kind: "full", chunks: c.map((_, i) => i) });
  return units;
}

export function stagesFor(song: Song, unit: Unit): Stage[] {
  const has = (h: "L" | "R") => song.notes.some((n, i) => song.hands[i] === h && n[1] >= unit.start && n[1] < unit.end);
  if (unit.kind !== "chunk") return ["listen", "together", "memory"];
  const both = has("L") && has("R");
  return STAGES.filter((s) => (s === "right" ? has("R") : s === "left" ? has("L") : s === "together" ? both : true));
}

export const freshState = (stage: Stage = "listen"): UnitState => ({ stage, mode: "wait", tempo: START_TEMPO, streak: 0, fails: 0, mastered: false, done: [] });

/** Move on without passing: "Skip this step". */
export const skipStep = (s: UnitState, stages: Stage[]): UnitState =>
  s.stage === "together" && s.mode === "wait" ? { ...s, mode: "timed", streak: 0, fails: 0 } : nextStage(s, stages);

function nextStage(state: UnitState, stages: Stage[]): UnitState {
  const i = stages.indexOf(state.stage);
  const done = [...new Set([...state.done, state.stage])];
  if (i < 0 || i === stages.length - 1) return { ...state, done, mastered: true, streak: 0 };
  const stage = stages[i + 1];
  return { ...state, done, stage, mode: stage === "memory" ? "timed" : "wait", streak: 0, fails: 0 };
}

/** One finished run. Returns the new state and whether the learner moved on. */
export function applyPass(state: UnitState, stages: Stage[], clean: boolean, mode: Mode): { state: UnitState; advanced: boolean } {
  if (state.stage === "listen") return { state: nextStage(state, stages), advanced: true };
  const s = { ...state };
  if (clean) {
    s.streak++;
    s.fails = 0;
    if (mode === "timed") s.tempo = Math.min(100, s.tempo + 10);
  } else {
    s.streak = 0;
    s.fails++;
    if (mode === "timed" && s.fails >= 2) { s.tempo = Math.max(MIN_TEMPO, s.tempo - 10); s.fails = 0; }
    // Coming back to a learned piece and missing it reopens it.
    if (s.stage === "memory") s.mastered = false;
  }
  // Passes in the other mode are extra practice and do not move the stage on.
  const wanted: Mode = s.stage === "together" ? s.mode : s.stage === "memory" ? "timed" : "wait";
  if (s.streak < 2 || (mode !== wanted && !(mode === "timed" && wanted === "wait"))) return { state: s, advanced: false };
  if (s.stage === "together" && s.mode === "wait" && mode === "wait") return { state: { ...s, mode: "timed", streak: 0 }, advanced: true };
  return { state: nextStage(s, stages), advanced: true };
}

/** A repeated phrase is taught once: its repeats count as learned with it. */
export function isLearned(song: Song, progress: Progress, unit: Unit): boolean {
  if (progress.units[unit.id]?.mastered) return true;
  if (unit.kind !== "chunk") return false;
  const chunk = song.chunks[unit.chunks[0]];
  const original = chunk.repeatOf && song.chunks.find((c) => c.id === chunk.repeatOf);
  return !!original && !progress.units[unit.id] && !!progress.units[unitKey(original)]?.mastered;
}

export const nextUnit = (song: Song, progress: Progress) => pathFor(song).find((u) => !isLearned(song, progress, u));

/* Back after a break: learned units are checked once from memory, with no hints. */
export const BREAK_MS = 4 * 60 * 60 * 1000;
export const reviewList = (progress: Progress, units: Unit[], now: number) =>
  progress.at && now - progress.at > BREAK_MS ? units.filter((u) => progress.units[u.id]?.mastered).map((u) => u.id) : [];

export function loadProgress(slug: string): Progress {
  try {
    const p = JSON.parse(localStorage.getItem(`tk:${slug}`) ?? "null");
    if (p?.v === 1 && p.units) return p;
  } catch {}
  return emptyProgress();
}
export function saveProgress(slug: string, p: Progress) {
  try { localStorage.setItem(`tk:${slug}`, JSON.stringify(p)); } catch {}
}

/** How much of the whole piece is behind you, 0 to 100. */
export function percentDone(song: Song, progress: Progress): number {
  let done = 0, total = 0;
  for (const u of pathFor(song)) {
    const stages = stagesFor(song, u);
    total += stages.length;
    done += isLearned(song, progress, u) ? stages.length : stages.filter((s) => progress.units[u.id]?.done.includes(s)).length;
  }
  return total ? Math.round((done / total) * 100) : 0;
}
