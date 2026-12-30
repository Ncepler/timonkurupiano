/* npm run build-song -- <slug> <notes.json | file.mid> [--bpm 72] [--beats 3] [--downbeat 0.42] [--force]
   Writes public/songs/<slug>/song.json: hands split, chunks cut, repeats named. */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import midiPkg from "@tonejs/midi";
import { buildSong, doubtful, type RawSong } from "../lib/build";
import type { Note, Pedal, Song, Tempo } from "../lib/types";

const args = process.argv.slice(2);
const flag = (name: string) => {
  const i = args.indexOf(`--${name}`);
  return i < 0 ? undefined : args.splice(i, 2)[1];
};
const force = args.includes("--force") && !!args.splice(args.indexOf("--force"), 1);
const bpm = flag("bpm"), beats = flag("beats"), downbeat = flag("downbeat");
const [slug, source] = args;
if (!slug || !source || !/^[a-z0-9-]+$/.test(slug)) {
  console.error("usage: npm run build-song -- <slug> <notes.json|file.mid> [--bpm n] [--beats n] [--downbeat s] [--force]");
  process.exit(1);
}

function fromMidi(file: string): RawSong {
  const midi = new midiPkg.Midi(readFileSync(file));
  const notes: Note[] = [], pedal: Pedal[] = [];
  for (const track of midi.tracks) {
    for (const n of track.notes) notes.push([n.midi, n.time, n.duration, Math.round(n.velocity * 127)]);
    let down: number | null = null;
    for (const cc of track.controlChanges[64] ?? []) {
      if (cc.value >= 0.5 && down === null) down = cc.time;
      else if (cc.value < 0.5 && down !== null) { pedal.push({ start: down, dur: cc.time - down }); down = null; }
    }
  }
  return { notes, pedal };
}

const raw: RawSong = /\.midi?$/i.test(source) ? fromMidi(source) : JSON.parse(readFileSync(source, "utf8"));
const dir = path.join("public", "songs", slug);
const out = path.join(dir, "song.json");
if (existsSync(out) && !force && (JSON.parse(readFileSync(out, "utf8")) as Song).edited) {
  console.error(`${out} has hand edits from /edit. Use --force to replace them.`);
  process.exit(1);
}
const override: Partial<Tempo> = {};
if (bpm) override.bpm = Number(bpm);
if (beats) override.beatsPerBar = Number(beats);
if (downbeat) override.downbeat = Number(downbeat);
const metaFile = path.join(dir, "meta.json");
const meta = existsSync(metaFile) ? JSON.parse(readFileSync(metaFile, "utf8")) : {};
// meta.json "lesson" holds what was checked against the video: tempo, bar lines,
// notes the transcription missed ("add"), and the pitch where the hands divide.
const lesson = meta.lesson ?? {};
raw.notes.push(...(lesson.add ?? []));
const song = buildSong(raw, { ...lesson.tempo, ...override }, meta.title ?? slug);
if (lesson.splitAt) song.hands = song.notes.map((n) => (n[0] >= lesson.splitAt ? "R" : "L")).join("");
mkdirSync(dir, { recursive: true });
writeFileSync(out, JSON.stringify(song));
const L = [...song.hands].filter((h) => h === "L").length;
console.log(`${out}: ${song.notes.length} notes (${L} left, ${song.notes.length - L} right), ${song.tempo.bpm} bpm, ${song.chunks.length} chunks: ${song.chunks.map((c) => c.name).join(" ")}`);
const odd = doubtful(song);
console.log(`${odd.length} notes worth checking against the video:`);
for (const { i, why } of odd) console.log(`  ${song.notes[i][1].toFixed(2)}s  midi ${song.notes[i][0]}  ${why}`);
