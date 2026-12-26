import { clamp01 } from "@demos/core";
import * as Tone from "tone";
import { hz } from "../harmony.ts";
import type { StepGroove } from "../session.ts";

/** Plays the player's loop back inside the band with a distinct musical voice per action family. */
export class LoopVoice {
  private readonly nodes: Tone.ToneAudioNode[] = [];
  private readonly bus: Tone.Gain;
  private readonly drive: Tone.MonoSynth;
  private readonly thud: Tone.MembraneSynth;
  private readonly shoot: Tone.PolySynth<Tone.FMSynth>;
  private readonly impact: Tone.PolySynth<Tone.FMSynth>;
  private readonly chime: Tone.PolySynth<Tone.Synth>;

  constructor(out: Tone.InputNode, echo?: Tone.InputNode) {
    const keep = <T extends Tone.ToneAudioNode>(n: T): T => {
      this.nodes.push(n);
      return n;
    };
    this.bus = keep(new Tone.Gain(1).connect(out));
    this.drive = keep(
      new Tone.MonoSynth({
        oscillator: { type: "sawtooth" },
        filter: { type: "lowpass", rolloff: -24, Q: 3.5 },
        envelope: { attack: 0.004, decay: 0.16, sustain: 0.25, release: 0.08 },
        filterEnvelope: { attack: 0.004, decay: 0.14, sustain: 0.1, release: 0.06, baseFrequency: 240, octaves: 2.4 },
        volume: -5,
      }).connect(this.bus),
    );
    this.thud = keep(new Tone.MembraneSynth({ pitchDecay: 0.03, octaves: 2.5, envelope: { attack: 0.001, decay: 0.18, sustain: 0, release: 0.05 }, volume: -5 }).connect(this.bus));
    this.shoot = keep(
      new Tone.PolySynth({
        voice: Tone.FMSynth,
        maxPolyphony: 6,
        options: {
          harmonicity: 1.5,
          modulationIndex: 4.5,
          envelope: { attack: 0.002, decay: 0.13, sustain: 0.04, release: 0.14 },
          modulationEnvelope: { attack: 0.002, decay: 0.07, sustain: 0, release: 0.08 },
        },
      }).connect(this.bus),
    );
    this.shoot.volume.value = -5;
    this.impact = keep(
      new Tone.PolySynth({
        voice: Tone.FMSynth,
        maxPolyphony: 6,
        options: {
          harmonicity: 3.01,
          modulationIndex: 7.5,
          envelope: { attack: 0.001, decay: 0.11, sustain: 0.02, release: 0.12 },
          modulationEnvelope: { attack: 0.001, decay: 0.06, sustain: 0, release: 0.06 },
        },
      }).connect(this.bus),
    );
    this.impact.volume.value = -4;
    this.chime = keep(
      new Tone.PolySynth({
        voice: Tone.Synth,
        maxPolyphony: 6,
        options: {
          oscillator: { type: "triangle8" },
          envelope: { attack: 0.002, decay: 0.18, sustain: 0.05, release: 0.22 },
        },
      }).connect(this.bus),
    );
    this.chime.volume.value = -5;
    if (echo) {
      this.shoot.connect(echo);
      this.impact.connect(echo);
      this.chime.connect(echo);
    }
  }

  play(loop: NonNullable<StepGroove["loop"]>, time: number, beat: number): void {
    const f = hz(loop.midi);
    const vel = 0.5 + 0.5 * clamp01(loop.strength);
    switch (loop.action) {
      case "accel":
        this.drive.triggerAttackRelease(f, beat * 0.26, time, vel);
        break;
      case "brake":
        this.thud.triggerAttackRelease(f, beat * 0.2, time, vel);
        break;
      case "hit":
        this.impact.triggerAttackRelease(f, beat * 0.14, time, vel);
        break;
      case "pickup":
      case "shatter":
      case "warp":
        this.chime.triggerAttackRelease(f, beat * 0.18, time, vel);
        break;
      case "boost":
        this.shoot.triggerAttackRelease(f, beat * 0.22, time, vel);
        break;
      default:
        this.shoot.triggerAttackRelease(f, beat * 0.14, time, vel);
        break;
    }
  }

  dispose(): void {
    for (const n of this.nodes) n.dispose();
  }
}
