/* Hearing a piano through a microphone. The lesson already knows which notes come
   next, so this mostly asks "is that note sounding, and was it just struck?",
   which is far more reliable than transcribing everything in the room. */
export const WINDOW = 8192;

const hann = new Float32Array(WINDOW).map((_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (WINDOW - 1)));

export function spectrum(samples: Float32Array): Float32Array {
  const n = WINDOW, re = new Float32Array(n), im = new Float32Array(n);
  for (let i = 0, j = 0; i < n; i++) {
    re[j] = (samples[i] ?? 0) * hann[i];
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j |= bit;
  }
  for (let len = 2; len <= n; len <<= 1) {
    const a = (-2 * Math.PI) / len, wr = Math.cos(a), wi = Math.sin(a);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = i; k < i + len / 2; k++) {
        const m = k + len / 2;
        const tr = re[m] * cr - im[m] * ci, ti = re[m] * ci + im[m] * cr;
        re[m] = re[k] - tr; im[m] = im[k] - ti;
        re[k] += tr; im[k] += ti;
        [cr, ci] = [cr * wr - ci * wi, cr * wi + ci * wr];
      }
    }
  }
  const mag = new Float32Array(n / 2);
  for (let i = 0; i < n / 2; i++) mag[i] = (Math.hypot(re[i], im[i]) * 4) / n;
  return mag;
}

const hz = (p: number) => 440 * 2 ** ((p - 69) / 12);

/** Height of a real peak within a third of a semitone of `f`, or 0. */
function peak(mag: Float32Array, rate: number, f: number) {
  const bin = rate / WINDOW;
  const lo = Math.max(1, Math.round((f * 0.981) / bin)), hi = Math.min(mag.length - 2, Math.round((f * 1.019) / bin));
  let best = 0;
  for (let i = lo; i <= hi; i++) if (mag[i] > best && mag[i] >= mag[i - 1] && mag[i] >= mag[i + 1]) best = mag[i];
  return best;
}

/* A piano key also rings an octave, a twelfth and two octaves above itself. When
   the lower note is loud, the upper one only counts if it is louder than its
   overtone would be. Ratios measured on the app's piano samples. */
const OVERTONES = [12, 19, 24];
const needed = (gap: number, root: number) => (gap > 12 ? 0.35 : root <= 67 ? 1 : root <= 74 ? 0.5 : 0.25);

export type Heard = { pitch: number; wrong: boolean };

export class Ear {
  private held = new Map<number, { gone: number; at: number }>();
  private levels: number[] = [];
  private onset = -1e9;
  private before = new Map<number, number>();
  private before2 = new Map<number, number>();
  private answered = true;
  /** What was being asked for when the last strike landed, once it has counted for something. */
  private asked = new Set<number>();
  private spent = false;
  /** Notes that just counted: hearing one again is its tail, not a wrong note. */
  private recent = new Map<number, number>();
  private last: Float32Array | null = null;
  /** Strikes on which a note looked like a mere overtone, so nobody gets stuck. */
  private doubted = new Map<number, number[]>();
  constructor(private rate: number) {}

  /** One look at the last WINDOW samples. `now` in ms; `expected` are MIDI pitches. */
  hear(samples: Float32Array, now: number, expected: number[]): Heard[] {
    let sum = 0;
    for (let i = WINDOW - 1024; i < WINDOW; i++) sum += samples[i] * samples[i];
    const level = Math.sqrt(sum / 1024);
    const quiet = this.levels.length ? Math.min(...this.levels) : 0;
    const mag = spectrum(samples);
    // A gentle note barely changes the loudness under louder ones, but its own pitch still leaps.
    const leapt = this.last !== null && expected.some((p) => {
      const a = peak(mag, this.rate, hz(p));
      return a > 0.004 && a > peak(this.last!, this.rate, hz(p)) * 1.8 + 0.003;
    });
    const struck = level > 0.008 && (level > quiet * 1.8 + 0.004 || leapt) && now - this.onset > 260;
    this.levels.push(level);
    if (this.levels.length > 5) this.levels.shift();
    if (struck) {
      this.onset = now;
      this.answered = false;
      this.spent = false;
      this.asked = new Set(expected);
      // What was already ringing, so a new strike can be told from an old one.
      const was = this.last ?? new Float32Array(mag.length);
      for (let p = 36; p <= 100; p++) {
        this.before.set(p, peak(was, this.rate, hz(p)));
        this.before2.set(p, peak(was, this.rate, hz(p) * 2));
      }
    }
    this.last = mag;
    if (level < 0.004) { this.held.clear(); return []; }

    const sample: number[] = [];
    for (let i = 8; i < 500; i += 3) sample.push(mag[i]);
    const floor = sample.sort((a, b) => a - b)[sample.length >> 1] + 1e-5;
    let top = 0;
    for (let i = 8; i < mag.length / 4; i++) top = Math.max(top, mag[i]);

    const sounding = (p: number) => {
      const a = peak(mag, this.rate, hz(p)), b = peak(mag, this.rate, hz(p) * 2);
      return (a > floor * 10 && a > top * 0.08) || (a > floor * 4 && b > floor * 10 && b > top * 0.15);
    };
    const risen = (p: number) => peak(mag, this.rate, hz(p)) > (this.before.get(p) ?? 0) * 1.35 + floor * 4;

    const overtone = (p: number) => {
      const a = peak(mag, this.rate, hz(p));
      return OVERTONES.some((gap) => {
        const r = peak(mag, this.rate, hz(p - gap));
        // Low notes can ring louder an octave up than where they are struck; their third overtone gives them away.
        const low = gap === 12 && p - gap < 60 && r > floor * 10 && peak(mag, this.rate, hz(p - gap) * 3) > a * 0.4;
        return low || (r > Math.max(top * 0.25, floor * 10) && a < r * needed(gap, p - gap));
      });
    };

    const out: Heard[] = [];
    for (const p of new Set(expected)) {
      const h = this.held.get(p);
      if (!sounding(p)) continue;
      const again = !!h && this.onset > h.at + 200 && now - this.onset < 280 && risen(p);
      if (h && !again) continue;
      if (h && now - h.at < 150) continue;
      // A note left ringing from before does not count; it has to be struck.
      if (now - this.onset > 400) continue;
      // One strike answers one step. Once it has counted, only the rest of that chord may follow from it.
      if (this.spent && !this.asked.has(p)) continue;
      // And it has to be new sound, not an earlier note or its overtones still ringing.
      if (!risen(p) && !(peak(mag, this.rate, hz(p) * 2) > (this.before2.get(p) ?? 0) * 1.35 + floor * 4)) continue;
      if (overtone(p)) {
        // Judge once the hammer noise has passed; after three separate strikes, believe it.
        const strikes = this.doubted.get(p) ?? [];
        if (now - this.onset > 250 && strikes[strikes.length - 1] !== this.onset) this.doubted.set(p, [...strikes, this.onset]);
        if ((this.doubted.get(p)?.length ?? 0) < 3) continue;
      }
      this.doubted.delete(p);
      this.held.set(p, { gone: 0, at: now });
      this.answered = this.spent = true;
      this.recent.set(p, now);
      out.push({ pitch: p, wrong: false });
    }
    for (const [p, h] of this.held) {
      h.gone = sounding(p) ? 0 : h.gone + 1;
      if (h.gone > 4) this.held.delete(p);
    }

    // Struck something, and none of the wanted notes turned up: name what did.
    if (!this.answered && expected.length && now - this.onset > 170 && now - this.onset < 320) {
      let best = 0, score = 0;
      for (let p = 40; p <= 98; p++) {
        const a = peak(mag, this.rate, hz(p));
        if (a < top * 0.15 || !risen(p)) continue;
        const s = a + peak(mag, this.rate, hz(p) * 2) / 2 + peak(mag, this.rate, hz(p) * 3) / 3;
        if (s > score) { score = s; best = p; }
      }
      // A loud overtone can beat its own root: walk down to the note that owns it.
      for (let down = true; down; ) {
        const root = [24, 19, 12].map((d) => best - d).find((p) => p >= 36 && peak(mag, this.rate, hz(p)) > Math.max(top * 0.15, floor * 10));
        down = root !== undefined;
        if (down) best = root!;
      }
      // The wrong octave: the wanted note is either missing, or only there as an overtone.
      const octave = expected.some((e) => e !== best && (best - e) % 12 === 0 && (best < e ? !sounding(e) || overtone(e) : !sounding(e)));
      // Otherwise octaves and fifths of a wanted note are usually its own overtones.
      const tail = [0, 12, 19, 24].some((d) => now - (this.recent.get(best - d) ?? -1e9) < 3000);
      if (best && !tail && score > floor * 30 && (octave || !expected.some((e) => [0, 7].includes(Math.abs(best - e) % 12)))) {
        this.answered = true;
        out.push({ pitch: best, wrong: true });
      }
    }
    return out;
  }
}
