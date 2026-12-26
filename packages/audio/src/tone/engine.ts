import * as Tone from "tone";
import type { EngineNote } from "../engine.ts";
import { hz } from "../harmony.ts";
import type { MusicSeed } from "../seed.ts";

/** The parts of a track's own bass synth that the engine is built from. */
export interface EnginePatch {
  /** Amplitude, and how the low-pass opens on each note, in seconds and octaves. */
  envelope: { attack: number; decay: number; sustain: number; release: number };
  filterEnvelope: { decay: number; octaves: number };
  /** Amount of the track's own distortion. */
  distortion: number;
}

/**
 * The instrument that plays an `EnginePart`: a sine on the root, a detuned saw and pulse through a ringing low-pass, two
 * notes on top, and a breath of air. It makes no sound but the notes it is given, and never glides between them.
 */
export class HarmonicEngine {
  private readonly nodes: Tone.ToneAudioNode[] = [];
  private readonly patch: EnginePatch;
  private readonly sub: Tone.Synth;
  private readonly saw: Tone.Synth<Tone.SynthOptions>;
  private readonly pulse: Tone.Synth<Tone.SynthOptions>;
  private readonly filter: Tone.Filter;
  private readonly drive: Tone.Distortion;
  private readonly top: readonly [Tone.Synth, Tone.Synth];
  private readonly band: Tone.Filter;
  private readonly air: Tone.NoiseSynth;

  /** `out` is the track's own bus, and `sends` lead to its own effects. */
  constructor(tune: MusicSeed, patch: EnginePatch, out: Tone.InputNode, sends: readonly Tone.InputNode[] = []) {
    const keep = <T extends Tone.ToneAudioNode>(n: T): T => {
      this.nodes.push(n);
      return n;
    };
    this.patch = patch;
    const { wide, grit } = tune.voice;
    const { envelope } = patch;
    this.sub = keep(new Tone.Synth({ oscillator: { type: "sine" }, envelope: { attack: 0.006, decay: 0.2, sustain: 0.8, release: 0.05 }, volume: -3 }).connect(out));

    // The sub has the bottom octave to itself.
    const floor = keep(new Tone.Filter(72, "highpass", -12).connect(out));
    for (const send of sends) floor.connect(send);
    this.drive = keep(new Tone.Distortion({ distortion: patch.distortion * (0.7 + 0.6 * grit), wet: 0.2, oversample: "2x" }).connect(floor));
    this.filter = keep(new Tone.Filter({ frequency: 200, type: "lowpass", rolloff: -24, Q: 1.5 }).connect(this.drive));
    const body = { ...envelope, sustain: Math.max(0.4, envelope.sustain) };
    this.saw = keep(new Tone.Synth({ oscillator: { type: "fatsawtooth", count: 3, spread: 12 + 24 * wide }, envelope: body, volume: -10 }).connect(this.filter));
    this.pulse = keep(new Tone.Synth({ oscillator: { type: "pulse", width: 0.3 }, envelope: body, volume: -14 }).connect(this.filter));

    const high = { attack: 0.004, decay: 0.12, sustain: 0.3, release: 0.09 };
    this.top = [keep(new Tone.Synth({ oscillator: { type: "triangle" }, envelope: high, volume: -17 }).connect(out)), keep(new Tone.Synth({ oscillator: { type: "sine" }, envelope: high, volume: -17 }).connect(out))];
    for (const t of this.top) for (const send of sends) t.connect(send);
    this.band = keep(new Tone.Filter({ frequency: 900, type: "bandpass", rolloff: -12, Q: 2 }).connect(out));
    this.air = keep(new Tone.NoiseSynth({ noise: { type: "pink" }, envelope: { attack: 0.004, decay: 0.09, sustain: 0.14, release: 0.05 }, volume: -15.5 }).connect(this.band));
  }

  /** `sixteenth` is in seconds. Every change is written on the clock for `time`, and none of them earlier. */
  play(n: EngineNote, time: number, sixteenth: number): void {
    const { filter, patch } = this;
    const gate = sixteenth * (n.length - 0.25);
    // Done before the next sixteenth, so a new note never finds the filter still moving.
    const fall = Math.min(patch.filterEnvelope.decay, sixteenth * 0.9);
    filter.frequency.setValueAtTime(Math.min(9000, n.cutoff * 2 ** (patch.filterEnvelope.octaves * (n.accent ? 0.6 : 0.4))), time);
    filter.frequency.exponentialRampToValueAtTime(n.cutoff, time + fall);
    filter.Q.setValueAtTime(n.q, time);
    this.drive.wet.setValueAtTime(n.drive, time);
    this.saw.triggerAttackRelease(hz(n.midi), gate, time, n.strength);
    this.pulse.triggerAttackRelease(hz(n.midi), gate, time, n.strength);
    if (n.sub !== null) this.sub.triggerAttackRelease(hz(n.sub), gate, time, n.strength);
    if (n.top) this.top.forEach((t, i) => t.triggerAttackRelease(hz(n.top!.midi[i]!), gate, time, n.top!.strength));
    this.band.frequency.setValueAtTime(n.air.hz, time);
    this.air.triggerAttackRelease(gate, time, n.air.strength);
  }

  dispose(): void {
    for (const n of this.nodes) n.dispose();
  }
}
