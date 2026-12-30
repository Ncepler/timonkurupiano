import { describe, expect, it } from "vitest";
import { buildSong } from "../lib/build";
import { estimateTempo } from "../lib/chunks";
import { judge, scoreTimed, scoreWait, stepsFor, timedRun } from "../lib/grade";
import { splitHands } from "../lib/hands";
import { applyPass, freshState, isLearned, pathFor, stagesFor, emptyProgress } from "../lib/progress";
import type { Note } from "../lib/types";
import { fixture } from "./fixture";

const song = buildSong(fixture(), {}, "Test");

describe("hand split", () => {
  it("puts the bass left and the melody right", () => {
    song.notes.forEach(([p], i) => expect(song.hands[i]).toBe(p < 60 ? "L" : "R"));
  });
  it("keeps a hand within reach when a chord is wide", () => {
    const chord: Note[] = [36, 43, 64, 67, 72].map((p) => [p, 0, 1, 80]);
    expect(splitHands(chord)).toBe("LLRRR");
  });
  it("lets the right hand follow a melody that dips below middle C", () => {
    const line: Note[] = [67, 64, 62, 59, 62, 64].map((p, i) => [p, i * 0.3, 0.28, 80]);
    expect(splitHands(line)).toBe("RRRRRR");
  });
});

describe("chunks", () => {
  it("finds the tempo", () => expect(estimateTempo(fixture().notes).bpm).toBeCloseTo(90, 0));
  it("cuts 1 to 4 bars and covers every note once", () => {
    for (const c of song.chunks) expect((c.end - c.start) / (60 / 90 * 4)).toBeLessThanOrEqual(4.1);
    const covered = song.notes.filter((n) => song.chunks.some((c) => n[1] >= c.start && n[1] < c.end));
    expect(covered.length).toBe(song.notes.length);
  });
  it("names the repeat", () => {
    const two = buildSong(fixture(), {}, "Test");
    const names = two.chunks.map((c) => c.name);
    expect(names.some((n) => / 2$/.test(n))).toBe(true);
  });
});

describe("grading", () => {
  const c = song.chunks[0];
  it("scores timing windows", () => {
    const run = timedRun(song, stepsFor(song, c.start, c.end, "R"));
    const [a, b, d, e] = run.expected;
    expect(judge(run, a.pitch, a.t + 0.03, 1).verdict).toBe("perfect");
    expect(judge(run, b.pitch, b.t - 0.12, 1).verdict).toBe("ok");
    expect(judge(run, d.pitch, d.t + 0.2, 1).verdict).toBe("late");
    expect(judge(run, e.pitch, e.t + 0.5, 1).verdict).toBe("wrong");
  });
  it("measures windows in real time when slowed", () => {
    const run = timedRun(song, stepsFor(song, c.start, c.end, "R"));
    expect(judge(run, run.expected[0].pitch, run.expected[0].t + 0.035, 0.5).verdict).toBe("ok");
  });
  it("needs 90% notes and 80% on time", () => {
    const run = timedRun(song, stepsFor(song, c.start, c.end, "both"));
    run.expected.forEach((x) => judge(run, x.pitch, x.t, 1));
    expect(scoreTimed(run).clean).toBe(true);
    run.extra = Math.ceil(run.expected.length * 0.2);
    expect(scoreTimed(run).clean).toBe(false);
    expect(scoreWait(9, 1).clean).toBe(true);
    expect(scoreWait(8, 2).clean).toBe(false);
  });
});

describe("progress", () => {
  const units = pathFor(song);
  const stages = stagesFor(song, units[0]);
  it("orders chunk, chunk, join and ends on the whole piece", () => {
    expect(units[0].kind).toBe("chunk");
    expect(units[2].kind).toBe("join");
    expect(units[units.length - 1].kind).toBe("full");
  });
  it("advances after two clean passes, through wait then time together", () => {
    let s = freshState("right");
    s = applyPass(s, stages, true, "wait").state;
    expect(s.stage).toBe("right");
    s = applyPass(s, stages, true, "wait").state;
    expect(s.stage).toBe("left");
    s = applyPass(applyPass(s, stages, true, "wait").state, stages, true, "wait").state;
    s = applyPass(applyPass(s, stages, true, "wait").state, stages, true, "wait").state;
    expect([s.stage, s.mode]).toEqual(["together", "timed"]);
    s = applyPass(s, stages, true, "timed").state;
    expect(s.tempo).toBe(75);
    s = applyPass(s, stages, true, "timed").state;
    expect([s.stage, s.tempo]).toEqual(["memory", 85]);
    s = applyPass(applyPass(s, stages, true, "timed").state, stages, true, "timed").state;
    expect(s.mastered).toBe(true);
  });
  it("steps the tempo back after two fails", () => {
    let s = { ...freshState("together"), mode: "timed" as const, tempo: 75 };
    s = applyPass(s, stages, false, "timed").state as typeof s;
    expect(s.tempo).toBe(75);
    s = applyPass(s, stages, false, "timed").state as typeof s;
    expect(s.tempo).toBe(65);
  });
  it("counts a repeat as learned with its original", () => {
    const repeat = units.find((u) => u.kind === "chunk" && song.chunks[u.chunks[0]].repeatOf)!;
    const original = units.find((u) => u.kind === "chunk" && song.chunks[u.chunks[0]].id === song.chunks[repeat.chunks[0]].repeatOf)!;
    const p = emptyProgress();
    p.units[original.id] = { ...freshState("memory"), mastered: true };
    expect(isLearned(song, p, repeat)).toBe(true);
  });
});
