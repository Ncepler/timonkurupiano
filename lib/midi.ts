export type KeyEvent = { on: boolean; pitch: number; at: number };

/** Web MIDI where it exists (not Safari, not iPhone). Returns an unsubscribe. */
export async function listenMidi(onKey: (e: KeyEvent) => void, onDevices: (names: string[]) => void) {
  if (!navigator.requestMIDIAccess) return null;
  const access = await navigator.requestMIDIAccess();
  const handle = (e: MIDIMessageEvent) => {
    if (!e.data || e.data.length < 3) return;
    const [status, pitch, velocity] = e.data;
    const type = status & 0xf0;
    if (type === 0x90 && velocity > 0) onKey({ on: true, pitch, at: e.timeStamp });
    else if (type === 0x80 || (type === 0x90 && velocity === 0)) onKey({ on: false, pitch, at: e.timeStamp });
  };
  const bind = () => {
    const names: string[] = [];
    access.inputs.forEach((input) => {
      if (input.state === "connected") { input.onmidimessage = handle; names.push(input.name ?? "MIDI keyboard"); }
    });
    onDevices(names);
  };
  access.onstatechange = bind;
  bind();
  return () => { access.onstatechange = null; access.inputs.forEach((i) => { i.onmidimessage = null; }); };
}
