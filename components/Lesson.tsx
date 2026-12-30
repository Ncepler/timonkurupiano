"use client";

import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import { Conductor, type RunResult, type Settings } from "@/lib/conductor";
import { listenMidi } from "@/lib/midi";
import { Piano } from "@/lib/piano";
import { applyPass, freshState, isLearned, loadProgress, nextUnit, pathFor, reviewList, saveProgress, START_TEMPO, stagesFor, STAGES, type Mode, type Progress, type Stage, type Unit, type UnitState } from "@/lib/progress";
import type { Song, SongMeta } from "@/lib/types";
import Board from "./Board";

const STAGE_LABEL: Record<Stage, string> = { listen: "Listen", right: "Right", left: "Left", together: "Together", memory: "From memory" };
const handFor = (stage: Stage) => (stage === "right" ? "R" : stage === "left" ? "L" : "both") as "R" | "L" | "both";

export default function Lesson({ meta }: { meta: SongMeta }) {
  const [song, setSong] = useState<Song | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    fetch(`/songs/${meta.slug}/song.json`, { cache: "no-cache" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then(setSong)
      .catch(() => setError("The notes did not load. Reload the page to try again."));
  }, [meta.slug]);
  if (error) return <p className="lesson-note" role="alert">{error}</p>;
  if (!song) return <p className="lesson-note">Loading the notes…</p>;
  return <Practice meta={meta} song={song} />;
}

function Practice({ meta, song }: { meta: SongMeta; song: Song }) {
  const units = useMemo(() => pathFor(song), [song]);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [review, setReview] = useState<string[]>([]);
  const progressRef = useRef<Progress>({ v: 1, units: {}, at: 0 });
  const reviewRef = useRef<string[]>([]);
  const [conductor, setConductor] = useState<Conductor | null>(null);
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  const [midi, setMidi] = useState<string[]>([]);
  const [peek, setPeek] = useState(false);
  const peeked = useRef(false);
  const [notice, setNotice] = useState("");

  const stateOf = useCallback((u: Unit, p: Progress): UnitState => p.units[u.id] ?? freshState(stagesFor(song, u)[0]), [song]);

  const settingsFor = useCallback((u: Unit, stage: Stage, st: UnitState, prev?: Settings): Settings => {
    const mode: Mode = stage === "memory" ? "timed" : stage === st.stage ? st.mode : "wait";
    return { unit: u, stage, mode, tempo: stage === "listen" ? (prev?.stage === "listen" ? prev.tempo : 100) : st.tempo, loop: prev?.loop ?? true, hand: handFor(stage), guide: prev?.guide ?? false, echo: prev?.echo ?? false };
  }, []);

  const commit = useCallback((p: Progress) => {
    progressRef.current = p;
    setProgress(p);
    saveProgress(meta.slug, p);
  }, [meta.slug]);

  const onFinished = useRef<(c: Conductor, r: RunResult) => void>(() => {});
  onFinished.current = (c, r) => {
    const unit = c.s.unit;
    const stages = stagesFor(song, unit);
    const p = progressRef.current;
    let st = stateOf(unit, p);
    const assisted = peeked.current;
    peeked.current = false;
    const reviewing = reviewRef.current.includes(unit.id) && r.stage === "memory";
    let advanced = false;
    let message = "";

    if (assisted) message = "You looked at the notes, so this run does not count. Try it once more without them.";
    else if (reviewing) {
      reviewRef.current = reviewRef.current.filter((id) => id !== unit.id);
      setReview(reviewRef.current);
      if (r.clean) { message = `${unit.name} is still there.`; }
      else {
        const back: Stage = stages.includes("together") ? "together" : "right";
        st = { ...st, mastered: false, stage: back, mode: "wait", streak: 0, fails: 0 };
        message = `${unit.name} slipped a little, so it is open again from ${STAGE_LABEL[back]}.`;
        advanced = true;
      }
    } else {
      const at = stages.indexOf(st.stage), ran = stages.indexOf(r.stage);
      // Skipping ahead is allowed: passing a later stage moves you there.
      if (ran > at) st = { ...st, stage: r.stage, mode: r.stage === "memory" ? "timed" : r.mode, streak: 0, fails: 0 };
      if (ran >= stages.indexOf(st.stage)) {
        const before = st;
        const out = applyPass(st, stages, r.clean, r.selfReported && st.stage === "together" ? st.mode : r.mode);
        st = out.state;
        advanced = out.advanced;
        if (st.mastered && advanced) message = `${unit.name} learned.`;
        else if (advanced && before.stage === st.stage) message = "Clean twice. Now in time, starting slower.";
        else if (advanced) message = `${STAGE_LABEL[st.stage]} is next.`;
        else if (r.clean) message = r.stage === "listen" ? "" : "Clean. One more like that.";
        else message = `${Math.round(r.accuracy * 100)}% right notes${r.mode === "timed" ? `, ${Math.round(r.onTime * 100)}% on time` : ""}. ${st.tempo < before.tempo ? "Slowing down a step." : "Again."}`;
      }
    }
    commit({ ...p, at: Date.now(), current: unit.id, units: { ...p.units, [unit.id]: st } });
    setNotice(message);
    if (advanced) {
      // Show what comes next, but let the player press Play.
      const done = st.mastered;
      setTimeout(() => {
        const latest = progressRef.current;
        const next = done ? nextUnit(song, latest) : unit;
        if (!next) return setNotice("You have learned the whole piece.");
        const s = stateOf(next, latest);
        setPeek(false);
        c.configure(settingsFor(next, s.stage, s, c.s));
        if (done) setNotice(`${unit.name} learned. Next: ${next.name}.`);
      }, 1300);
    } else {
      if (c.s.tempo !== st.tempo && r.stage !== "listen") c.s = { ...c.s, tempo: st.tempo };
      c.repeat(false);
    }
  };

  useEffect(() => {
    const p = loadProgress(meta.slug);
    const due = reviewList(p, units, Date.now());
    progressRef.current = p;
    reviewRef.current = due;
    setProgress(p);
    setReview(due);

    const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
    if (session) session.type = "playback"; // play even with the iPhone's silent switch on
    const ctx = new AudioContext({ latencyHint: "interactive" });
    const audio = meta.audio ? new Audio(meta.audio) : null;
    if (audio) audio.preload = "auto";
    const first = units.find((u) => u.id === (due[0] ?? p.current)) ?? nextUnit(song, p) ?? units[0];
    const st = stateOf(first, p);
    const c: Conductor = new Conductor(song, new Piano(ctx), audio, settingsFor(first, due[0] === first.id ? "memory" : st.stage, st), redraw, (r) => onFinished.current(c, r));
    setConductor(c);
    if (due.length) setNotice("Welcome back. One run from memory first, no hints.");
    if (process.env.NODE_ENV !== "production") (window as unknown as { __lesson: Conductor }).__lesson = c;

    let off: (() => void) | null = null, gone = false;
    listenMidi((e) => (e.on ? c.press(e.pitch, e.at) : c.lift(e.pitch)), (names) => !gone && setMidi(names))
      .then((f) => { if (gone) f?.(); else off = f; })
      .catch(() => {});
    const hidden = () => { if (document.hidden && c.status === "playing") c.pause(); };
    document.addEventListener("visibilitychange", hidden);
    return () => { gone = true; off?.(); document.removeEventListener("visibilitychange", hidden); c.destroy(); void ctx.close(); };
  }, [meta, song, units, stateOf, settingsFor]);

  // Space plays and pauses; a row of letters is a small piano for laptops.
  useEffect(() => {
    if (!conductor) return;
    const map = "awsedftgyhujkolp;";
    const held = new Map<string, number>();
    const down = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.code === "Space" && !(e.target instanceof HTMLButtonElement || e.target instanceof HTMLAnchorElement)) {
        e.preventDefault();
        if (conductor.status === "playing") conductor.pause(); else void conductor.play();
        return;
      }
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

  const strip = useRef<HTMLDivElement>(null);
  const currentId = conductor?.s.unit.id;
  useEffect(() => {
    const el = strip.current?.querySelector<HTMLElement>('[aria-current="step"]');
    if (el && strip.current) strip.current.scrollLeft = el.offsetLeft - strip.current.clientWidth / 2 + el.clientWidth / 2;
  }, [currentId]);

  if (!conductor || !progress) return <p className="lesson-note">Setting up the piano…</p>;

  const { s, status } = conductor;
  const state = stateOf(s.unit, progress);
  const stages = stagesFor(song, s.unit);
  const playing = status === "playing";
  const listening = s.stage === "listen";
  const reviewing = review.includes(s.unit.id) && s.stage === "memory";
  const fromMemory = s.stage === "memory" && !peek;
  // Help fades: after one clean run together, the keys stop lighting up.
  const view = { notes: !fromMemory, keys: !fromMemory && !(s.stage === "together" && s.stage === state.stage && (state.mode === "timed" || state.streak > 0)) };

  const change = (next: Partial<Settings>) => conductor.configure({ ...conductor.s, ...next });
  const go = (unit: Unit, stage?: Stage) => {
    const st = stateOf(unit, progressRef.current);
    const list = stagesFor(song, unit);
    const target = stage && list.includes(stage) ? stage : reviewRef.current.includes(unit.id) ? "memory" : st.stage;
    setPeek(false);
    peeked.current = false;
    setNotice("");
    conductor.configure(settingsFor(unit, target, st, conductor.s));
  };
  const step = (d: number) => {
    const tempo = Math.min(120, Math.max(35, s.tempo + d));
    change({ tempo });
    if (!listening) commit({ ...progressRef.current, units: { ...progressRef.current.units, [s.unit.id]: { ...stateOf(s.unit, progressRef.current), tempo } } });
  };

  let line = notice;
  if (conductor.countIn) line = `${conductor.countIn}…`;
  else if (conductor.mini) line = `This bit twice more${conductor.mini.clean ? " (one done)" : ""}, then back to the whole part.`;
  else if (!line) {
    if (listening) line = playing ? "Listening to Timon's part." : "Press play and listen once.";
    else if (s.mode === "wait") line = playing ? "Play the lit note. It waits for you." : "Press play. The notes wait for you.";
    else line = playing ? "In time now." : "Press play for a one bar count-in.";
  }

  return (
    <div className="lesson" data-playing={playing}>
      <nav className="units" aria-label="Parts of the piece">
        <div ref={strip} className="units-scroll">
          {units.map((u) => (
            <button key={u.id} className={`unit unit-${u.kind}`} aria-current={u.id === s.unit.id ? "step" : undefined} data-learned={isLearned(song, progress, u)} onClick={() => go(u)}>
              {u.name}
              {isLearned(song, progress, u) && <span className="sr-only">, learned</span>}
            </button>
          ))}
        </div>
      </nav>

      <div className="stages" role="group" aria-label="Stage">
        {STAGES.filter((x) => stages.includes(x)).map((x) => (
          <button key={x} aria-pressed={s.stage === x} data-done={state.done.includes(x)} onClick={() => go(s.unit, x)}>
            {STAGE_LABEL[x]}
          </button>
        ))}
      </div>

      <p className="line" role="status">
        <span>{line}</span>
        {conductor.last && !listening && s.mode === "timed" && playing && <span className={`verdict v-${conductor.last}`}>{conductor.last}</span>}
      </p>

      <div className="stage-area">
        <Board conductor={conductor} view={view} />
        {fromMemory && <p className="memory-mark" aria-hidden="true">From memory{reviewing ? " · review" : ""}</p>}
      </div>

      <div className="controls">
        <button className="play" onClick={() => { setNotice(""); if (playing) conductor.pause(); else void conductor.play(); }}>{playing ? "Stop" : "Play"}</button>
        <div className="tempo" role="group" aria-label="Tempo">
          <button onClick={() => step(-10)} aria-label="Slower">−</button>
          <output aria-label="Tempo, percent of the original">{s.tempo}%</output>
          <button onClick={() => step(10)} aria-label="Faster">+</button>
        </div>
        <button aria-pressed={s.loop} onClick={() => change({ loop: !s.loop })}>Loop</button>
        {!listening && s.stage !== "memory" && (
          <button aria-pressed={s.mode === "timed"} onClick={() => { setNotice(""); change({ mode: s.mode === "timed" ? "wait" : "timed" }); }}>In time</button>
        )}
        {!listening && s.mode === "timed" && s.stage !== "memory" && <button aria-pressed={s.guide} onClick={() => change({ guide: !s.guide })}>Hear my part</button>}
        {midi.length > 0 && !listening && <button aria-pressed={s.echo} onClick={() => change({ echo: !s.echo })}>Sound my keys</button>}
        {s.stage === "memory" && <button aria-pressed={peek} onClick={() => { if (!peek) peeked.current = true; setPeek(!peek); }}>Show notes</button>}
        {!midi.length && !listening && <button className="got" onClick={() => conductor.gotIt()}>I got it</button>}
        <span className="input-note">{midi.length ? `Keyboard: ${midi[0]}` : "No MIDI keyboard: tap the keys, or play along and press I got it."}</span>
        {Object.keys(progress.units).length > 0 && (
          <button className="reset" onClick={() => { if (confirm("Forget your progress on this piece?")) { commit({ v: 1, units: {}, at: 0 }); setReview([]); reviewRef.current = []; setNotice(""); conductor.configure(settingsFor(units[0], "listen", { ...freshState(), tempo: START_TEMPO }, conductor.s)); } }}>Start over</button>
        )}
      </div>
    </div>
  );
}
