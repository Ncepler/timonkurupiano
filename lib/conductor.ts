/* The practice clock and rules of play, outside React. The canvas reads it every
   frame; React is told (emit) only when something a button or label shows changes. */
import { judge, scoreTimed, scoreWait, stepsFor, timedRun, type HandPick, type Score, type Step, type TimedRun, type Verdict } from "./grade";
import { Piano } from "./piano";
import type { Mode, Stage, Unit } from "./progress";
import type { Hand, Song } from "./types";
import { barSeconds } from "./types";

export type Status = "idle" | "playing" | "paused" | "done";
/** "Where am I?": the note being looked for and the key last played. */
export type Finding = { target: number; here: number | null; found: boolean };
export type RunResult = Score & { stage: Stage; mode: Mode; selfReported?: boolean };

export type Settings = {
  unit: Unit;
  stage: Stage;
  mode: Mode;
  /** Percent of the composer's tempo. */
  tempo: number;
  hand: HandPick;
  /** Play the practised hand as well, as a guide. */
  guide: boolean;
  echo: boolean;
  /** The microphone is listening, so the app keeps its own notes to itself. */
  quiet: boolean;
};

const SOFT = 0.32;
const LOOKAHEAD = 0.2;
/** A chord's notes have to come down together, give or take this long. */
const CHORD_MS = 900;

export class Conductor {
  status: Status = "idle";
  /** Position in song seconds. */
  time = 0;
  steps: Step[] = [];
  cursor = 0;
  run: TimedRun | null = null;
  countIn = 0;
  mini: { from: number; to: number; clean: number; dirty: boolean; right: number; wrong: number } | null = null;
  /** A spot that keeps going wrong. Only offered: nothing moves until the player says so. */
  stuck: { from: number; to: number } | null = null;
  /** Goes up when a practice loop ends, so the screen can say so. */
  looped = 0;
  /** The note whose wrong octave has been shown already. */
  private shownOctave = -1;
  result: RunResult | null = null;
  flash = new Map<number, { verdict: Verdict; until: number }>();
  down = new Set<number>();
  last: Verdict | null = null;
  /** Counts wrong notes, so the screen can blink each time. */
  wrongs = 0;
  lastWrong: number | null = null;
  /** Right letter, wrong octave: held up on screen until the lesson clears it. */
  octave: { played: number; wanted: number } | null = null;
  private slips = 0;
  finding: Finding | null = null;
  /** Right notes so far, for anyone who wants to cheer a run of them. */
  hits = 0;
  private startAt = 0;
  private previous: { notes: number[]; at: number } = { notes: [], at: 0 };
  /** Notes of the current chord found so far, and when. */
  private got = new Map<number, number>();
  private right = 0;
  private wrong = 0;
  private mistakes = new Map<number, number>();
  private anchor = { ctx: 0, song: 0 };
  private scheduled = 0;
  private release = new Map<number, () => void>();
  /** Told when a tapped key is about to sound, so a microphone can ignore it. */
  onEcho?: () => void;

  constructor(
    readonly song: Song,
    readonly piano: Piano,
    readonly audio: HTMLAudioElement | null,
    public s: Settings,
    private emit: () => void,
    private finished: (r: RunResult) => void,
  ) {
    this.configure(s);
  }

  get rate() { return this.s.tempo / 100; }
  get listening() { return this.s.stage === "listen"; }
  get waiting() { return !this.listening && (this.s.mode === "wait" || !!this.mini); }
  get handShown(): HandPick { return this.listening ? "both" : this.s.hand; }

  /** Change anything about the run. Restarts it, except for tempo while listening. */
  configure(next: Settings) {
    const prev = this.s;
    this.s = next;
    if (this.audio) {
      this.audio.playbackRate = next.tempo / 100;
      this.audio.preservesPitch = true;
    }
    // Speed only matters to the clock in timed play; changing it must not lose your place.
    const restart = prev === next || prev.unit.id !== next.unit.id || prev.stage !== next.stage || prev.mode !== next.mode || prev.hand !== next.hand || (prev.tempo !== next.tempo && next.mode === "timed" && next.stage !== "listen");
    if (!restart) return this.emit();
    this.stop();
    this.mini = null;
    this.result = null;
    this.mistakes.clear();
    this.steps = stepsFor(this.song, next.unit.start, next.unit.end, this.handShown);
    this.reset();
    this.emit();
  }

  /** Forget chord notes that were let go too long ago. */
  private prune(now = performance.now()) {
    for (const [p, at] of this.got) if (now - at > CHORD_MS && !this.down.has(p)) this.got.delete(p);
  }

  private reset() {
    this.cursor = this.mini?.from ?? Math.max(0, Math.min(this.startAt, this.steps.length - 1));
    this.startAt = 0;
    this.previous = { notes: [], at: 0 };
    this.finding = null;
    this.got.clear();
    this.right = this.wrong = 0;
    this.last = null;
    this.lastWrong = null;
    this.octave = null;
    this.stuck = null;
    this.shownOctave = -1;
    this.slips = 0;
    this.run = !this.listening && !this.waiting ? timedRun(this.song, this.steps) : null;
    this.time = this.waiting ? (this.steps[this.cursor]?.t ?? this.s.unit.start) : this.s.unit.start;
    this.countIn = 0;
  }

  stop() {
    this.piano.stop();
    this.audio?.pause();
    this.status = "idle";
    this.release.clear();
  }

  /** Hold everything exactly where it is. */
  pause() {
    if (this.status !== "playing") return;
    this.piano.stop();
    this.audio?.pause();
    this.status = "paused";
    this.emit();
  }

  /** Carry on from a pause. A timed run starts over, with its count-in. */
  resume() {
    if (this.status !== "paused") return;
    if (this.listening && this.audio) {
      this.status = "playing";
      void this.audio.play().catch(() => { this.status = "paused"; this.emit(); });
    } else if (this.waiting) {
      void this.piano.ctx.resume();
      this.status = "playing";
    } else void this.play();
    this.emit();
  }

  /** Start, or start again from the top of the unit. */
  async play(from = 0) {
    this.piano.stop();
    this.result = null;
    this.mini = null;
    this.startAt = from;
    this.reset();
    const u = this.s.unit;
    if (this.listening && this.audio) {
      // Nothing may be awaited before play(): iOS only honours it inside the tap.
      this.audio.currentTime = u.start;
      this.audio.playbackRate = this.rate;
      this.audio.preservesPitch = true;
      this.status = "playing";
      this.emit();
      await this.audio.play().catch(() => { this.status = "idle"; this.emit(); });
      return;
    }
    // Without a recording, Listen plays the notes on the sampled piano instead.
    await this.piano.ctx.resume();
    await this.piano.load(this.song.notes.filter((n) => n[1] >= u.start && n[1] < u.end).map((n) => n[0]));
    this.status = "playing";
    if (!this.waiting) {
      const beat = 60 / this.song.tempo.bpm;
      const lead = this.listening ? 0.15 : barSeconds(this.song.tempo);
      this.time = u.start - lead;
      this.anchor = { ctx: this.piano.ctx.currentTime + 0.08, song: this.time };
      this.scheduled = this.time;
      if (!this.listening) {
        for (let b = 0; b < this.song.tempo.beatsPerBar; b++)
          this.piano.click(this.anchor.ctx + (b * beat) / this.rate, b === 0);
      }
    } else {
      // Whatever the other hand plays before the first note you have to find.
      this.accompany(u.start, this.steps[this.cursor]?.t ?? u.end);
    }
    this.emit();
  }

  /** Song time heard right now, for a performance.now() stamp. */
  private songTimeAt(stamp: number) {
    if (this.audio && this.listening) return this.audio.currentTime;
    const c = this.piano.ctx;
    const latency = (c.outputLatency || c.baseLatency || 0);
    const ago = (performance.now() - stamp) / 1000;
    return this.anchor.song + (c.currentTime - ago - latency - this.anchor.ctx) * this.rate;
  }

  private sustain(i: number) {
    const [, start, dur] = this.song.notes[i];
    let end = start + dur;
    for (const p of this.song.pedal) if (p.start <= end && p.start + p.dur > end) end = p.start + p.dur;
    return Math.min(end - start, 6);
  }

  /** The hand you are not playing, between two song times (wait mode). */
  private accompany(from: number, to: number) {
    if (this.s.hand === "both" || this.s.quiet) return;
    const now = this.piano.ctx.currentTime;
    this.song.notes.forEach(([p, t, , v], i) => {
      if (this.song.hands[i] === this.s.hand || t < from - 0.02 || t >= Math.min(to - 0.02, this.s.unit.end)) return;
      this.piano.play(p, now + Math.max(0, t - from) / this.rate, this.sustain(i) / this.rate, v, SOFT);
    });
  }

  private schedule(upTo: number) {
    const until = Math.min(upTo, this.s.unit.end);
    this.song.notes.forEach(([p, t, , v], i) => {
      if (t < this.scheduled || t >= until || t < this.s.unit.start) return;
      const mine = this.listening || this.s.hand === "both" || this.song.hands[i] === this.s.hand;
      const level = this.listening ? 1 : this.s.quiet ? 0 : !mine ? SOFT : this.s.guide ? 0.7 : 0;
      if (level) this.piano.play(p, this.anchor.ctx + (t - this.anchor.song) / this.rate, this.sustain(i) / this.rate, v, level);
    });
    this.scheduled = Math.max(this.scheduled, until);
  }

  tick(dt: number) {
    const u = this.s.unit;
    const now = performance.now();
    for (const [k, f] of this.flash) if (f.until < now) this.flash.delete(k);
    if (this.status !== "playing") return;
    if (this.listening && this.audio) {
      this.time = this.audio.currentTime;
      if (this.time >= u.end || this.audio.ended) {
        this.audio.pause();
        this.complete({ accuracy: 1, onTime: 1, clean: true });
      }
      return;
    }
    if (this.waiting) {
      // Glide up to the next note, then stand still until it is played.
      const target = this.steps[this.cursor]?.t ?? u.end;
      this.time += (target - this.time) * Math.min(1, dt * 14);
      return;
    }
    const c = this.piano.ctx;
    this.time = this.anchor.song + (c.currentTime - (c.outputLatency || 0) - this.anchor.ctx) * this.rate;
    const beat = 60 / this.song.tempo.bpm;
    const count = this.time < u.start && !this.listening ? Math.max(1, Math.ceil((u.start - this.time) / beat)) : 0;
    if (count !== this.countIn) { this.countIn = count; this.emit(); }
    this.schedule(this.time + LOOKAHEAD * this.rate + 0.05);
    const tail = this.listening ? 0.6 : 0.35;
    if (this.time >= u.end + tail * this.rate) {
      if (this.run) {
        for (const e of this.run.expected) if (!e.hit) this.mistake(e.step);
        this.complete(scoreTimed(this.run));
      } else this.complete({ accuracy: 1, onTime: 1, clean: true });
    }
  }

  private mistake(step: number) {
    const n = (this.mistakes.get(step) ?? 0) + 1;
    this.mistakes.set(step, n);
  }

  /** The first place missed twice, with a note either side. */
  private trouble() {
    for (const [step, n] of this.mistakes) {
      // A microphone mishears now and then, so it gets one more chance than a key does.
      if (n >= (this.s.quiet ? 3 : 2)) {
        this.mistakes.delete(step);
        return { from: Math.max(0, step - 1), to: Math.min(this.steps.length - 1, step + 1) };
      }
    }
    return null;
  }

  /** Go round the tricky spot until it is clean twice. */
  practise() {
    if (!this.stuck) return;
    this.mini = { ...this.stuck, clean: 0, dirty: false, right: this.right, wrong: this.wrong };
    this.stuck = null;
    this.jumpTo(this.mini.from);
  }

  /** Leave the loop early and go on from just after it. */
  endPractice() {
    if (!this.mini) return;
    const { to, right, wrong } = this.mini;
    this.mini = null;
    this.right = right;
    this.wrong = wrong;
    this.looped++;
    this.jumpTo(to + 1);
    // The loop was the end of the part, so there is nothing left to carry on to.
    if (this.cursor >= this.steps.length) this.complete(scoreWait(this.right, this.wrong));
    else this.emit();
  }

  private jumpTo(cursor: number) {
    this.cursor = cursor;
    this.got.clear();
    this.lastWrong = null;
    this.shownOctave = -1;
    this.piano.stop();
    this.time = this.steps[cursor]?.t ?? this.s.unit.end;
    this.emit();
  }

  /** The notes a listener should be waiting to hear right now. */
  expected(stamp = performance.now()): number[] {
    if (this.finding) return [this.finding.target];
    if (this.status !== "playing" || this.listening || this.octave) return [];
    this.prune();
    if (this.waiting) return (this.steps[this.cursor]?.notes ?? []).map((i) => this.song.notes[i][0]).filter((p) => !this.got.has(p));
    const at = this.songTimeAt(stamp);
    return (this.run?.expected ?? []).filter((e) => !e.hit && Math.abs(e.t - at) < 0.4 * this.rate).map((e) => e.pitch);
  }

  press(pitch: number, stamp = performance.now(), echo = this.s.echo, velocity = 90) {
    this.down.add(pitch);
    if (echo) {
      this.onEcho?.();
      void this.piano.ctx.resume();
      this.release.get(pitch)?.();
      this.release.set(pitch, this.piano.play(pitch, 0, undefined, velocity));
    }
    if (this.finding) {
      this.finding = { ...this.finding, here: pitch, found: pitch === this.finding.target };
      return this.emit();
    }
    if (this.status !== "playing" || this.listening || this.octave) return;
    const show = (verdict: Verdict) => { this.flash.set(pitch, { verdict, until: performance.now() + 380 }); this.last = verdict; };
    if (!this.waiting) {
      if (!this.run) return;
      const at = this.songTimeAt(stamp);
      if (at < this.s.unit.start - 0.35 * this.rate) return; // still counting in
      const { verdict } = judge(this.run, pitch, at, this.rate);
      if (verdict === "wrong") {
        this.miss(pitch);
        const meant = this.run.expected.find((e) => !e.hit && e.pitch !== pitch && (e.pitch - pitch) % 12 === 0 && Math.abs(e.t - at) < 0.3 * this.rate);
        if (meant && ++this.slips >= 2) {
          show(verdict);
          this.octave = { played: pitch, wanted: meant.pitch };
          this.stop();
          return this.emit();
        }
        const near = this.steps.findIndex((s) => s.t >= at - 0.15);
        this.mistake(near < 0 ? this.steps.length - 1 : near);
      }
      show(verdict);
      return this.emit();
    }
    const step = this.steps[this.cursor];
    if (!step) return;
    const wanted = step.notes.map((i) => this.song.notes[i][0]);
    if (!wanted.includes(pitch)) {
      // The microphone can hear the last note still ringing; that is not a mistake.
      if (this.s.quiet && this.previous.notes.includes(pitch) && stamp - this.previous.at < 3000) return;
      this.wrong++;
      this.miss(pitch);
      const meant = wanted.find((w) => !this.got.has(w) && (w - pitch) % 12 === 0);
      // The same octave slip is explained once per note; after that the red key is enough.
      if (meant !== undefined && this.shownOctave !== this.cursor) {
        this.shownOctave = this.cursor;
        show("wrong");
        this.octave = { played: pitch, wanted: meant };
        return this.emit();
      }
      if (this.mini) this.mini.dirty = true;
      else {
        this.mistake(this.cursor);
        this.stuck = this.trouble() ?? this.stuck;
      }
      show("wrong");
      return this.emit();
    }
    this.prune(stamp);
    const again = this.got.has(pitch);
    this.got.set(pitch, stamp);
    if (again) return;
    this.right++;
    this.hits++;
    show("perfect");
    if (wanted.every((p) => this.got.has(p))) this.stepDone(step);
    this.emit();
  }

  private miss(pitch: number) {
    this.wrongs++;
    this.lastWrong = pitch;
  }

  find(target: number) {
    this.finding = { target, here: null, found: false };
    this.emit();
  }
  stopFinding() {
    this.finding = null;
    this.emit();
  }

  /** Sound a note as an example, whatever the settings say. */
  demo(pitch: number) {
    this.onEcho?.();
    this.piano.play(pitch, 0, 1.1, 90);
  }

  /** Carry on after showing the right octave. A timed run starts again. */
  endOctave() {
    if (!this.octave) return;
    this.octave = null;
    this.got.clear();
    this.lastWrong = null;
    if (this.status !== "playing") void this.play();
    else this.emit();
  }

  private stepDone(step: Step) {
    this.previous = { notes: step.notes.map((i) => this.song.notes[i][0]), at: performance.now() };
    this.got.clear();
    this.lastWrong = null;
    const end = this.mini ? this.mini.to + 1 : this.steps.length;
    this.accompany(step.t, this.steps[this.cursor + 1]?.t ?? this.s.unit.end);
    this.cursor++;
    // Getting past the tricky note on your own withdraws the offer.
    if (this.stuck && this.cursor > this.stuck.to) this.stuck = null;
    if (this.cursor < end) return;
    if (this.mini) {
      this.mini.clean = this.mini.dirty ? 0 : this.mini.clean + 1;
      this.mini.dirty = false;
      if (this.mini.clean >= 2) return this.endPractice();
      this.cursor = this.mini.from;
      this.time = this.steps[this.cursor].t;
      return;
    }
    this.complete(scoreWait(this.right, this.wrong));
  }

  lift(pitch: number) {
    this.down.delete(pitch);
    this.release.get(pitch)?.();
    this.release.delete(pitch);
  }

  /** Call inside a tap, so a phone will let the sound start a moment later. */
  prime() {
    void this.piano.ctx.resume();
    const a = this.audio;
    if (!a) return;
    a.muted = true;
    void a.play().then(() => { if (this.status !== "playing") a.pause(); a.muted = false; }).catch(() => { a.muted = false; });
  }

  /** No keyboard to grade: the player says the run went well. */
  gotIt() {
    this.piano.stop();
    this.audio?.pause();
    this.complete({ accuracy: 1, onTime: 1, clean: true }, true);
  }

  private complete(score: Score, selfReported = false) {
    this.status = "done";
    this.mini = null;
    this.stuck = null;
    this.countIn = 0;
    this.result = { ...score, stage: this.s.stage, mode: this.s.mode, selfReported };
    this.finished(this.result);
    this.emit();
  }

  /** Which notes a learner is looking at: practised hand bright, the other faint. */
  handOf(i: number): Hand { return this.song.hands[i] as Hand; }

  destroy() { this.stop(); }
}
