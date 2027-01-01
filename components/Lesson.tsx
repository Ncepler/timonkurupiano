"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import { Conductor, type RunResult, type Settings } from "@/lib/conductor";
import { listenMic, type Mic } from "@/lib/mic";
import { listenMidi } from "@/lib/midi";
import { Piano } from "@/lib/piano";
import {
  applyPass, freshState, isLearned, loadProgress, nextUnit, pathFor, percentDone, reviewList, saveProgress, skipStep, stagesFor,
  type Mode, type Progress, type Stage, type Unit, type UnitState,
} from "@/lib/progress";
import type { Song, SongMeta } from "@/lib/types";
import { howToFind, octaveOf } from "@/lib/find";
import { prefs as readPrefs, setPrefs, usePrefs, type Input } from "@/lib/settings";
import Board, { ZOOM_MS } from "./Board";
import Buddy, { type Mood } from "./Buddy";
import { noteName } from "./draw";
import PianoLoader from "./PianoLoader";
import ProgressPiano from "./ProgressPiano";
import SettingsMenu from "./SettingsMenu";

const NAME: Record<Stage, string> = { listen: "Listen", right: "Right hand", left: "Left hand", together: "Both hands", memory: "From memory" };
const handFor = (s: Stage) => (s === "right" ? "R" : s === "left" ? "L" : "both") as Settings["hand"];
const partName = (u: Unit) => (u.kind === "full" ? "The whole piece" : u.kind === "join" ? `Parts ${u.name} together` : `Part ${u.name}`);

function brief(stage: Stage, mode: Mode, hasMic: boolean) {
  if (stage === "listen") return { title: "Listen to this part", text: "This is the bit you are about to play. Watch where the notes land." };
  if (stage === "memory") return { title: "Now from memory", text: "No falling notes and no lit keys. Play it after the one bar count-in." };
  if (mode === "timed") return { title: "Both hands, in time", text: "A one bar count-in, then keep going with the music." };
  const who = stage === "right" ? "your right hand" : stage === "left" ? "your left hand" : "both hands";
  return { title: stage === "together" ? "Put your hands together" : `Now ${who}`, text: `Play each lit ${hasMic ? "note on your piano" : "key"} with ${who}. It waits for you, so take your time.` };
}

export default function Lesson({ meta }: { meta: SongMeta }) {
  const [song, setSong] = useState<Song | null>(null);
  const [error, setError] = useState("");
  const [waited, setWaited] = useState(false);
  const [ready, setReady] = useState(false);
  const [gone, setGone] = useState(false);

  useEffect(() => {
    fetch(`/songs/${meta.slug}/song.json`)
      .then((r) => { if (!r.ok) throw new Error(); return r.json(); })
      .then(setSong)
      .catch(() => setError("The notes did not load. Reload the page to try again."));
    const t = setTimeout(() => setWaited(true), 1700); // long enough to see the hand run up the keys
    return () => clearTimeout(t);
  }, [meta.slug]);

  const loaded = waited && ready;
  useEffect(() => {
    if (!loaded) return;
    const t = setTimeout(() => setGone(true), 350);
    return () => clearTimeout(t);
  }, [loaded]);

  if (error) return <p className="lesson-note" role="alert">{error}</p>;
  return (
    <>
      {!gone && <PianoLoader label="Warming up the piano" leaving={loaded} />}
      {song && <Practice meta={meta} song={song} onReady={setReady} />}
    </>
  );
}

type Card = { kind: "welcome" | "start" | "good" | "again" | "finished"; title: string; text: string; percent?: { from: number; to: number } };

const MIC_TIP = "The microphone hears best with your device close to the keys, notes played firmly and a quiet room.";
const spot = (p: number) => `${noteName(p)}${octaveOf(p)}`;

function Practice({ meta, song, onReady }: { meta: SongMeta; song: Song; onReady: (v: boolean) => void }) {
  const units = useMemo(() => pathFor(song), [song]);
  const [progress, setProgress] = useState<Progress | null>(null);
  const progressRef = useRef<Progress>({ v: 1, units: {}, at: 0 });
  const reviewRef = useRef<string[]>([]);
  const [conductor, setConductor] = useState<Conductor | null>(null);
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  const [midi, setMidi] = useState<string[]>([]);
  const [micOn, setMicOn] = useState(false);
  const [micNote, setMicNote] = useState("");
  const [level, setLevel] = useState(0);
  const mic = useRef<Mic | null>(null);
  const [card, setCard] = useState<Card | null>(null);
  const [map, setMap] = useState(false);
  /** The listening that opens every visit: the whole piece, then the part about to be played. */
  const warm = useRef<"whole" | "part" | null>("whole");
  const [zoom, setZoom] = useState(2);
  const [opening, setOpening] = useState(false);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  /** The part waiting behind the opening listen. */
  const resume = useRef<Unit>(units[0]);
  /** Reconnects sound and microphone after the tab has been away. */
  const wake = useRef<() => void>(() => {});
  const prefs = usePrefs();
  /** The note to start from when picking up exactly where a refresh left off. */
  const resumeAt = useRef(0);
  const buddy = useRef<HTMLDivElement>(null);
  const [cheer, setCheer] = useState<{ mood: Mood; say: string } | null>(null);
  const findWas = useRef(false);
  /** Set while a part is being played over again on request: where to come back to. */
  const back = useRef<{ card: Card; settings: Settings; zoom: number } | null>(null);
  const [carried, setCarried] = useState(false);
  const whole = useMemo<Unit>(() => ({ id: "whole", name: "Whole piece", start: song.chunks[0].start, end: song.chunks[song.chunks.length - 1].end, kind: "full", chunks: [] }), [song]);

  const stateOf = useCallback((u: Unit, p: Progress): UnitState => p.units[u.id] ?? freshState(stagesFor(song, u)[0]), [song]);

  const settingsFor = useCallback((u: Unit, stage: Stage, st: UnitState, prev?: Settings): Settings => {
    const mode: Mode = stage === "memory" ? "timed" : stage === st.stage ? st.mode : "wait";
    return { unit: u, stage, mode, tempo: stage === "listen" ? 100 : st.tempo, hand: handFor(stage), guide: false, echo: false, quiet: prev?.quiet ?? false };
  }, []);

  const commit = useCallback((p: Progress) => {
    progressRef.current = p;
    setProgress(p);
    saveProgress(meta.slug, p);
  }, [meta.slug]);

  /** Put the piano on the next thing to do in a part. */
  const load = (c: Conductor, unit: Unit, stage?: Stage) => {
    const st = stateOf(unit, progressRef.current);
    const list = stagesFor(song, unit);
    const target = stage && list.includes(stage) ? stage : reviewRef.current.includes(unit.id) ? "memory" : st.stage;
    c.configure(settingsFor(unit, target, st, c.s));
    // configure() only restarts on a change; a new step always starts clean.
    c.stop();
    c.result = null;
  };

  const finished = useRef<(c: Conductor, r: RunResult) => void>(() => {});
  finished.current = (c, r) => {
    if (back.current) return doneHearing.current();
    const unit = c.s.unit;
    if (warm.current === "whole") {
      const next = resume.current;
      return setCard({ kind: "good", title: `Now just ${partName(next).replace(/^(The|Part)/, (w) => w.toLowerCase())}`, text: "Listen to the bit you are about to play." });
    }
    if (warm.current === "part") {
      warm.current = null;
      load(c, unit);
      return setCard(intro(c));
    }
    const stages = stagesFor(song, unit);
    const p = progressRef.current;
    let st = stateOf(unit, p);
    const reviewing = reviewRef.current.includes(unit.id) && r.stage === "memory";
    let next: Card;
    let percent_: Card["percent"];
    const percent = `${Math.round(r.accuracy * 100)}% right notes${r.mode === "timed" ? `, ${Math.round(r.onTime * 100)}% on time` : ""}.`;

    if (reviewing) {
      reviewRef.current = reviewRef.current.filter((id) => id !== unit.id);
      if (r.clean) next = { kind: "good", title: "Still there", text: `You remembered ${partName(unit).toLowerCase()}.` };
      else {
        st = { ...st, mastered: false, stage: stages.includes("together") ? "together" : "right", mode: "wait", streak: 0, fails: 0 };
        next = { kind: "again", title: "It slipped a little", text: "That is normal. We will run it once more with the notes showing." };
      }
    } else {
      const at = stages.indexOf(st.stage), ran = stages.indexOf(r.stage);
      // Jumping ahead from the map moves you there.
      if (ran > at) st = { ...st, stage: r.stage, mode: r.stage === "memory" ? "timed" : r.mode, streak: 0, fails: 0 };
      if (ran < stages.indexOf(st.stage)) next = { kind: "good", title: "Nice practice", text: `Continue takes you back to where you were: ${NAME[st.stage].toLowerCase()}.` };
      else {
        const before = st;
        const out = applyPass(st, stages, r.clean, r.selfReported && st.stage === "together" ? st.mode : r.mode);
        st = out.state;
        if (out.advanced && before.stage !== "listen") {
          const from = percentDone(song, p);
          const to = percentDone(song, { ...p, units: { ...p.units, [unit.id]: st } });
          percent_ = { from, to };
        }
        if (out.advanced && st.mastered) next = { kind: "good", title: `${partName(unit)}: learned`, text: "Great job. On to the next part." };
        else if (out.advanced && before.stage === "listen") next = { kind: "good", title: "Now it is your turn", text: `Next: ${NAME[st.stage].toLowerCase()}.` };
        else if (out.advanced) next = { kind: "good", title: "Great job!", text: st.stage === before.stage ? "Next, the same in time with the music." : `Next: ${NAME[st.stage].toLowerCase()}.` };
        else if (r.clean) next = { kind: "good", title: "Nice!", text: "Once more from the top to lock it in." };
        else next = { kind: "again", title: "Nearly", text: `${percent} ${st.tempo < before.tempo ? "Let's slow it down a little." : "We'll start from the top."}` };
      }
    }
    commit({ ...p, pos: undefined, at: Date.now(), current: unit.id, units: { ...p.units, [unit.id]: st } });
    setCard({ ...next, percent: percent_ });
  };

  /** The "what now" card for a part that is ready to play. */
  const intro = (c: Conductor): Card => {
    if (warm.current === "whole") return { kind: "start", title: "Hear the whole theme", text: "Then you learn it a few bars at a time." };
    const b = brief(c.s.stage, c.s.mode, !!mic.current || midi.length > 0);
    return { kind: "start", title: b.title, text: b.text };
  };

  useEffect(() => {
    const p = loadProgress(meta.slug);
    reviewRef.current = reviewList(p, units, Date.now());
    progressRef.current = p;
    setProgress(p);

    const ctx = new AudioContext({ latencyHint: "interactive" });
    const piano = new Piano(ctx);
    const audio = meta.audio ? new Audio(meta.audio) : null;
    if (audio) audio.preload = "auto";
    const pos = p.pos;
    const first = units.find((u) => u.id === (reviewRef.current[0] ?? pos?.unit ?? p.current) && (reviewRef.current.length || !isLearned(song, p, u))) ?? nextUnit(song, p) ?? units[units.length - 1];
    resume.current = first;
    const returning = !!pos || Object.keys(p.units).length > 0;
    warm.current = returning ? null : "whole";
    const c: Conductor = new Conductor(song, piano, audio, settingsFor(whole, "listen", freshState()), redraw, (r) => finished.current(c, r));
    setConductor(c);
    if (!returning) setCard({ kind: "start", title: "First, hear the whole theme", text: "Then you learn it a few bars at a time." });
    else if (!nextUnit(song, p) && !reviewRef.current.length) setCard({ kind: "finished", title: "You learned the whole piece", text: "Play it again any time, or pick a part from All steps." });
    else {
      // Straight back to the step, and the very note, that was reached.
      const review = reviewRef.current.includes(first.id);
      const here = !review && pos?.unit === first.id && stagesFor(song, first).includes(pos.stage) ? pos : null;
      load(c, first, here?.stage);
      if (here && c.s.mode === here.mode) resumeAt.current = here.cursor;
      setCard({
        kind: "welcome", title: "Welcome back",
        text: `${percentDone(song, p)}% of the way. Next: ${partName(first).replace(/^(The|Part)/, (w) => w.toLowerCase())}, ${NAME[c.s.stage].toLowerCase()}${review ? ", a quick memory check" : ""}.`,
      });
    }
    if (process.env.NODE_ENV !== "production") (window as unknown as { __lesson: Conductor }).__lesson = c;
    // Fetch this piece's piano notes now, so the first press sounds at once.
    let live = true;
    void Promise.race([piano.load(song.notes.map((n) => n[0])), new Promise((r) => setTimeout(r, 6000))]).then(() => live && onReady(true));

    let off: (() => void) | null = null, gone = false;
    listenMidi((e) => (e.on ? c.press(e.pitch, e.at) : c.lift(e.pitch)), (names) => !gone && setMidi(names))
      .then((f) => { if (gone) f?.(); else off = f; })
      .catch(() => {});
    // Switching away must not lose your place. Waiting for a note can simply go on
    // waiting; anything on a clock pauses where it is.
    let away = false;
    const seen = () => {
      if (document.hidden) {
        away = true;
        if (timers.current.length) {
          timers.current.forEach(clearTimeout);
          timers.current = [];
          setOpening(false);
          setCard(intro(c));
        }
        if (c.status === "playing" && !c.waiting) c.pause();
      } else if (away) wake.current();
    };
    // iPhones only let sound restart inside a tap, so try again on the next one.
    const tapped = () => { if (away) { away = false; wake.current(); } };
    document.addEventListener("visibilitychange", seen);
    addEventListener("pageshow", seen);
    addEventListener("pointerdown", tapped);
    return () => {
      live = false; gone = true; off?.();
      timers.current.forEach(clearTimeout);
      mic.current?.stop(); mic.current = null;
      document.removeEventListener("visibilitychange", seen);
      removeEventListener("pageshow", seen);
      removeEventListener("pointerdown", tapped);
      c.destroy(); void ctx.close();
    };
  }, [meta, song, units, whole, stateOf, settingsFor, onReady]);

  useEffect(() => {
    if (!conductor) return;
    const map = "awsedftgyhujkolp;";
    const held = new Map<string, number>();
    const down = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey || e.target instanceof HTMLInputElement) return;
      if (e.key === "Escape") { setMap(false); if (conductor.finding) leaveFinder.current(); return; }
      if (e.code === "Space" && !(e.target instanceof HTMLButtonElement)) { e.preventDefault(); toggle.current(); return; }
      const i = map.indexOf(e.key.toLowerCase());
      if (i < 0) return;
      const range = document.querySelector<HTMLElement>(".board")?.dataset.range?.split("-").map(Number);
      const base = range ? Math.ceil(range[0] / 12) * 12 : 60;
      held.set(e.code, base + i);
      conductor.press(base + i, e.timeStamp, true);
    };
    const up = (e: KeyboardEvent) => { const p = held.get(e.code); if (p !== undefined) { held.delete(e.code); conductor.lift(p); } };
    addEventListener("keydown", down);
    addEventListener("keyup", up);
    return () => { removeEventListener("keydown", down); removeEventListener("keyup", up); };
  }, [conductor]);

  // Remember the exact note reached, so a refresh or a crash costs nothing.
  const cursor = conductor?.cursor ?? 0;
  const going = conductor?.status === "playing" && conductor.waiting && !conductor.mini && !warm.current;
  useEffect(() => {
    if (!conductor || !going || cursor === 0) return;
    const { unit, stage, mode } = conductor.s;
    commit({ ...progressRef.current, at: Date.now(), current: unit.id, pos: { unit: unit.id, stage, mode, cursor } });
  }, [conductor, cursor, going, commit]);

  /** The little note reacts to what just happened, then settles. */
  const react = useCallback((mood: Mood, say: string) => setCheer({ mood, say }), []);
  useEffect(() => {
    if (!cheer) return;
    const t = setTimeout(() => setCheer(null), 1600);
    return () => clearTimeout(t);
  }, [cheer]);
  const wrongs = conductor?.wrongs ?? 0, hits = conductor?.hits ?? 0, looping = !!conductor?.mini;
  useEffect(() => { if (wrongs) react("oops", "Not that one"); }, [wrongs, react]);
  // A right note takes back "Not that one".
  useEffect(() => { if (hits) setCheer((now) => (now?.mood === "oops" ? null : now)); }, [hits]);
  useEffect(() => { if (hits && hits % 6 === 0) react("cheer", ["Nice!", "Lovely!", "Keep going!"][(hits / 6) % 3]); }, [hits, react]);
  useEffect(() => { if (looping) react("point", "Let's go over that bit"); }, [looping, react]);

  const looped = conductor?.looped ?? 0;
  useEffect(() => {
    if (!looped) return;
    setCarried(true);
    const t = setTimeout(() => setCarried(false), 3500);
    return () => clearTimeout(t);
  }, [looped]);

  const doneHearing = useRef<() => void>(() => {});
  const leaveFinder = useRef<() => void>(() => {});
  const toggle = useRef<() => void>(() => {});

  const octave = conductor?.octave ?? null;
  useEffect(() => {
    if (!conductor || !octave) return;
    // Zoom out, sound what was played, then what was meant, then carry on.
    const t = [
      setTimeout(() => conductor.demo(octave.played), 600),
      setTimeout(() => conductor.demo(octave.wanted), 1900),
      // While it waits for notes this changes nothing on screen. In time, it would
      // start the part over, so that is left to the player.
      ...(conductor.waiting ? [setTimeout(() => conductor.endOctave(), 4200)] : []),
    ];
    return () => t.forEach(clearTimeout);
  }, [conductor, octave]);

  const enableMic = async () => {
    if (!conductor) return;
    setMicNote("");
    // An iPhone only records and plays together in this mode.
    const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
    try {
      if (session) session.type = "play-and-record";
      let shown = 0;
      mic.current = await listenMic(
        conductor.piano.ctx,
        () => conductor.expected(),
        (pitch, at) => { conductor.press(pitch, at, false); conductor.lift(pitch); },
        (v) => { const now = performance.now(); if (now - shown > 90) { shown = now; setLevel(Math.min(1, v * 9)); } },
      );
      conductor.onEcho = () => mic.current?.mute(700);
      setMicOn(true);
      setPrefs({ input: "mic" });
      conductor.configure({ ...conductor.s, quiet: true });
    } catch {
      if (session) session.type = "playback";
      setPrefs({ input: "tap" });
      setMicNote("The microphone is blocked. Allow it for this site in your browser settings, or tap the keys instead.");
    }
  };
  const disableMic = () => {
    if (!conductor) return;
    mic.current?.stop(); mic.current = null;
    setMicOn(false);
    conductor.configure({ ...conductor.s, quiet: false });
  };

  wake.current = () => {
    if (!conductor) return;
    void conductor.piano.ctx.resume().catch(() => {});
    // Only reconnect a microphone that was actually cut off.
    setTimeout(() => {
      if (mic.current && !mic.current.alive()) {
        mic.current.stop(); mic.current = null;
        void enableMic();
      }
    }, 500);
  };

  if (!conductor || !progress) return null;

  const { s, status } = conductor;
  const playing = status === "playing";
  const listening = s.stage === "listen";
  const state = stateOf(s.unit, progress);
  const stages = stagesFor(song, s.unit);
  const fromMemory = s.stage === "memory";
  const opener = warm.current === "whole";
  const view = { notes: !fromMemory, keys: !fromMemory && !(s.stage === "together" && s.stage === state.stage && (state.mode === "timed" || state.streak > 0)), names: prefs.names, light: prefs.theme === "light" };
  const hasInput = midi.length > 0 || micOn;

  const start = () => {
    setCard(null);
    // The microphone was chosen on an earlier visit: this tap is the moment to reopen it.
    if (readPrefs().input === "mic" && !mic.current) void enableMic();
    const from = resumeAt.current;
    resumeAt.current = 0;
    if (zoom < 2) return void conductor.play(from);
    // From the whole piano: a beat to take it in, zoom to where the hands go, then begin.
    conductor.prime();
    setOpening(true);
    timers.current = [
      setTimeout(() => setZoom(0), 1000),
      setTimeout(() => { timers.current = []; setOpening(false); void conductor.play(from); }, 1000 + ZOOM_MS + 150),
    ];
  };
  /** The part a card is about to ask for. */
  const upcoming = () => {
    const p = progressRef.current;
    if (!isLearned(song, p, s.unit)) return s.unit;
    return (reviewRef.current.length ? units.find((u) => u.id === reviewRef.current[0]) : nextUnit(song, p)) ?? s.unit;
  };
  /** Play the part through without leaving the card for good. */
  const hearPart = () => {
    if (!card) return;
    const unit = upcoming();
    back.current = { card: { ...card, percent: undefined }, settings: s, zoom };
    setCard(null);
    setZoom(0);
    conductor.configure(settingsFor(unit, "listen", freshState(), s));
    void conductor.play();
  };
  doneHearing.current = () => {
    const was = back.current;
    if (!was) return;
    back.current = null;
    conductor.stop();
    conductor.configure(was.settings);
    conductor.result = null;
    setZoom(was.zoom);
    setCard(was.card);
  };
  /** The whole theme again, from the top of the page. */
  const hearWhole = (then: Unit) => {
    back.current = null;
    resume.current = then;
    warm.current = "whole";
    resumeAt.current = 0;
    conductor.configure(settingsFor(whole, "listen", freshState(), conductor.s));
    conductor.stop();
    setZoom(2);
    setCard(intro(conductor));
  };
  const restart = () => {
    if (!confirm("Forget your progress and start again from the beginning?")) return;
    reviewRef.current = [];
    commit({ v: 1, units: {}, at: 0 });
    hearWhole(units[0]);
  };
  /** Leave the opening listens and go straight to the part itself. */
  const toPart = () => {
    back.current = null;
    timers.current.forEach(clearTimeout);
    setOpening(false);
    setZoom(0);
    warm.current = null;
    conductor.stop();
    const unit = resume.current;
    if (isLearned(song, progressRef.current, unit) && !reviewRef.current.includes(unit.id)) {
      return setCard({ kind: "finished", title: "You learned the whole piece", text: "Play it again any time, or pick a part from All steps." });
    }
    load(conductor, unit);
    redraw();
    setCard(intro(conductor));
  };
  /** After a result: move to whatever is next and begin it, or show its card first if it is new. */
  const carryOn = () => {
    if (warm.current === "whole") {
      const unit = resume.current;
      // Nothing to preview before a memory check, or when the next step is listening anyway.
      const st = stateOf(unit, progressRef.current).stage;
      if (reviewRef.current.includes(unit.id) || isLearned(song, progressRef.current, unit)) return toPart();
      warm.current = st === "listen" ? null : "part";
      load(conductor, unit, "listen");
      return start();
    }
    const p = progressRef.current;
    const same = conductor.s.unit;
    const unit = isLearned(song, p, same) ? (reviewRef.current.length ? units.find((u) => u.id === reviewRef.current[0])! : nextUnit(song, p)) : same;
    if (!unit) return setCard({ kind: "finished", title: "You learned the whole piece", text: "Every part, from memory. Play it again any time." });
    const before = `${same.id} ${conductor.s.stage} ${conductor.s.mode}`;
    load(conductor, unit);
    redraw();
    if (`${unit.id} ${conductor.s.stage} ${conductor.s.mode}` === before) return start();
    setCard(intro(conductor));
  };
  const jump = (unit: Unit, stage?: Stage) => {
    back.current = null;
    timers.current.forEach(clearTimeout);
    setOpening(false);
    setZoom(0);
    warm.current = null;
    resumeAt.current = 0;
    load(conductor, unit, stage);
    setMap(false);
    setCard(intro(conductor));
  };
  const playPause = () => {
    if (conductor.finding) return;
    if (status === "playing") return conductor.pause();
    if (status === "paused") return conductor.resume();
    if (card && !opening && (card.kind === "start" || card.kind === "welcome")) return start();
    if (card && (card.kind === "good" || card.kind === "again")) return carryOn();
    if (!opening && !conductor.octave) void conductor.play();
  };
  toggle.current = playPause;

  /** Sound one note, waiting for it to load if it has not yet. */
  const hear = (pitch: number) => {
    void conductor.piano.ctx.resume();
    void conductor.piano.load([pitch]).then(() => conductor.demo(pitch));
  };
  const findNote = (pitch: number) => {
    conductor.find(pitch);
    hear(pitch);
  };
  const enterFinder = () => {
    const step = conductor.steps[Math.min(conductor.cursor, conductor.steps.length - 1)];
    if (!step) return;
    findWas.current = status === "playing";
    // Any key can be tapped to compare, so fetch the whole piano.
    void conductor.piano.load(Array.from({ length: 88 }, (_, i) => 21 + i));
    conductor.pause();
    findNote(Math.max(...step.notes.map((i) => song.notes[i][0])));
  };
  leaveFinder.current = () => {
    conductor.stopFinding();
    // A run in time would start over, so it stays paused until asked.
    if (findWas.current && (conductor.waiting || conductor.listening)) conductor.resume();
  };

  const chooseInput = (input: Input) => {
    setPrefs({ input });
    if (input === "mic") { if (!mic.current) void enableMic(); }
    else if (mic.current) disableMic();
  };

  const stepBack = () => {
    const at = stages.indexOf(s.stage);
    if (at > 0) return jump(s.unit, stages[at - 1]);
    const before = units[units.findIndex((u) => u.id === s.unit.id) - 1];
    if (before) jump(before, "listen");
  };
  const passPart = () => {
    back.current = null;
    const unit = opener ? resume.current : s.unit;
    const p = progressRef.current;
    commit({ ...p, pos: undefined, at: Date.now(), units: { ...p.units, [unit.id]: { ...stateOf(unit, p), mastered: true, done: stagesFor(song, unit) } } });
    const next = nextUnit(song, progressRef.current);
    if (next) jump(next);
    setCard({ kind: "good", title: `${partName(unit)}: passed`, text: "Builder shortcut.", percent: { from: percentDone(song, p), to: percentDone(song, progressRef.current) } });
  };

  const skip = () => {
    back.current = null;
    conductor.stop();
    const p = progressRef.current;
    const st = stateOf(s.unit, p);
    const after = skipStep({ ...st, stage: s.stage, mode: s.stage === st.stage ? st.mode : s.mode }, stages);
    resumeAt.current = 0;
    commit({ ...p, pos: undefined, at: Date.now(), current: s.unit.id, units: { ...p.units, [s.unit.id]: after } });
    carryOn();
  };
  const tempo = (d: number) => {
    const t = Math.min(100, Math.max(35, s.tempo + d));
    conductor.configure({ ...s, tempo: t });
    // In time, a new speed means starting over. Show that, never an empty screen.
    if (conductor.status === "idle" && !listening && (!card || card.kind === "start")) setCard({ ...intro(conductor), text: `Speed is now ${t}%. Start when you're ready.` });
    if (!listening) commit({ ...progressRef.current, units: { ...progressRef.current.units, [s.unit.id]: { ...state, tempo: t } } });
  };

  const find = conductor.finding;
  const paused = status === "paused" && !find;
  const inTime = !listening && !conductor.waiting;
  const chord = find ? (conductor.steps[Math.min(conductor.cursor, conductor.steps.length - 1)]?.notes ?? []).map((i) => song.notes[i][0]).sort((a, b) => a - b) : [];
  const calm: { mood: Mood; say?: string } = find ? { mood: "point" }
    : paused ? { mood: "sleep" }
    : playing ? { mood: listening ? "listen" : "idle" }
    : card?.kind === "welcome" ? { mood: "wave", say: "Hey, you're back!" }
    : card?.kind === "good" ? { mood: "cheer" }
    : opener && card ? { mood: "wave", say: "Hi! Let's learn it." }
    : { mood: "idle" };
  const mascot = cheer ?? calm;

  let hint = "";
  if (conductor.countIn) hint = `Ready… ${conductor.countIn}`;
  else if (playing) {
    const pitches = (conductor.steps[conductor.cursor]?.notes ?? []).map((i) => song.notes[i][0]);
    // Say which G when a chord has two of them.
    const twice = new Set(pitches.map((n) => n % 12)).size < pitches.length;
    const names = pitches.map((n) => noteName(n) + (twice ? Math.floor(n / 12) - 1 : ""));
    hint = listening ? "Timon is playing. Watch the notes land."
      : s.mode !== "wait" ? "Keep going."
      : conductor.octave ? "Right note, wrong place."
      : back.current ? "Listening again. Your place is kept."
      : conductor.lastWrong !== null && pitches.some((n) => n % 12 === conductor.lastWrong! % 12 && n !== conductor.lastWrong) ? `That was ${spot(conductor.lastWrong)}.${fromMemory ? "" : ` Play ${pitches.map(spot).join(" + ")}`}`
      : conductor.lastWrong !== null ? `That was ${noteName(conductor.lastWrong)}.${fromMemory ? "" : ` Play ${names.join(" + ")}`}`
      : fromMemory ? "Play the next notes."
      : names.length > 1 ? `Play ${names.join(" + ")} together` : `Play ${names[0]}`;
  }

  return (
    <div className="lesson" data-playing={playing}>
      <SettingsMenu page=".lesson-shell" onOpen={() => conductor.pause()}>
        <div className="pref">
          <span>How I hear you</span>
          <div className="seg" role="group" aria-label="Input">
            {([["tap", "Screen keys"], ["mic", "Microphone"], ["midi", "MIDI"]] as const).map(([v, label]) => (
              <button key={v} aria-pressed={v === prefs.input} onClick={() => chooseInput(v)}>{label}</button>
            ))}
          </div>
          <small>{micOn || prefs.input === "mic" ? MIC_TIP : prefs.input === "midi" ? (midi.length ? `Connected: ${midi[0]}` : "No MIDI keyboard found yet. Plug it in (not supported on iPhone or Safari).") : "Tap the keys on screen, or use a computer keyboard."}</small>
          {micNote && <small role="alert">{micNote}</small>}
        </div>
        <div className="pref">
          <span>Keyboard view</span>
          <div className="seg" role="group" aria-label="Zoom">
            {([[0, "Close"], [1, "Wider"], [2, "Whole piano"]] as const).map(([v, label]) => <button key={v} aria-pressed={zoom === v} onClick={() => setZoom(v)}>{label}</button>)}
          </div>
        </div>
        <label className="pref row"><span>Note names</span><input type="checkbox" checked={prefs.names} onChange={(e) => setPrefs({ names: e.target.checked })} /></label>
        {Object.keys(progress.units).length > 0 && <button className="wide" onClick={restart}>Start over from the beginning</button>}
      </SettingsMenu>
      <header className="lesson-top">
        <Link href="/" className="back" aria-label="Back to Timon Kuru">←</Link>
        <div className="lesson-name">
          <h1>{meta.title}</h1>
          <p>Composed by {meta.composer}</p>
        </div>
        <button className="chip" onClick={() => setMap(true)} aria-haspopup="dialog">All steps</button>
      </header>
      <div className="coach">
        <p className="where">{opener ? "The whole theme" : `${partName(s.unit)} · step ${stages.indexOf(s.stage) + 1} of ${stages.length} · ${NAME[s.stage]}`}{playing && !listening && s.mode === "wait" && !conductor.mini ? ` · note ${Math.min(conductor.cursor + 1, conductor.steps.length)} of ${conductor.steps.length}` : ""}</p>
        <p className="hint" role="status">{paused ? "Paused" : hint}{conductor.last && playing && !listening && s.mode === "timed" ? <span className={`verdict v-${conductor.last}`}> {conductor.last}</span> : null}</p>
      </div>

      <div className="stage-area">
        <Board conductor={conductor} view={view} zoom={zoom} buddy={buddy} />
        {/* Never two of them: the progress piano has its own, so this one steps aside. */}
        {prefs.buddy && !opening && <div className="buddy-spot" ref={buddy} style={{ visibility: card?.percent && !playing && !paused && !find && !octave ? "hidden" : undefined }}><Buddy mood={mascot.mood} say={mascot.say} /></div>}
        {/* Never moves you by itself: it says what happened and waits to be asked. */}
        {playing && !find && !octave && (back.current || conductor.stuck || conductor.mini || carried) && (
          <div className="stuck" role="status">
            {back.current ? <button onClick={() => doneHearing.current()}>Stop listening</button>
              : conductor.mini ? <><span>Practising {conductor.mini.to - conductor.mini.from + 1} notes · {conductor.mini.clean} of 2 clean</span><button onClick={() => conductor.endPractice()}>Carry on</button></>
              : conductor.stuck ? <><span>This spot is tricky.</span><button onClick={() => conductor.practise()}>Practise {conductor.stuck.to - conductor.stuck.from + 1} notes</button></>
              : <span>Carrying on from note {Math.min(conductor.cursor + 1, conductor.steps.length)}.</span>}
          </div>
        )}
        {fromMemory && playing && <p className="memory-mark" aria-hidden="true">From memory</p>}
        {conductor.wrongs > 0 && <div className="wrong-glow" key={conductor.wrongs} aria-hidden="true" />}
        {octave && (() => {
          const n = Math.abs(octave.played - octave.wanted) / 12, way = octave.played > octave.wanted ? "above" : "below";
          const spot = (p: number) => `${noteName(p)}${Math.floor(p / 12) - 1}`;
          return (
            <div className="card-wrap">
              <section className="card octave" role="alert">
                <h2>{n === 1 ? "One octave" : `${n} octaves`} {way}</h2>
                <p><span className="played">You played {spot(octave.played)}</span><span className="meant">Play {spot(octave.wanted)}</span></p>
                <p>{way === "above" ? "Move your hand down to the gold or blue key." : "Move your hand up to the gold or blue key."}</p>
                {conductor.waiting
                  ? <button className="link" onClick={() => conductor.endOctave()}>Got it</button>
                  : <button className="big" onClick={() => conductor.endOctave()}>Start again from the top</button>}
              </section>
            </div>
          );
        })()}
        {find && (() => {
          const help = howToFind(find.target);
          const way = find.here === null ? "" : find.found ? "That's it! You found it." : `You're on ${spot(find.here)}. Go ${find.here < find.target ? "right (higher)" : "left (lower)"}.`;
          return (
            <div className="card-wrap">
              <section className="card" aria-live="polite">
                <h2>{find.found ? "Found it!" : `Finding ${spot(find.target)}`}</h2>
                <ol className="where-steps">{help.steps.map((t) => <li key={t}>{t}</li>)}</ol>
                {chord.length > 1 && <div className="seg">{chord.map((p) => <button key={p} aria-pressed={p === find.target} onClick={() => findNote(p)}>{spot(p)}</button>)}</div>}
                <p className="tip">{way || (hasInput ? "Play it on your piano to check." : "Or tap a key below to compare.")}</p>
                <button className="big ghost" onClick={() => hear(find.target)}>Hear {spot(find.target)}</button>
                <button className="big" onClick={() => leaveFinder.current()}>Back to the lesson</button>
              </section>
            </div>
          );
        })()}
        {paused && (
          <div className="card-wrap">
            <section className="card">
              <h2>Paused</h2>
              <p>{inTime ? "In time with the music, so this part starts again from the top after a count-in." : "Your place is kept."}</p>
              <button className="big" onClick={() => conductor.resume()}>{inTime ? "Start from the top" : "Resume"}</button>
              {!inTime && <button className="link" onClick={() => void conductor.play()}>Start this part over</button>}
              {back.current && <button className="link" onClick={() => doneHearing.current()}>Stop listening</button>}
              {opener && <button className="link" onClick={toPart}>Skip the listening</button>}
            </section>
          </div>
        )}
        {card && !playing && !paused && !find && !opening && !octave && (
          <div className="card-wrap">
            <section className="card" data-opener={opener || undefined} data-kind={card.kind} key={`${card.title}${s.unit.id}${s.stage}`} aria-live="polite">
              <h2>{card.title}</h2>
              {card.percent && <ProgressPiano from={card.percent.from} to={card.percent.to} buddy={prefs.buddy} />}
              {card.text && <p>{card.text}</p>}
              {card.kind === "good" && !listening && state.streak === 1 && <p className="pips" aria-label="One of two clean runs"><i data-on /><i /></p>}
              {micNote && <p role="alert" className="warn">{micNote}</p>}
              {(opener || card.kind === "welcome") && <p className="tip">{MIC_TIP} Pick your input with the settings button, top right.</p>}
              {card.kind === "start" && <button className="big" onClick={start}>{listening && !opener ? "Play it for me" : "Start"}</button>}
              {card.kind === "welcome" && <button className="big" onClick={start}>Continue</button>}
              {card.kind === "welcome" && <button className="link" onClick={restart}>Restart from the beginning</button>}
              {card.kind === "welcome" && <button className="link" onClick={() => hearWhole(s.unit)}>Hear the whole theme first</button>}
              {card.kind === "start" && !listening && !hasInput && <button className="link" onClick={() => chooseInput("mic")}>Use my microphone</button>}
              {(card.kind === "good" || card.kind === "again") && <button className="big" onClick={carryOn}>{card.kind === "good" ? "Continue" : "Try again"}</button>}
              {card.kind !== "finished" && !opener && !(card.kind === "start" && listening) && <button className="link" onClick={hearPart}>Listen to this part</button>}
              {card.kind === "finished" && <button className="big" onClick={() => jump(units[units.length - 1], "memory")}>Play the whole piece</button>}
              {card.kind === "start" && !listening && <button className="link" onClick={skip}>Skip this step</button>}
              {opener && <button className="link" onClick={toPart}>{Object.keys(progress.units).length ? "Skip to where I was" : "Skip the listening"}</button>}
              {(meta.line && (card.kind === "welcome" || (listening && card.kind === "start"))) && <p className="concept">{meta.line}</p>}
            </section>
          </div>
        )}
      </div>

      <div className="controls">
        <button className="play" onClick={playPause} disabled={!!find || opening} aria-label={playing ? "Pause" : "Play"}>
          <svg viewBox="0 0 16 16" width="14" height="14" fill="currentColor" aria-hidden="true">{playing ? <path d="M4 3h3v10H4zM9 3h3v10H9z" /> : <path d="M4 2.5l9 5.5-9 5.5z" />}</svg>
          <span className="word">{playing ? "Pause" : "Play"}</span>
        </button>
        <div className="stepper" role="group" aria-label="Speed">
          <button onClick={() => tempo(-10)} disabled={s.tempo <= 35} aria-label="Slower">−</button>
          <span><span className="word">Speed</span> <output>{s.tempo}%</output></span>
          <button onClick={() => tempo(10)} disabled={s.tempo >= 100} aria-label="Faster">+</button>
        </div>
        <button onClick={() => (find ? leaveFinder.current() : enterFinder())} aria-pressed={!!find}>Where am I?</button>
        {micOn && (
          <button className="ear" onClick={() => chooseInput("tap")} aria-label="Microphone on. Turn it off.">
            <span className="vu" aria-hidden="true"><i style={{ transform: `scaleX(${level})` }} /></span> <span className="word">Mic on</span>
          </button>
        )}
        {playing && !hasInput && !listening && <button onClick={() => { conductor.gotIt(); }}>I got it</button>}
      </div>
      {prefs.builder && (
        <div className="builder" role="group" aria-label="Builder shortcuts">
          <button onClick={() => (opener ? toPart() : stepBack())}>◀ Step</button>
          <button onClick={() => (opener ? toPart() : skip())}>Step ▶</button>
          <button onClick={() => { setCard(null); conductor.gotIt(); }}>Pass this run</button>
          <button onClick={passPart}>Pass this part</button>
          <button onClick={() => setPrefs({ builder: false })}>Lock</button>
        </div>
      )}

      {map && (
        <div className="sheet" role="dialog" aria-modal="true" aria-label="All steps">
          <div className="sheet-head">
            <h2>All steps</h2>
            <button className="chip" onClick={() => setMap(false)} autoFocus>Close</button>
          </div>
          <ol>
            {units.map((u) => (
              <li key={u.id} data-now={u.id === s.unit.id}>
                <span className="sheet-name">{partName(u)}{isLearned(song, progress, u) && " ✓"}</span>
                <span className="sheet-steps">
                  {stagesFor(song, u).map((x) => <button key={x} data-done={stateOf(u, progress).done.includes(x)} onClick={() => jump(u, x)}>{NAME[x]}</button>)}
                </span>
              </li>
            ))}
          </ol>
          <p className="sheet-pct">{percentDone(song, progress)}% of the way through.</p>
          {Object.keys(progress.units).length > 0 && <button className="link" onClick={() => { setMap(false); restart(); }}>Start over from the beginning</button>}
        </div>
      )}
    </div>
  );
}
