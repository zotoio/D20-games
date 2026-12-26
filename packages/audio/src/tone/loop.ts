import * as Tone from "tone";
import { hz } from "../harmony.ts";
import type { StepGroove } from "../session.ts";

/** Plays the player's loop back, under the band: a soft drum for the drops, and a pluck for the rest. */
export class LoopVoice {
  private readonly bus: Tone.Gain;
  private readonly pluck: Tone.PolySynth<Tone.FMSynth>;
  private readonly thud: Tone.MembraneSynth;

  constructor(out: Tone.InputNode, echo?: Tone.InputNode) {
    this.bus = new Tone.Gain(1).connect(out);
    this.pluck = new Tone.PolySynth({
      voice: Tone.FMSynth,
      maxPolyphony: 8,
      options: { harmonicity: 2, modulationIndex: 3, envelope: { attack: 0.002, decay: 0.14, sustain: 0.04, release: 0.18 }, modulationEnvelope: { attack: 0.002, decay: 0.08, sustain: 0, release: 0.1 } },
    }).connect(this.bus);
    this.pluck.volume.value = -19;
    if (echo) this.pluck.connect(echo);
    this.thud = new Tone.MembraneSynth({ pitchDecay: 0.03, octaves: 2.5, envelope: { attack: 0.001, decay: 0.18, sustain: 0, release: 0.05 }, volume: -15 }).connect(this.bus);
  }

  play(loop: NonNullable<StepGroove["loop"]>, time: number, beat: number): void {
    const f = hz(loop.midi);
    if (loop.action === "brake") this.thud.triggerAttackRelease(f, beat * 0.2, time, loop.strength);
    else this.pluck.triggerAttackRelease(f, beat * (loop.action === "accel" ? 0.28 : 0.14), time, 0.35 + 0.6 * loop.strength);
  }

  dispose(): void {
    for (const n of [this.pluck, this.thud, this.bus]) n.dispose();
  }
}
