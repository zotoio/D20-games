import * as Tone from "tone";
import { hz } from "../harmony.ts";
import type { MusicSeed } from "../seed.ts";
import type { StepGroove } from "../session.ts";

/** The wind-up and the ultra-bass. `low` gets the bass and `out` the rest. */
export class DropRig {
  private readonly nodes: Tone.ToneAudioNode[] = [];
  private readonly rise: { band: Tone.Filter; hiss: Tone.Gain; tone: Tone.FatOscillator; song: Tone.Gain };
  private readonly boom: Tone.MembraneSynth;
  private readonly crash: Tone.NoiseSynth;
  private readonly sub: Tone.Synth;
  private readonly growl: Tone.MonoSynth;
  private latest = 0;

  constructor(tune: MusicSeed, low: Tone.InputNode, out: Tone.InputNode) {
    const keep = <T extends Tone.ToneAudioNode>(n: T): T => {
      this.nodes.push(n);
      return n;
    };
    const { grit, wide } = tune.voice;
    const hiss = keep(new Tone.Gain(0).connect(out));
    const band = keep(new Tone.Filter({ frequency: 400, type: "bandpass", rolloff: -12, Q: 3 }).connect(hiss));
    keep(new Tone.Noise({ type: "white", volume: -10 }).connect(band).start());
    const song = keep(new Tone.Gain(0).connect(out));
    const soft = keep(new Tone.Filter(2600, "lowpass", -12).connect(song));
    const tone = keep(new Tone.FatOscillator({ type: "sawtooth", count: 3, spread: 14 + 20 * wide, volume: -12 }).connect(soft).start());
    this.rise = { band, hiss, tone, song };

    // Saturation gives the lowest notes overtones, so a small speaker can hear them too.
    const fat = keep(new Tone.Distortion({ distortion: 0.25 + 0.35 * grit, wet: 0.45, oversample: "2x" }).connect(low));
    this.boom = keep(new Tone.MembraneSynth({ pitchDecay: 0.09, octaves: 3, envelope: { attack: 0.001, decay: 1.5, sustain: 0, release: 0.2 }, volume: -9 }).connect(fat));
    this.sub = keep(new Tone.Synth({ oscillator: { type: "sine" }, envelope: { attack: 0.006, decay: 0.3, sustain: 0.85, release: 0.08 }, volume: -6 }).connect(fat));
    this.growl = keep(
      new Tone.MonoSynth({
        oscillator: { type: "sawtooth" },
        filter: { type: "lowpass", rolloff: -24, Q: 2 + 3 * grit },
        envelope: { attack: 0.005, decay: 0.25, sustain: 0.5, release: 0.08 },
        filterEnvelope: { attack: 0.004, decay: 0.28, sustain: 0.2, release: 0.1, baseFrequency: 110, octaves: 2.6 },
        volume: -13,
      }).connect(fat),
    );
    const splash = keep(new Tone.Filter(5200, "highpass", -12).connect(out));
    this.crash = keep(new Tone.NoiseSynth({ noise: { type: "white" }, envelope: { attack: 0.002, decay: 1.1, sustain: 0 }, volume: -15 }).connect(splash));
  }

  /** Follows the build. `root` is a MIDI number: the riser climbs two octaves from it. */
  wind(build: number, root: number): void {
    const { band, hiss, tone, song } = this.rise;
    band.frequency.rampTo(350 * 2 ** (build * 4.2), 0.15);
    band.Q.rampTo(1.5 + build * 5, 0.2);
    hiss.gain.rampTo(0.3 * Math.max(0, build - 0.25) ** 1.5, build > 0 ? 0.2 : 0.03);
    tone.frequency.rampTo(hz(root + 24 * build), 0.15);
    song.gain.rampTo(0.32 * Math.max(0, build - 0.35) ** 1.4, build > 0 ? 0.2 : 0.03);
  }

  /** The moment it breaks. `midi` is the lowest note. */
  hit(time: number, midi: number, strength: number): void {
    if (time <= this.latest) return;
    this.latest = time;
    this.boom.triggerAttackRelease(hz(midi), 1.1, time, strength);
    this.crash.triggerAttackRelease(0.6, time, 0.4 + 0.5 * strength);
  }

  /** The bass line of a drop, in octaves. */
  play(s: NonNullable<StepGroove["sub"]>, time: number, beat: number): void {
    const length = beat * (s.long ? 1.4 : 0.8);
    this.sub.triggerAttackRelease(hz(s.midi), length, time, s.strength);
    this.growl.triggerAttackRelease(hz(s.midi + s.octave), length * 0.8, time, s.strength);
  }

  dispose(): void {
    for (const n of this.nodes) n.dispose();
  }
}
