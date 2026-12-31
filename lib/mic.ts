import { Ear, WINDOW } from "./detect";

/* Reads the microphone about thirty times a second. Audio never leaves the page. */
export async function listenMic(ctx: AudioContext, expected: () => number[], onNote: (pitch: number, at: number) => void, onLevel?: (level: number) => void) {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
  // Not awaited: an iPhone can leave this pending until the next tap.
  void ctx.resume().catch(() => {});
  const source = ctx.createMediaStreamSource(stream);
  const analyser = ctx.createAnalyser();
  analyser.fftSize = WINDOW;
  source.connect(analyser);
  const ear = new Ear(ctx.sampleRate);
  const buffer = new Float32Array(WINDOW);
  let mutedUntil = 0;
  const timer = setInterval(() => {
    analyser.getFloatTimeDomainData(buffer);
    const now = performance.now();
    let sum = 0;
    for (let i = WINDOW - 1024; i < WINDOW; i++) sum += buffer[i] * buffer[i];
    onLevel?.(Math.sqrt(sum / 1024));
    // The window trails the key press; date the note from when it was struck.
    for (const h of ear.hear(buffer, now, expected())) if (now > mutedUntil) onNote(h.pitch, now - 90);
  }, 33);
  return {
    /** Stop listening to ourselves after the app makes a sound. */
    mute(ms: number) { mutedUntil = performance.now() + ms; },
    /** False once a tab switch or a phone call has cut the line. */
    alive: () => ctx.state === "running" && stream.getTracks().every((t) => t.readyState === "live" && !t.muted),
    stop() { clearInterval(timer); source.disconnect(); stream.getTracks().forEach((t) => t.stop()); },
  };
}
export type Mic = Awaited<ReturnType<typeof listenMic>>;
