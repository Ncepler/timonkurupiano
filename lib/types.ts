/** [midi note, start seconds, duration seconds, velocity 1-127] */
export type Note = [number, number, number, number];
export type Hand = "L" | "R";
export type Pedal = { start: number; dur: number };
export type Tempo = {
  bpm: number;
  beatsPerBar: number;
  downbeat: number;
  /** Real bar lines in seconds, for a player who does not keep a strict grid. */
  bars?: number[];
};
export type Chunk = { id: string; start: number; end: number; name: string; repeatOf?: string };

export type Song = {
  title: string;
  tempo: Tempo;
  notes: Note[];
  pedal: Pedal[];
  /** One character per note, "L" or "R". */
  hands: string;
  chunks: Chunk[];
  /** Set by /edit so that the build script does not silently overwrite hand fixes. */
  edited?: boolean;
};

export type SongMeta = {
  slug: string;
  title: string;
  composer: string;
  line?: string;
  order?: number;
  /** Which files are present, worked out at build time. */
  audio?: string;
  video?: string;
  poster?: string;
  hasLesson: boolean;
};

export const barSeconds = (t: Tempo) => (60 / t.bpm) * t.beatsPerBar;

/** Bar lines from at or before `from` until one past `to`. */
export function barLines(t: Tempo, from: number, to: number): number[] {
  const bar = barSeconds(t);
  const lines = t.bars?.length ? [...t.bars] : [t.downbeat];
  while (lines[0] > from) lines.unshift(lines[0] - bar);
  while (lines[lines.length - 1] < to) lines.push(lines[lines.length - 1] + bar);
  return lines;
}
