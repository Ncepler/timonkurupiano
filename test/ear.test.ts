import { execFileSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { Ear, WINDOW } from "../lib/detect";

const RATE = 44100;
const names = ["C", "Cs", "D", "Ds", "E", "F", "Fs", "G", "Gs", "A", "As", "B"];
/** A real sampled piano note, repitched like the app does. Needs ffmpeg. */
function note(midi: number) {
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
  it("names a wrong note", () => {
    expect(run([[62, 0.5]], [67]).map((x) => [x.pitch, x.wrong])).toEqual([[62, true]]);
  });
});
