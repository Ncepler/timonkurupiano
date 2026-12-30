import { estimateTempo, makeChunks } from "./chunks";
import { splitHands } from "./hands";
import type { Note, Pedal, Song, Tempo } from "./types";

export type RawSong = { title?: string; tempo?: Partial<Tempo> | number; notes: Note[]; pedal?: Pedal[] };

export function buildSong(raw: RawSong, override: Partial<Tempo> = {}, title = "Untitled"): Song {
  const notes = raw.notes
    .filter((n) => n.length >= 4 && n[0] >= 21 && n[0] <= 108 && n[2] > 0)
    .map((n) => [n[0], Math.round(n[1] * 1000) / 1000, Math.round(n[2] * 1000) / 1000, Math.round(n[3])] as Note)
    .sort((a, b) => a[1] - b[1] || a[0] - b[0]);
  const given = typeof raw.tempo === "number" ? { bpm: raw.tempo } : raw.tempo;
  const beatsPerBar = override.beatsPerBar ?? given?.beatsPerBar ?? 4;
  const tempo = { ...estimateTempo(notes, beatsPerBar), ...given, ...override };
  const pedal = raw.pedal ?? [];
  return { title: raw.title || title, tempo, notes, pedal, hands: splitHands(notes), chunks: makeChunks(notes, pedal, tempo) };
}

/* Notes a human should look at against the video. */
export function doubtful(song: Song): { i: number; why: string }[] {
  const out: { i: number; why: string }[] = [];
  song.notes.forEach(([p, s, d, v], i) => {
    if (v < 25) out.push({ i, why: "very quiet (may be a ghost note)" });
    else if (d < 0.06) out.push({ i, why: "very short" });
    else if (p < 29 || p > 100) out.push({ i, why: "extreme register" });
    else if (song.notes.some(([q, t], j) => j !== i && Math.abs(t - s) < 0.04 && p - q === 12 && song.notes[j][3] > v * 2)) out.push({ i, why: "much softer octave above another note (overtone?)" });
    else if (song.notes.some(([q, t, e], j) => j < i && q === p && s - t < 0.08 && t + e >= s)) out.push({ i, why: "same key twice almost at once" });
  });
  return out;
}
