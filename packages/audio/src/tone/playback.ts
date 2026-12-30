import * as Tone from "tone";

let armed = false;

/**
 * Point Tone at a playback-latency context with a 120 ms lookahead.
 * Call before the first instrument is built, and before Tone.start().
 */
export function configureTonePlayback(): void {
  if (armed) {
    Tone.getContext().lookAhead = 0.12;
    return;
  }
  armed = true;
  try {
    Tone.setContext(
      new Tone.Context({
        latencyHint: "playback",
        lookAhead: 0.12,
        updateInterval: 0.05,
      }),
      true,
    );
  } catch {
    armed = false;
  }
}

if (typeof AudioContext !== "undefined" || typeof (globalThis as { webkitAudioContext?: unknown }).webkitAudioContext !== "undefined") {
  configureTonePlayback();
}
