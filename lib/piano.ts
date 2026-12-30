/* A small sampled piano: Salamander Grand (CC BY 3.0, Alexander Holm), one sample
   every minor third, repitched by at most one semitone. */
const NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
const SAMPLED = Array.from({ length: 30 }, (_, i) => 21 + i * 3); // A0, C1, D#1 ... C8

const file = (midi: number) => `/piano/${NAMES[midi % 12].replace("#", "s")}${Math.floor(midi / 12) - 1}v8.mp3`;
const nearest = (midi: number) => SAMPLED.reduce((a, b) => (Math.abs(b - midi) < Math.abs(a - midi) ? b : a));

export class Piano {
  private buffers = new Map<number, AudioBuffer>();
  private loading = new Map<number, Promise<void>>();
  private live = new Set<{ src: AudioBufferSourceNode; gain: GainNode }>();
  constructor(readonly ctx: AudioContext) {}

  load(pitches: number[]) {
    return Promise.all([...new Set(pitches.map(nearest))].map((s) => {
      if (!this.loading.has(s)) {
        this.loading.set(s, fetch(file(s))
          .then((r) => { if (!r.ok) throw new Error(`piano sample ${r.status}`); return r.arrayBuffer(); })
          .then((b) => this.ctx.decodeAudioData(b))
          .then((b) => { this.buffers.set(s, b); })
          .catch((e) => { this.loading.delete(s); console.error(e); }));
      }
      return this.loading.get(s)!;
    }));
  }

  /** Returns a release function. `dur` in real seconds; leave it out to hold the key. */
  play(pitch: number, when = 0, dur?: number, velocity = 80, level = 1) {
    const base = nearest(pitch);
    const buffer = this.buffers.get(base);
    if (!buffer) { void this.load([pitch]); return () => {}; }
    const t = Math.max(this.ctx.currentTime, when);
    const src = this.ctx.createBufferSource();
    const gain = this.ctx.createGain();
    src.buffer = buffer;
    src.playbackRate.value = 2 ** ((pitch - base) / 12);
    gain.gain.setValueAtTime(level * (0.15 + (velocity / 127) * 0.85), t);
    src.connect(gain).connect(this.ctx.destination);
    src.start(t);
    const voice = { src, gain };
    this.live.add(voice);
    src.onended = () => this.live.delete(voice);
    const release = (at = this.ctx.currentTime) => {
      gain.gain.setTargetAtTime(0, at, 0.09);
      try { src.stop(at + 0.6); } catch {}
    };
    if (dur !== undefined) release(t + Math.max(0.08, dur));
    return release;
  }

  /** Cuts everything, including notes scheduled but not yet started. */
  stop() {
    const now = this.ctx.currentTime;
    for (const { src, gain } of this.live) {
      gain.gain.cancelScheduledValues(now);
      gain.gain.setTargetAtTime(0, now, 0.03);
      try { src.stop(now + 0.15); } catch {}
    }
    this.live.clear();
  }

  click(when: number, strong: boolean) {
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.frequency.value = strong ? 1500 : 1000;
    g.gain.setValueAtTime(0.25, when);
    g.gain.exponentialRampToValueAtTime(0.001, when + 0.06);
    o.connect(g).connect(this.ctx.destination);
    o.start(when);
    o.stop(when + 0.08);
  }
}
