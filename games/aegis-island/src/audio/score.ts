import { LookaheadScheduler } from "@demos/audio/web";
import { clamp01 } from "@demos/core";
import { BIOMES, type BiomeId } from "../content/biomes.ts";

const BPM = 92;
const BEAT = 60 / BPM;
const STEP = BEAT / 4;
const hz = (m: number) => 440 * 2 ** ((m - 69) / 12);

/** Major, for an island at peace. The rest of the harmony lives with each biome. */
const WON: readonly (readonly number[])[] = [[50, 57, 62, 66], [55, 59, 62, 66], [47, 54, 62, 66], [57, 61, 64, 69]];
const RIFF = [0, 0, 12, 0, 0, 10, 0, 12, 0, 0, 12, 0, 13, 12, 10, 0];

export interface ScoreState {
  biome: BiomeId;
  heat: number;
  alert: number;
  won: boolean;
  night: number;
}

/** Generative score. A slow pad follows the biome; drums and bass fade in with combat, always on the same clock. */
export class Score {
  private readonly ctx: AudioContext;
  private readonly out: GainNode;
  private readonly duck: GainNode;
  private readonly calm: GainNode;
  private readonly fight: GainNode;
  private readonly noise: AudioBuffer;
  private next: number;
  private step = 0;
  private state: ScoreState = { biome: "coast", heat: 0, alert: 0, won: false, night: 0 };
  private heat = 0;
  private readonly scheduler: LookaheadScheduler;
  /** Drums and bass during fights. */
  drums = true;

  constructor(ctx: AudioContext, dest: AudioNode) {
    this.ctx = ctx;
    this.out = new GainNode(ctx, { gain: 0.5 });
    this.duck = new GainNode(ctx, { gain: 1 });
    this.calm = new GainNode(ctx, { gain: 0.5 });
    this.fight = new GainNode(ctx, { gain: 0 });
    const delay = new DelayNode(ctx, { delayTime: BEAT * 0.75, maxDelayTime: 2 });
    const back = new GainNode(ctx, { gain: 0.45 });
    const wet = new GainNode(ctx, { gain: 0.4 });
    this.calm.connect(this.out);
    this.calm.connect(delay).connect(back).connect(delay);
    delay.connect(wet).connect(this.out);
    this.fight.connect(this.out);
    this.out.connect(this.duck).connect(dest);
    this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.next = ctx.currentTime + 0.2;
    this.scheduler = new LookaheadScheduler(ctx, () => this.schedule());
    this.scheduler.start();
  }

  setLevel(k: number): void {
    this.out.gain.setTargetAtTime(k * 0.6, this.ctx.currentTime, 0.1);
  }

  /** Sidechain ducking multiplier (0.25..1.0) driven by foreground engine/impact energy. */
  setDuck(gain: number, timeConstant = 0.28): void {
    this.duck.gain.setTargetAtTime(clamp01(gain), this.ctx.currentTime, timeConstant);
  }

  update(s: ScoreState): void {
    this.state = s;
    const t = this.ctx.currentTime;
    this.heat += (s.heat - this.heat) * (s.heat > this.heat ? 0.03 : 0.004);
    this.fight.gain.setTargetAtTime(this.drums ? clamp01(this.heat * 1.25) * 0.85 : 0, t, 0.3);
    this.calm.gain.setTargetAtTime(0.55 - this.heat * 0.25, t, 0.6);
    this.schedule();
  }

  dispose(): void {
    this.scheduler.stop();
  }

  /** Fills the lookahead window from the audio clock so a hitch in the render loop does not gap the score. */
  private schedule(): void {
    const t = this.ctx.currentTime;
    // After a background tab wakes up, skip ahead instead of playing the backlog at once.
    if (this.next < t - 0.3) this.next = t + 0.05;
    if (this.next < t + 0.02) this.next = t + 0.02;
    while (this.next < t + 0.18) {
      this.play(this.step, this.next);
      this.step = (this.step + 1) % 256;
      this.next += STEP;
    }
  }

  private play(step: number, t: number): void {
    const bar = Math.floor(step / 16);
    const set = this.state.won ? WON : BIOMES[this.state.biome].sound.chords;
    const chord = set[Math.floor(bar / 2) % set.length]!;
    const s = step % 16;
    if (step % 32 === 0) for (const [i, m] of chord.entries()) this.pad(m, t, BEAT * 8, i === 0 ? 0.13 : 0.075);
    if ([0, 6, 11].includes(step % 24) && Math.random() < 0.55) this.bell(chord[1 + Math.floor(Math.random() * 3)]! + 12, t, 0.05);
    if (this.state.alert > 0.15 && s === 0 && this.heat < 0.2) this.thud(t, 0.22 * this.state.alert);
    if (this.heat < 0.04) return;
    const root = chord[0]! >= 48 ? chord[0]! - 12 : chord[0]!;
    if (s % 8 === 0 || (s === 11 && bar % 2)) this.thud(t, 0.95);
    if (s % 8 === 4) this.snare(t, 0.36);
    if (s % 2 === 0 || this.heat > 0.7) this.hat(t, s % 4 === 2 ? 0.12 : 0.06);
    this.bass(root + RIFF[s]!, t, 0.2);
    if (this.heat > 0.6 && [3, 6, 14].includes(s)) this.stab(chord, t, 0.045);
  }

  private env(t: number, attack: number, hold: number, release: number, peak: number, to: AudioNode): GainNode {
    const g = new GainNode(this.ctx, { gain: 0 });
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak, t + attack);
    g.gain.setTargetAtTime(0, t + attack + hold, release);
    g.connect(to);
    return g;
  }

  private osc(type: OscillatorType, f: number, t: number, end: number, to: AudioNode, detune = 0): OscillatorNode {
    const o = new OscillatorNode(this.ctx, { type, frequency: f, detune });
    o.connect(to);
    o.start(t);
    o.stop(end);
    return o;
  }

  private pad(m: number, t: number, len: number, gain: number): void {
    const g = this.env(t, len * 0.35, len * 0.35, len * 0.16, gain, this.calm);
    const lp = new BiquadFilterNode(this.ctx, { type: "lowpass", frequency: 340, Q: 0.7 });
    lp.frequency.setValueAtTime(280, t);
    lp.frequency.linearRampToValueAtTime(900 - this.state.night * 350, t + len * 0.5);
    lp.frequency.linearRampToValueAtTime(260, t + len * 1.2);
    lp.connect(g);
    const o = this.osc("sawtooth", hz(m), t, t + len * 1.7, lp, -7);
    this.osc("sawtooth", hz(m), t, t + len * 1.7, lp, 7);
    o.onended = () => g.disconnect();
  }

  private bell(m: number, t: number, gain: number): void {
    const g = this.env(t, 0.005, 0, 0.5, gain, this.calm);
    this.osc("sine", hz(m), t, t + 3, g).onended = () => g.disconnect();
    const over = new GainNode(this.ctx, { gain: 0.18 });
    over.connect(g);
    this.osc("sine", hz(m) * 2.76, t, t + 3, over);
  }

  private thud(t: number, gain: number): void {
    const g = this.env(t, 0.002, 0.02, 0.09, gain, this.fight.gain.value > 0.02 ? this.fight : this.calm);
    const o = this.osc("sine", 130, t, t + 0.6, g);
    o.frequency.setValueAtTime(130, t);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.09);
    o.onended = () => g.disconnect();
  }

  private hiss(t: number, type: BiquadFilterType, f: number, release: number, gain: number): void {
    const g = this.env(t, 0.001, 0, release, gain, this.fight);
    const flt = new BiquadFilterNode(this.ctx, { type, frequency: f });
    const n = new AudioBufferSourceNode(this.ctx, { buffer: this.noise });
    n.connect(flt).connect(g);
    n.start(t, Math.random() * 0.5, release * 8);
    n.onended = () => g.disconnect();
  }

  private snare(t: number, gain: number): void {
    this.hiss(t, "bandpass", 1700, 0.06, gain);
    const g = this.env(t, 0.001, 0, 0.04, gain * 0.8, this.fight);
    this.osc("triangle", 185, t, t + 0.3, g).onended = () => g.disconnect();
  }

  private hat(t: number, gain: number): void {
    this.hiss(t, "highpass", 7500, 0.018, gain);
  }

  private bass(m: number, t: number, gain: number): void {
    const g = this.env(t, 0.004, STEP * 0.5, 0.04, gain, this.fight);
    const lp = new BiquadFilterNode(this.ctx, { type: "lowpass", frequency: 300, Q: 6 });
    lp.frequency.setValueAtTime(500 + this.heat * 1100, t);
    lp.frequency.exponentialRampToValueAtTime(160, t + 0.14);
    lp.connect(g);
    this.osc("sawtooth", hz(m), t, t + 0.4, lp).onended = () => g.disconnect();
  }

  private stab(chord: readonly number[], t: number, gain: number): void {
    const g = this.env(t, 0.003, 0.05, 0.06, gain, this.fight);
    const lp = new BiquadFilterNode(this.ctx, { type: "lowpass", frequency: 2200, Q: 2 });
    lp.connect(g);
    for (const m of chord.slice(1)) this.osc("sawtooth", hz(m + 12), t, t + 0.5, lp).onended = () => g.disconnect();
  }
}
