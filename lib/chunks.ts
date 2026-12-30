import { barLines, barSeconds, type Chunk, type Note, type Pedal, type Tempo } from "./types";

/* Estimate the beat from the gaps between onsets: the period whose grid the onsets
   sit closest to. meta.json can override it, which is the right fix when it is wrong. */
export function estimateTempo(notes: Note[], beatsPerBar = 4): Tempo {
  const onsets = [...new Set(notes.map((n) => Math.round(n[1] * 100) / 100))].sort((a, b) => a - b);
  const downbeat = onsets[0] ?? 0;
  if (onsets.length < 8) return { bpm: 90, beatsPerBar, downbeat };
  const hist: number[] = [];
  for (let i = 0; i < onsets.length; i++)
    for (let j = i + 1; j < onsets.length && onsets[j] - onsets[i] < 4; j++) hist.push(onsets[j] - onsets[i]);
  let best = { bpm: 90, score: -1 };
  for (let bpm = 55; bpm <= 160; bpm += 0.5) {
    const beat = 60 / bpm;
    let score = 0;
    for (const d of hist) {
      for (const [mult, w] of [[1, 1], [2, 0.8], [4, 0.6], [0.5, 0.5]] as const) {
        const off = Math.abs(d - beat * mult);
        if (off < 0.06) score += w * (1 - off / 0.06);
      }
    }
    score *= Math.exp(-0.5 * (Math.log2(bpm / 90) / 0.7) ** 2); // prefer moderate tempos
    if (score > best.score) best = { bpm, score };
  }
  return { bpm: best.bpm, beatsPerBar, downbeat };
}

/* How good a phrase ending the moment t is: silence, long note, pedal lift. */
function phraseScore(t: number, notes: Note[], pedal: Pedal[], beat: number) {
  let lastOnset = -Infinity, sounding = 0, next = Infinity;
  for (const [, s, d] of notes) {
    if (s < t - 0.05) { lastOnset = Math.max(lastOnset, s); sounding = Math.max(sounding, s + d); }
    else next = Math.min(next, s);
  }
  let score = Math.min(3, (t - lastOnset) / beat); // room since the last new note
  score += Math.min(2, Math.max(0, (t - sounding) / beat)); // real silence
  if (pedal.some((p) => Math.abs(p.start + p.dur - t) < beat * 0.5)) score += 1;
  if (Math.abs(next - t) < beat * 0.25) score += 0.5; // something starts right here
  return score;
}

export function makeChunks(notes: Note[], pedal: Pedal[], tempo: Tempo): Chunk[] {
  if (!notes.length) return [];
  const bar = barSeconds(tempo), beat = bar / tempo.beatsPerBar;
  const last = Math.max(...notes.map((n) => n[1] + Math.min(n[2], bar)));
  const firstOnset = Math.min(...notes.map((n) => n[1]));
  const all = barLines(tempo, firstOnset + beat * 0.25, last);
  // Start from the last bar line at or before the first note.
  let first = 0;
  while (all[first + 1] <= firstOnset + beat * 0.25) first++;
  const lines = all.slice(first);
  const end = lines.length - 1;

  // Pick cut bars: chunks of 2 to 4 bars (dense music gets shorter ones).
  const count = (a: number, b: number) => notes.filter((n) => n[1] >= lines[a] - beat / 4 && n[1] < lines[b] - beat / 4).length;
  const best: { score: number; from: number }[] = Array(end + 1).fill(null).map(() => ({ score: -Infinity, from: -1 }));
  best[0] = { score: 0, from: 0 };
  for (let b = 1; b <= end; b++) {
    for (let len = 1; len <= 4 && b - len >= 0; len++) {
      const a = b - len;
      let score = best[a].score + (b === end ? 0 : phraseScore(lines[b] - beat * 0.1, notes, pedal, beat));
      score -= [0, 6, 0, 0.3, 0.8][len] ?? 0; // 2 bars is the easiest bite; 1 bar only if it must
      score -= 0.8; // every cut has a price, so weak ones are not taken
      const n = count(a, b);
      if (n > 40) score -= (n - 40) * 0.1;
      if (score > best[b].score) best[b] = { score, from: a };
    }
  }
  const cuts = [end];
  while (cuts[0] > 0) cuts.unshift(best[cuts[0]].from);

  const chunks: Chunk[] = [];
  for (let i = 0; i < cuts.length - 1; i++) {
    // Start a hair early so a slightly rushed first note stays in its own chunk.
    const start = Math.max(0, lines[cuts[i]] - beat / 4), stop = Math.max(0, lines[cuts[i + 1]] - beat / 4);
    if (notes.some((n) => n[1] >= start && n[1] < stop)) chunks.push({ id: "", start: round(start), end: round(stop), name: "" });
  }
  return nameChunks(notes, chunks, tempo);
}

const round = (n: number) => Math.round(n * 1000) / 1000;

export const notesIn = (notes: Note[], c: { start: number; end: number }) =>
  notes.map((_, i) => i).filter((i) => notes[i][1] >= c.start && notes[i][1] < c.end);

/* How alike two chunks are, 0 to 1: same pitches at the same place in the bar. */
export function similarity(notes: Note[], a: Chunk, b: Chunk, tempo: Tempo) {
  const beat = 60 / tempo.bpm;
  const sig = (c: Chunk) => notesIn(notes, c).map((i) => ({ p: notes[i][0], at: (notes[i][1] - c.start) / beat }));
  const x = sig(a), y = sig(b);
  if (!x.length || !y.length || Math.abs(a.end - a.start - (b.end - b.start)) > beat * 1.5) return 0;
  const used = new Set<number>();
  let hits = 0;
  for (const n of x) {
    const j = y.findIndex((m, k) => !used.has(k) && m.p === n.p && Math.abs(m.at - n.at) < 0.35);
    if (j >= 0) { used.add(j); hits++; }
  }
  return (2 * hits) / (x.length + y.length);
}

/* A, B, C... and a repeat gets the same letter with a number: A, B, A 2. */
export function nameChunks(notes: Note[], chunks: Chunk[], tempo: Tempo): Chunk[] {
  const out: Chunk[] = [];
  const seen: Record<string, number> = {};
  let letter = 0;
  chunks.forEach((c, i) => {
    const id = `c${i + 1}`;
    const match = out.find((o) => !o.repeatOf && similarity(notes, o, c, tempo) >= 0.9);
    if (match) {
      seen[match.name] = (seen[match.name] ?? 1) + 1;
      out.push({ id, start: c.start, end: c.end, name: `${match.name} ${seen[match.name]}`, repeatOf: match.id });
    } else {
      out.push({ id, start: c.start, end: c.end, name: letterName(letter++) });
    }
  });
  return out;
}
const letterName = (i: number): string => (i < 26 ? "" : letterName(Math.floor(i / 26) - 1)) + String.fromCharCode(65 + (i % 26));
