import { damp, SeededRng } from "@demos/core";

/** What the music needs to know. */
export interface Mood {
  /** 0 calm to 1 being shot at. */
  threat: number;
  /** Semitones above A for the place. Each world sits on its own note. */
  root: number;
  /** 0 bright to 1 dark: which chords the place gets. */
  dark: number;
  /** Under cryosleep, or in a menu, only the pad is left. */
  hushed: boolean;
}

/** Chords as semitones over the root, from open to uneasy. */
const OPEN = [[0, 7, 12, 16], [5, 12, 16, 21], [-3, 4, 12, 19], [-5, 7, 11, 14]] as const;
const UNEASY = [[0, 7, 12, 15], [-4, 3, 8, 15], [-2, 5, 10, 14], [-5, 2, 7, 13]] as const;
const SCALE = [0, 2, 3, 7, 10] as const;
const hz = (semitones: number) => 110 * 2 ** (semitones / 12);

/** A slow pad that wanders between chords, stray high notes, and a pulse that only arrives with trouble. */
export class Score {
  private readonly ctx: AudioContext;
  private readonly pad: GainNode;
  private readonly soft: BiquadFilterNode;
  private readonly voices: { osc: OscillatorNode[]; gain: GainNode }[];
  private readonly pulse: GainNode;
  private readonly bells: GainNode;
  private readonly echo: DelayNode;
  private readonly rng = new SeededRng(4711);
  private chord = 0;
  private change = 0;
  private bell = 6;
  private beat = 0;
  private threat = 0;
  private root = 0;

  constructor(ctx: AudioContext, out: AudioNode) {
    this.ctx = ctx;
    this.soft = new BiquadFilterNode(ctx, { type: "lowpass", frequency: 700, Q: 0.4 });
    this.pad = new GainNode(ctx, { gain: 0 });
    this.soft.connect(this.pad).connect(out);
    this.pulse = new GainNode(ctx, { gain: 0.9 });
    this.pulse.connect(out);
    this.bells = new GainNode(ctx, { gain: 0.5 });
    this.echo = new DelayNode(ctx, { maxDelayTime: 2, delayTime: 0.62 });
    const back = new GainNode(ctx, { gain: 0.46 });
    this.bells.connect(out);
    this.bells.connect(this.echo).connect(back).connect(this.echo);
    back.connect(out);
    this.voices = [0, 1, 2, 3].map((i) => {
      const gain = new GainNode(ctx, { gain: i === 0 ? 0.3 : 0.16 });
      gain.connect(this.soft);
      const osc = [-5, 6].map((detune) => {
        const o = new OscillatorNode(ctx, { type: i === 0 ? "triangle" : "sawtooth", detune, frequency: 110 });
        o.connect(gain);
        o.start();
        return o;
      });
      return { osc, gain };
    });
  }

  update(dt: number, mood: Mood): void {
    const { ctx } = this;
    const now = ctx.currentTime;
    this.threat = damp(this.threat, mood.threat, mood.threat > this.threat ? 1.4 : 0.3, dt);
    this.pad.gain.setTargetAtTime(mood.hushed ? 0.1 : 0.15 + this.threat * 0.05, now, 1.5);
    this.soft.frequency.setTargetAtTime(mood.hushed ? 320 : 480 + this.threat * 900 + 160 * Math.sin(now * 0.11), now, 0.8);
    this.change -= dt;
    if (this.change <= 0 || mood.root !== this.root) {
      this.root = mood.root;
      this.change = this.rng.range(11, 17) * (this.threat > 0.4 ? 0.45 : 1);
      this.chord = (this.chord + this.rng.int(1, 3)) % 4;
      const notes = (this.threat > 0.35 || mood.dark > 0.5 ? UNEASY : OPEN)[this.chord]!;
      this.voices.forEach((v, i) => {
        const f = hz(mood.root + notes[i]! - (i === 0 ? 12 : 0));
        for (const o of v.osc) o.frequency.setTargetAtTime(f, now, 1.1 + i * 0.4);
      });
    }
    this.bell -= dt;
    if (this.bell <= 0) {
      this.bell = this.rng.range(3.5, 11);
      if (this.threat < 0.3 && !mood.hushed) this.note(hz(mood.root + 24 + this.rng.pick(SCALE) + (this.rng.chance(0.3) ? 12 : 0)), now, 0.09, 1.7);
    }
    if (this.threat > 0.12) {
      const gap = 0.42 - this.threat * 0.12;
      if (this.beat < now) this.beat = now + 0.05;
      while (this.beat < now + 0.25) {
        const step = Math.round(this.beat / gap) % 8;
        this.thump(hz(mood.root - 12 + (step === 6 ? 3 : step === 3 ? -2 : 0)), this.beat, this.threat * (step % 4 === 0 ? 0.5 : 0.28));
        this.beat += gap;
      }
    }
  }

  private note(f: number, at: number, gain: number, seconds: number): void {
    const g = new GainNode(this.ctx, { gain: 0 });
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(gain, at + 0.03);
    g.gain.exponentialRampToValueAtTime(0.0004, at + seconds);
    const o = new OscillatorNode(this.ctx, { type: "sine", frequency: f });
    o.connect(g).connect(this.bells);
    o.start(at);
    o.stop(at + seconds + 0.05);
    o.onended = () => g.disconnect();
  }

  private thump(f: number, at: number, gain: number): void {
    const g = new GainNode(this.ctx, { gain: 0 });
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(Math.max(0.001, gain), at + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0004, at + 0.3);
    const o = new OscillatorNode(this.ctx, { type: "triangle", frequency: f });
    o.frequency.setValueAtTime(f * 1.6, at);
    o.frequency.exponentialRampToValueAtTime(f, at + 0.05);
    o.connect(g).connect(this.pulse);
    o.start(at);
    o.stop(at + 0.34);
    o.onended = () => g.disconnect();
  }

  dispose(): void {
    for (const v of this.voices) for (const o of v.osc) o.stop();
    for (const n of [this.pad, this.pulse, this.bells, this.echo]) n.disconnect();
  }
}
