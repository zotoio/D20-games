import { configureTonePlayback } from "@demos/audio/tone";
import * as Tone from "tone";

export { Foley } from "./foley.ts";
export { Music } from "./music.ts";
export { configureTonePlayback } from "@demos/audio/tone";

/** Samples up to here pass untouched, and nothing leaves louder than the two together. */
const KNEE = 0.75;
const ROUND = 0.22;

/** The mixing desk. The analyser listens before the volume knob, so the world still dances when the sound is off. */
export class Desk {
  readonly input: Tone.Gain;
  private readonly glue: Tone.Compressor;
  private readonly ear: Tone.Analyser;
  private readonly knob: Tone.Gain;
  private readonly stop: Tone.Limiter;
  private readonly edge: Tone.WaveShaper;

  constructor() {
    configureTonePlayback();
    this.input = new Tone.Gain(1);
    this.glue = new Tone.Compressor({ threshold: -16, ratio: 3, attack: 0.008, release: 0.18 });
    this.ear = new Tone.Analyser({ type: "fft", size: 1024, smoothing: 0.55 });
    this.knob = new Tone.Gain(0);
    this.stop = new Tone.Limiter(-1.5);
    // The limiter needs a few milliseconds to act. What gets past it is rounded off here instead of cracking.
    this.edge = new Tone.WaveShaper((x) => (Math.abs(x) < KNEE ? x : Math.sign(x) * (KNEE + ROUND * Math.tanh((Math.abs(x) - KNEE) / ROUND))), 4096).toDestination();
    this.input.connect(this.glue);
    this.glue.connect(this.ear);
    this.glue.chain(this.knob, this.stop, this.edge);
  }

  get running(): boolean {
    return Tone.getContext().state === "running";
  }
  /** The moment being heard, on the audio clock. */
  get now(): number {
    return Tone.immediate();
  }
  get rate(): number {
    return Tone.getContext().sampleRate;
  }

  async resume(): Promise<void> {
    await Tone.start();
    const raw = Tone.getContext().rawContext;
    if (raw.state !== "running" && "resume" in raw && typeof raw.resume === "function") await raw.resume();
  }

  level(volume: number, muted: boolean): void {
    this.knob.gain.rampTo(muted ? 0 : volume ** 1.6, 0.06);
  }

  /** Loudness of each slice of the spectrum, dB. */
  spectrum(): Float32Array {
    return this.ear.getValue() as Float32Array;
  }

  dispose(): void {
    for (const n of [this.input, this.glue, this.ear, this.knob, this.stop, this.edge]) n.dispose();
  }
}
