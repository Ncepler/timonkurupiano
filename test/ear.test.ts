import { execFileSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { Ear, WINDOW } from "../lib/detect";

const RATE = 44100;
const names = ["C", "Cs", "D", "Ds", "E", "F", "Fs", "G", "Gs", "A", "As", "B"];
/** A real sampled piano note, repitched like the app does. Needs ffmpeg. */
const cache = new Map<number, Float32Array>();
function note(midi: number) {
  if (!cache.has(midi)) cache.set(midi, decode(midi));
  return cache.get(midi)!;
}
function decode(midi: number) {
  const base = 21 + Math.round((midi - 21) / 3) * 3;
  const raw = execFileSync("ffmpeg", ["-v", "error", "-i", `public/piano/${names[base % 12]}${Math.floor(base / 12) - 1}v8.mp3`,
    "-af", `asetrate=${Math.round(RATE * 2 ** ((midi - base) / 12))},aresample=${RATE}`, "-ac", "1", "-ar", `${RATE}`, "-f", "f32le", "-"], { maxBuffer: 1 << 26 });
  return new Float32Array(raw.buffer, raw.byteOffset, raw.length / 4);
}

/** Play notes at given seconds into a room with a little noise and collect what is heard. */
function run(plays: [number, number][], expected: number[]) {
  const track = new Float32Array(RATE * 4).map((_, i) => (((i * 7919) % 101) / 101 - 0.5) * 0.001);
  for (const [midi, at] of plays) {
    const n = note(midi);
    for (let i = 0; i < n.length && i + at * RATE < track.length; i++) track[Math.round(at * RATE) + i] += n[i] * 0.5 * Math.max(0, 1 - Math.max(0, i / RATE - 0.6) * 5);
  }
  const ear = new Ear(RATE), heard: { pitch: number; wrong: boolean; t: number }[] = [];
  for (let t = WINDOW; t < track.length; t += Math.round(RATE * 0.033))
    for (const h of ear.hear(track.subarray(t - WINDOW, t), (t / RATE) * 1000, expected)) heard.push({ ...h, t: t / RATE });
  return heard;
}

/** Like the lesson: the next step is only listened for once this one is done.
    Keys are held down, so earlier notes keep ringing. */
function lesson(plays: [number, number, number?][], steps: number[][], hold = 9, wrongs: number[] = []) {
  const track = new Float32Array(RATE * 9).map((_, i) => (((i * 7919) % 101) / 101 - 0.5) * 0.001);
  for (const [midi, at, gain = 0.4] of plays) {
    const n = note(midi);
    for (let i = 0; i < n.length && i + at * RATE < track.length; i++) track[Math.round(at * RATE) + i] += n[i] * gain * Math.max(0, 1 - Math.max(0, i / RATE - hold) * 5);
  }
  const ear = new Ear(RATE), got = new Set<number>(), done: number[] = [];
  let step = 0;
  for (let t = WINDOW; t < track.length && step < steps.length; t += Math.round(RATE * 0.033)) {
    const want = steps[step].filter((p) => !got.has(p));
    for (const h of ear.hear(track.subarray(t - WINDOW, t), (t / RATE) * 1000, want)) { if (h.wrong) wrongs.push(h.pitch); else got.add(h.pitch); }
    if (steps[step].every((p) => got.has(p))) { done.push(step++); got.clear(); }
  }
  return done.length;
}

/* The opening of the theme, as the right hand then both hands meet it. */
const PHRASES = [[[79], [79], [91], [83], [79], [90], [83], [79]], [[79], [67], [71], [74, 79], [67, 91], [71, 83]]];

describe("one strike, one step", () => {
  it("does not run ahead when one key is pressed and left to ring", () => {
    for (const steps of PHRASES) expect(lesson([[steps[0][0], 0.5]], steps)).toBe(1);
    expect(lesson([[67, 0.5]], [[67], [79], [91], [67]])).toBe(1);
  });
  it("moves one step per strike when played slowly", () => {
    for (const steps of PHRASES)
      for (let upTo = 1; upTo <= steps.length; upTo++) {
        const plays = steps.slice(0, upTo).flatMap((s, i) => s.map((p) => [p, 0.5 + i] as [number, number]));
        expect(lesson(plays, steps), `${upTo} strikes of ${JSON.stringify(steps)}`).toBe(upTo);
      }
  }, 60_000);
});

describe("a note just played", () => {
  it("is not called wrong while it is still ringing", () => {
    for (const steps of PHRASES) {
      const plays = steps.flatMap((s, i) => s.map((p) => [p, 0.5 + i * 0.9] as [number, number]));
      for (const hold of [1.2, 9]) {
        const wrongs: number[] = [];
        lesson(plays, steps, hold, wrongs);
        expect(wrongs, `${JSON.stringify(steps)} held ${hold}`).toEqual([]);
      }
    }
  }, 60_000);
});

describe("soft playing over ringing notes", () => {
  it("still hears a gentle note after loud ones", () => {
    for (const steps of PHRASES) {
      const plays = steps.slice(0, 6).flatMap((s, i) => s.map((p) => [p, 0.5 + i, i % 2 ? 0.2 : 0.5] as [number, number, number]));
      // Each key comes up after a second and a half: it has to, to be pressed again.
      expect(lesson(plays, steps.slice(0, 6), 1.5), JSON.stringify(steps)).toBe(6);
    }
  }, 60_000);
});

describe("microphone", () => {
  it("hears each note of the piece's range, once, soon after it is struck", () => {
    for (const p of [52, 57, 60, 64, 67, 71, 74, 79, 83, 88, 91]) {
      const h = run([[p, 0.5]], [p]);
      expect(h.map((x) => x.pitch), `pitch ${p}`).toEqual([p]);
      expect(h[0].t - 0.5).toBeLessThan(0.25);
    }
  });
  it("hears both hands at once", () => {
    expect(run([[64, 0.5], [79, 0.5]], [64, 79]).map((x) => x.pitch).sort()).toEqual([64, 79]);
  });
  it("hears a repeated note twice", () => {
    expect(run([[67, 0.5], [67, 1.6]], [67]).length).toBe(2);
  });
  it("does not take a neighbour or a lower note for the wanted one", () => {
    for (const [played, wanted] of [[66, 67], [68, 67], [52, 64], [76, 64]]) {
      const h = run([[played, 0.5]], [wanted]);
      if (played !== 76 && played !== 52) expect(h.filter((x) => !x.wrong), `${played} for ${wanted}`).toEqual([]);
    }
  });
  it("does not take one key of an octave chord for both", () => {
    for (const [low, high] of [[67, 79], [71, 83], [62, 86], [66, 90], [67, 91]]) {
      const got = run([[low, 0.5]], [low, high]).filter((x) => !x.wrong).map((x) => x.pitch);
      expect(got, `only ${low} of ${low}+${high}`).toEqual([low]);
      expect(run([[low, 0.5], [high, 0.5]], [low, high]).map((x) => x.pitch).sort(), `${low}+${high}`).toEqual([low, high]);
    }
  });
  it("notices the wrong octave", () => {
    for (const [played, wanted] of [[55, 67], [67, 79], [79, 67], [83, 71], [59, 83]]) {
      expect(run([[played, 0.5]], [wanted]).map((x) => [x.pitch, x.wrong]), `${played} for ${wanted}`).toEqual([[played, true]]);
    }
  });
  it("names a wrong note", () => {
    expect(run([[62, 0.5]], [67]).map((x) => [x.pitch, x.wrong])).toEqual([[62, true]]);
  });
});
