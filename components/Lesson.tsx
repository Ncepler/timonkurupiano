"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import { Conductor, type RunResult, type Settings } from "@/lib/conductor";
import { listenMic, type Mic } from "@/lib/mic";
import { listenMidi } from "@/lib/midi";
import { Piano } from "@/lib/piano";
import {
  applyPass, freshState, isLearned, loadProgress, nextUnit, pathFor, reviewList, saveProgress, skipStep, stagesFor,
  type Mode, type Progress, type Stage, type Unit, type UnitState,
} from "@/lib/progress";
import type { Song, SongMeta } from "@/lib/types";
import Board from "./Board";
import PianoLoader from "./PianoLoader";

const NAME: Record<Stage, string> = { listen: "Listen", right: "Right hand", left: "Left hand", together: "Both hands", memory: "From memory" };
const handFor = (s: Stage) => (s === "right" ? "R" : s === "left" ? "L" : "both") as Settings["hand"];
const partName = (u: Unit) => (u.kind === "full" ? "The whole piece" : u.kind === "join" ? `Parts ${u.name} together` : `Part ${u.name}`);

function brief(stage: Stage, mode: Mode, hasMic: boolean) {
  if (stage === "listen") return { title: "Listen first", text: "Just listen to Timon play this part and watch where the notes land." };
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

type Card = { kind: "start" | "good" | "again" | "finished"; title: string; text: string };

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
    const unit = c.s.unit;
    const stages = stagesFor(song, unit);
    const p = progressRef.current;
    let st = stateOf(unit, p);
    const reviewing = reviewRef.current.includes(unit.id) && r.stage === "memory";
    let next: Card;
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
      if (ran < stages.indexOf(st.stage)) next = { kind: "good", title: "Nice practice", text: "Back to where you were." };
      else {
        const before = st;
        const out = applyPass(st, stages, r.clean, r.selfReported && st.stage === "together" ? st.mode : r.mode);
        st = out.state;
        if (out.advanced && st.mastered) next = { kind: "good", title: `${partName(unit)}: learned`, text: "Great job. On to the next part." };
        else if (out.advanced && before.stage === "listen") next = { kind: "good", title: "Now it is your turn", text: "" };
        else if (out.advanced) next = { kind: "good", title: "Great job!", text: st.stage === before.stage ? "Next, the same in time with the music." : `Next: ${NAME[st.stage].toLowerCase()}.` };
        else if (r.clean) next = { kind: "good", title: "Nice!", text: "Once more like that to lock it in." };
        else next = { kind: "again", title: "Nearly", text: `${percent} ${st.tempo < before.tempo ? "Let's slow it down a little." : "Try it again."}` };
      }
    }
    commit({ ...p, at: Date.now(), current: unit.id, units: { ...p.units, [unit.id]: st } });
    setCard(next);
  };

  /** The "what now" card for a part that is ready to play. */
  const intro = (c: Conductor): Card => {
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
    const first = units.find((u) => u.id === (reviewRef.current[0] ?? p.current) && (reviewRef.current.length || !isLearned(song, p, u))) ?? nextUnit(song, p) ?? units[units.length - 1];
    const st = stateOf(first, p);
    const c: Conductor = new Conductor(song, piano, audio, settingsFor(first, reviewRef.current[0] === first.id ? "memory" : st.stage, st), redraw, (r) => finished.current(c, r));
    setConductor(c);
    setCard(nextUnit(song, p) || reviewRef.current.length
      ? { kind: "start", title: reviewRef.current.length ? "Welcome back" : brief(c.s.stage, c.s.mode, false).title, text: reviewRef.current.length ? "First, one run from memory to see what stuck." : brief(c.s.stage, c.s.mode, false).text }
      : { kind: "finished", title: "You learned the whole piece", text: "Play it again any time, or pick a part from the map." });
    if (process.env.NODE_ENV !== "production") (window as unknown as { __lesson: Conductor }).__lesson = c;
    // Fetch this piece's piano notes now, so the first press sounds at once.
    let live = true;
    void Promise.race([piano.load(song.notes.map((n) => n[0])), new Promise((r) => setTimeout(r, 6000))]).then(() => live && onReady(true));

    let off: (() => void) | null = null, gone = false;
    listenMidi((e) => (e.on ? c.press(e.pitch, e.at) : c.lift(e.pitch)), (names) => !gone && setMidi(names))
      .then((f) => { if (gone) f?.(); else off = f; })
      .catch(() => {});
    const hidden = () => { if (document.hidden && c.status === "playing") c.pause(); };
    document.addEventListener("visibilitychange", hidden);
    return () => {
      live = false; gone = true; off?.();
      mic.current?.stop(); mic.current = null;
      document.removeEventListener("visibilitychange", hidden);
      c.destroy(); void ctx.close();
    };
  }, [meta, song, units, stateOf, settingsFor, onReady]);

  useEffect(() => {
    if (!conductor) return;
    const map = "awsedftgyhujkolp;";
    const held = new Map<string, number>();
    const down = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "Escape") return setMap(false);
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

  if (!conductor || !progress) return null;

  const { s, status } = conductor;
  const playing = status === "playing";
  const listening = s.stage === "listen";
  const state = stateOf(s.unit, progress);
  const stages = stagesFor(song, s.unit);
  const fromMemory = s.stage === "memory";
  const view = { notes: !fromMemory, keys: !fromMemory && !(s.stage === "together" && s.stage === state.stage && (state.mode === "timed" || state.streak > 0)) };
  const learned = units.filter((u) => isLearned(song, progress, u)).length;
  const hasInput = midi.length > 0 || micOn;

  const enableMic = async () => {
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
      conductor.configure({ ...conductor.s, quiet: true });
    } catch {
      if (session) session.type = "playback";
      setMicNote("The microphone is blocked. Allow it for this site in your browser settings, or tap the keys instead.");
    }
  };
  const disableMic = () => {
    mic.current?.stop(); mic.current = null;
    setMicOn(false);
    conductor.configure({ ...conductor.s, quiet: false });
  };

  const start = () => {
    setCard(null);
    void conductor.play();
  };
  /** After a result: move to whatever is next and begin it, or show its card first if it is new. */
  const carryOn = () => {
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
    load(conductor, unit, stage);
    setMap(false);
    setCard(intro(conductor));
  };
  const skip = () => {
    conductor.stop();
    const p = progressRef.current;
    const st = stateOf(s.unit, p);
    const after = skipStep({ ...st, stage: s.stage, mode: s.stage === st.stage ? st.mode : s.mode }, stages);
    commit({ ...p, at: Date.now(), current: s.unit.id, units: { ...p.units, [s.unit.id]: after } });
    carryOn();
  };
  const tempo = (d: number) => {
    const t = Math.min(100, Math.max(35, s.tempo + d));
    conductor.configure({ ...s, tempo: t });
    if (!listening) commit({ ...progressRef.current, units: { ...progressRef.current.units, [s.unit.id]: { ...state, tempo: t } } });
  };

  let hint = "";
  if (conductor.countIn) hint = `Ready… ${conductor.countIn}`;
  else if (conductor.mini) hint = `Just this bit, twice clean${conductor.mini.clean ? " (one done)" : ""}.`;
  else if (playing) hint = listening ? "Timon is playing. Watch the notes land." : s.mode === "wait" ? (micOn ? "Play the lit note. I'm listening." : "Play the lit note.") : "Keep going.";

  return (
    <div className="lesson" data-playing={playing}>
      <header className="lesson-top">
        <Link href="/" className="back" aria-label="Back to Timon Kuru">←</Link>
        <div className="lesson-name">
          <h1>{meta.title}</h1>
          <p>Composed by {meta.composer}</p>
        </div>
        <button className="chip" onClick={() => setMap(true)} aria-haspopup="dialog">All steps</button>
      </header>
      <div className="meter" role="progressbar" aria-label="Parts learned" aria-valuemin={0} aria-valuemax={units.length} aria-valuenow={learned}>
        {units.map((u) => <span key={u.id} data-done={isLearned(song, progress, u)} data-now={u.id === s.unit.id} />)}
      </div>

      <div className="coach">
        <p className="where">{partName(s.unit)} · step {stages.indexOf(s.stage) + 1} of {stages.length} · {NAME[s.stage]}</p>
        <p className="hint" role="status">{hint}{conductor.last && playing && !listening && s.mode === "timed" ? <span className={`verdict v-${conductor.last}`}> {conductor.last}</span> : null}</p>
      </div>

      <div className="stage-area">
        <Board conductor={conductor} view={view} />
        {fromMemory && playing && <p className="memory-mark" aria-hidden="true">From memory</p>}
        {card && !playing && (
          <div className="card-wrap">
            <section className="card" data-kind={card.kind} key={`${card.title}${s.unit.id}${s.stage}`} aria-live="polite">
              <h2>{card.title}</h2>
              {card.text && <p>{card.text}</p>}
              {card.kind === "good" && !listening && state.streak === 1 && <p className="pips" aria-label="One of two clean runs"><i data-on /><i /></p>}
              {card.kind === "start" && !listening && !hasInput && (
                <div className="hear">
                  <button className="big ghost" onClick={enableMic}>Use my microphone</button>
                  <p>Put your phone or laptop near your piano and I will hear you play. Or tap the keys on screen.</p>
                </div>
              )}
              {micNote && <p role="alert" className="warn">{micNote}</p>}
              {card.kind === "start" && <button className="big" onClick={start}>{listening ? "Play it for me" : "Start"}</button>}
              {(card.kind === "good" || card.kind === "again") && <button className="big" onClick={carryOn}>{card.kind === "good" ? "Continue" : "Try again"}</button>}
              {card.kind === "finished" && <button className="big" onClick={() => jump(units[units.length - 1], "memory")}>Play the whole piece</button>}
              {card.kind === "start" && !listening && <button className="link" onClick={skip}>Skip this step</button>}
              {(meta.line && listening && card.kind === "start") && <p className="concept">{meta.line}</p>}
            </section>
          </div>
        )}
      </div>

      <div className="controls">
        {playing ? <button onClick={() => { conductor.pause(); setCard(intro(conductor)); }}>Stop</button> : <span />}
        <div className="tempo" role="group" aria-label="Speed">
          <button onClick={() => tempo(-10)} aria-label="Slower">−</button>
          <output>{s.tempo}%</output>
          <button onClick={() => tempo(10)} aria-label="Faster">+</button>
        </div>
        {micOn ? (
          <button className="ear" onClick={disableMic} aria-label="Microphone on. Turn it off.">
            <span className="vu" aria-hidden="true"><i style={{ transform: `scaleX(${level})` }} /></span> Mic on
          </button>
        ) : midi.length ? <span className="input-note">{midi[0]}</span> : <button onClick={enableMic}>Use mic</button>}
        {playing && !hasInput && !listening && <button onClick={() => { conductor.gotIt(); }}>I got it</button>}
      </div>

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
          {Object.keys(progress.units).length > 0 && (
            <button className="link" onClick={() => { if (confirm("Forget your progress on this piece?")) { commit({ v: 1, units: {}, at: 0 }); reviewRef.current = []; jump(units[0], "listen"); } }}>Start over from the beginning</button>
          )}
        </div>
      )}
    </div>
  );
}
