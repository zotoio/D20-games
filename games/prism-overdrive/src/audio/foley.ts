import { hz, liftOf, MusicalActionBus, type MusicSeed } from "@demos/audio";
import * as Tone from "tone";
import { ACTS, type SoundId } from "../content/acts.ts";

interface Voice {
  /** Hertz at the start and the end. */
  from: number;
  to?: number;
  wave?: OscillatorType;
  gain: number;
  /** Seconds. */
  at?: number;
  attack?: number;
  length: number;
}
interface Hiss {
  from: number;
  to: number;
  q?: number;
  type?: BiquadFilterType;
  gain: number;
  at?: number;
  attack?: number;
  length: number;
}
interface Sound {
  tones?: readonly Voice[];
  hiss?: readonly Hiss[];
  /** Least seconds between two of them. */
  gap?: number;
}

const chime = (notes: readonly number[], every: number, gain: number, length: number, wave: OscillatorType = "sine"): Voice[] =>
  notes.flatMap((n, i) => [
    { from: n, gain, at: i * every, length, wave },
    { from: n * 2.76, gain: gain * 0.22, at: i * every, length: length * 0.45 },
  ]);

/** Falls or climbs from one note to another. */
const slide = (from: number, to: number, gain: number, length: number, wave: OscillatorType = "sine"): Voice => ({ from, to, gain, length, wave });
/** Glass is not quite in tune with itself. A little of that on top of true notes sounds broken and still fits. */
const glass = (notes: readonly number[], every: number, gain: number, length: number): Voice[] =>
  notes.flatMap((n, i) => [
    { from: n, gain, at: i * every, length: length + (i % 3) * 0.15 },
    { from: n * 2.41, gain: gain * 0.35, at: i * every, length: length * 0.4 },
  ]);

/** What each one-off sound is made of. `n` are the notes that `content/acts.ts` gives it, already tuned to the chord, in hertz. */
const SOUNDS = {
  drop: () => ({ hiss: [{ from: 6000, to: 300, q: 1.4, gain: 0.3, length: 0.9 }], gap: 0.5 }),
  count: (n) => ({ tones: [{ from: n[0]!, gain: 0.3, length: 0.28, wave: "triangle" }, { from: n[1]!, gain: 0.1, length: 0.18 }] }),
  go: (n) => ({ tones: [{ from: n[0]!, gain: 0.3, length: 0.8, wave: "triangle" }, { from: n[1]!, gain: 0.16, length: 0.7 }, slide(n[0]! / 4, n[0]! / 8, 0.4, 0.6)], hiss: [{ from: 900, to: 6000, gain: 0.16, attack: 0.05, length: 0.6 }] }),
  accel: (n) => ({ tones: [slide(n[0]! * 0.75, n[0]!, 0.58, 0.26, "sawtooth"), slide(n[0]! / 2, n[0]! * 0.75, 0.62, 0.28, "sine"), { from: n[1]!, gain: 0.3, length: 0.22, wave: "triangle" }], hiss: [{ from: 450, to: 2600, q: 1.8, gain: 0.32, attack: 0.02, length: 0.24 }], gap: 0.12 }),
  brake: (n) => ({ tones: [slide(n[0]!, n[1]! / 2, 0.62, 0.2, "triangle"), slide(n[0]!, n[1]! / 2, 0.38, 0.18, "sawtooth")], hiss: [{ from: 2800, to: 420, q: 2, gain: 0.34, attack: 0.01, length: 0.22 }], gap: 0.12 }),
  tier: (n) => ({ tones: chime(n, 0.05, 0.16, 0.45) }),
  boost: (n) => ({ tones: [slide(n[0]!, n[1]! / 2, 0.5, 0.5), { from: n[1]!, gain: 0.16, length: 0.35, wave: "sawtooth" }], hiss: [{ from: 400, to: 5200, q: 1.2, gain: 0.36, attack: 0.03, length: 0.55 }] }),
  pad: (n) => ({ tones: [slide(n[0]!, n[1]!, 0.56, 0.28, "sawtooth"), slide(n[0]! / 2, n[0]!, 0.48, 0.26, "triangle")], hiss: [{ from: 1000, to: 7500, gain: 0.38, length: 0.32 }] }),
  overdrive: (n) => ({ tones: [slide(n[0]!, n[0]! / 8, 0.7, 1.3), ...chime(n, 0.045, 0.14, 0.9, "triangle")], hiss: [{ from: 200, to: 9000, q: 2.2, gain: 0.45, attack: 0.12, length: 1.1 }] }),
  ring: (n) => ({ tones: chime(n, 0.055, 0.24, 1.1), hiss: [{ from: 7000, to: 600, q: 3, gain: 0.24, attack: 0.02, length: 0.7 }], gap: 0.3 }),
  crystal: (n) => ({ tones: [...glass(n, 0.022, 0.26, 0.38), { from: n[0]! / 2, gain: 0.28, length: 0.28, wave: "triangle" }], hiss: [{ from: 5500, to: 10500, type: "highpass", gain: 0.24, length: 0.15 }], gap: 0.04 }),
  barrier: (n) => ({ tones: [slide(n[0]! / 4, n[0]! / 16, 0.7, 0.42), ...glass(n, 0.022, 0.14, 0.5)], hiss: [{ from: 3000, to: 8000, type: "highpass", gain: 0.4, length: 0.42 }, { from: 900, to: 300, gain: 0.35, length: 0.2 }] }),
  pillar: (n) => ({ tones: [slide(n[0]!, n[0]! / 2, 0.35, 0.18, "triangle"), ...glass(n, 0.012, 0.22, 0.4)], hiss: [{ from: 3200, to: 700, q: 1, gain: 0.28, length: 0.3 }], gap: 0.07 }),
  gate: (n) => ({ tones: chime(n, 0.032, 0.28, 0.55, "triangle"), hiss: [{ from: 2000, to: 8000, q: 2.2, gain: 0.22, length: 0.3 }], gap: 0.12 }),
  shot: (n) => ({ tones: [slide(n[0]! * 2.5, n[0]!, 0.62, 0.11, "sawtooth"), slide(n[0]! * 1.5, n[0]! * 0.5, 0.48, 0.13, "square"), { from: n[0]!, gain: 0.42, length: 0.14, wave: "triangle" }], hiss: [{ from: 5200, to: 1400, q: 1.5, gain: 0.36, length: 0.07 }], gap: 0.07 }),
  hit: (n) => ({ tones: [slide(n[0]! * 1.2, n[0]! / 2, 0.72, 0.15, "triangle"), { from: n[0]! * 2, gain: 0.45, length: 0.18, wave: "sine" }, { from: n[0]! * 3.01, gain: 0.34, length: 0.14, wave: "triangle" }], hiss: [{ from: 3600, to: 800, q: 1.2, gain: 0.44, length: 0.1 }], gap: 0.06 }),
  parry: (n) => ({ tones: glass(n, 0.02, 0.11, 0.3), hiss: [{ from: 5000, to: 1500, q: 1.2, gain: 0.25, length: 0.2 }], gap: 0.06 }),
  calm: (n) => ({ tones: chime(n, 0.06, 0.15, 0.9, "triangle"), gap: 0.4 }),
  push: (n) => ({ tones: [slide(n[0]! / 4, n[0]! / 8, 0.6, 0.6), ...n.map((f) => ({ from: f * 1.5, to: f, gain: 0.07, attack: 0.02, length: 0.6 }))], hiss: [{ from: 300, to: 3600, q: 3, gain: 0.26, attack: 0.05, length: 0.5 }] }),
  missile: (n) => ({ tones: n.map((f, i) => ({ from: f, to: f * 1.5, gain: 0.07, at: i * 0.03, attack: 0.03, length: 0.6 })), hiss: [{ from: 900, to: 5000, q: 5, gain: 0.2, attack: 0.05, length: 0.7 }] }),
  portal: (n) => ({ tones: [slide(n[0]!, n[0]! / 4, 0.6, 1.4), ...n.map((f) => ({ from: f * 4, to: f * 2, gain: 0.05, attack: 0.2, length: 1.2 }))], hiss: [{ from: 5200, to: 160, q: 2.6, gain: 0.34, attack: 0.04, length: 1.3 }], gap: 0.3 }),
  crash: (n) => ({ tones: [slide(n[0]!, n[0]! / 2, 0.6, 0.5)], hiss: [{ from: 2600, to: 200, gain: 0.4, length: 0.6 }], gap: 0.15 }),
  warn: (n) => ({ tones: [0, 0.16, 0.32].flatMap((at) => n.map((f) => ({ from: f, gain: 0.12, at, length: 0.11, wave: "square" as const }))), gap: 0.5 }),
  hurt: (n) => ({ tones: [slide(n[0]!, n[1]! / 2, 0.5, 0.35, "triangle")], hiss: [{ from: 1800, to: 300, gain: 0.34, length: 0.3 }], gap: 0.2 }),
  stage: (n) => ({ tones: [...chime(n, 0.07, 0.18, 1.2, "triangle"), { from: n[0]! / 2, gain: 0.3, length: 1.4 }], hiss: [{ from: 600, to: 9000, gain: 0.2, attack: 0.4, length: 0.8 }], gap: 1 }),
  buy: (n) => ({ tones: chime(n, 0.05, 0.12, 0.35, "triangle"), gap: 0.05 }),
  jump: (n) => ({ tones: [slide(n[0]!, n[1]!, 0.14, 0.4)], hiss: [{ from: 500, to: 2600, gain: 0.18, attack: 0.05, length: 0.5 }], gap: 0.3 }),
  land: (n) => ({ tones: [slide(n[0]!, n[1]!, 0.6, 0.26)], hiss: [{ from: 700, to: 240, gain: 0.3, length: 0.22 }], gap: 0.2 }),
  wall: () => ({ hiss: [{ from: 2600, to: 1100, q: 1.6, gain: 0.3, length: 0.16 }, { from: 5400, to: 4200, q: 6, gain: 0.16, length: 0.22 }], gap: 0.09 }),
  bump: (n) => ({ tones: [slide(n[0]!, n[1]!, 0.45, 0.16, "triangle")], hiss: [{ from: 1500, to: 600, gain: 0.24, length: 0.1 }], gap: 0.12 }),
  draft: (n) => ({ tones: n.map((f) => ({ from: f, gain: 0.035, attack: 0.14, length: 0.6, wave: "triangle" as const })), hiss: [{ from: 500, to: 3200, q: 2.4, gain: 0.18, attack: 0.16, length: 0.6 }], gap: 0.8 }),
  up: (n) => ({ tones: chime(n, 0.07, 0.12, 0.35, "triangle"), gap: 0.25 }),
  down: (n) => ({ tones: chime(n, 0.07, 0.09, 0.3, "triangle"), gap: 0.25 }),
  lap: (n) => ({ tones: chime(n, 0.09, 0.2, 0.7, "triangle"), gap: 1 }),
  best: (n) => ({ tones: [...chime(n, 0.08, 0.2, 0.9, "triangle"), { from: n[1]! / 4, gain: 0.3, length: 0.8, at: 0.32 }], gap: 1 }),
  finish: (n) => ({ tones: [...chime(n, 0.12, 0.2, 1.4, "triangle"), { from: n[0]! / 2, gain: 0.35, length: 2, at: 0.72 }, { from: n[1]! / 2, gain: 0.25, length: 2, at: 0.72 }], hiss: [{ from: 1000, to: 8000, gain: 0.18, attack: 0.5, length: 1.4 }] }),
  tick: (n) => ({ tones: [{ from: n[0]!, gain: 0.05, length: 0.05, wave: "triangle" }], gap: 0.03 }),
  choose: (n) => ({ tones: chime(n, 0.04, 0.09, 0.22, "triangle"), gap: 0.05 }),
} satisfies Record<SoundId, (n: readonly number[]) => Sound>;

const MOST = 90;

/** Everything that happens once on the road, tuned to the band. The engine is not here: it is a part in `score.ts`. */
export class Foley {
  private readonly out: Tone.Gain;
  private readonly ctx = Tone.getContext();
  private readonly noise: AudioBuffer;
  private readonly last = new Map<string, number>();
  private tuned: { tune: MusicSeed; bus: MusicalActionBus<SoundId> } | null = null;
  private live = 0;

  constructor(out: Tone.InputNode) {
    this.out = new Tone.Gain(0.85).connect(out);
    const rate = this.ctx.sampleRate;
    this.noise = this.ctx.createBuffer(1, rate * 2, rate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }

  /** Tunes everything to a track. */
  tune(tune: MusicSeed): void {
    this.tuned = { tune, bus: new MusicalActionBus(tune, ACTS) };
  }

  /** `pitch` is a ratio, and is moved to the nearest note of the scale. */
  play(id: SoundId, gain = 1, pan = 0, pitch = 1, beats = 0): void {
    if (!this.tuned) return;
    const { tune, bus } = this.tuned;
    const { ctx } = this;
    const now = ctx.currentTime;
    if (gain < 0.02) return;
    const plan = bus.plan(id, beats, 1, liftOf(tune, pitch));
    const sound: Sound = SOUNDS[id](plan.notes.map(hz));
    if (now - (this.last.get(id) ?? -9) < (sound.gap ?? 0.02)) return;
    this.last.set(id, now);
    const start = now + plan.delay;
    const side = ctx.createStereoPanner();
    side.pan.value = Math.max(-1, Math.min(1, pan));
    Tone.connect(side, this.out);
    let left = 0;
    const done = () => {
      this.live--;
      if (--left === 0) side.disconnect();
    };
    const shape = (at: number, attack: number, length: number, loud: number) => {
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, at);
      g.gain.linearRampToValueAtTime(loud * gain, at + attack);
      g.gain.exponentialRampToValueAtTime(0.0001, at + attack + length);
      g.connect(side);
      return g;
    };
    for (const v of sound.tones ?? []) {
      if (this.live >= MOST) return;
      const at = start + (v.at ?? 0);
      const o = ctx.createOscillator();
      o.type = v.wave ?? "sine";
      o.frequency.setValueAtTime(v.from, at);
      if (v.to) o.frequency.exponentialRampToValueAtTime(v.to, at + v.length);
      o.connect(shape(at, v.attack ?? 0.004, v.length, v.gain));
      this.run(o, at, v.length + (v.attack ?? 0) + 0.05, done);
      left++;
    }
    for (const h of sound.hiss ?? []) {
      if (this.live >= MOST) return;
      const at = start + (h.at ?? 0);
      const n = ctx.createBufferSource();
      n.buffer = this.noise;
      n.loop = true;
      const f = ctx.createBiquadFilter();
      f.type = h.type ?? "bandpass";
      f.Q.value = h.q ?? 0.8;
      f.frequency.setValueAtTime(h.from, at);
      f.frequency.exponentialRampToValueAtTime(h.to, at + h.length);
      n.connect(f);
      f.connect(shape(at, h.attack ?? 0.003, h.length, h.gain));
      this.run(n, at, h.length + (h.attack ?? 0) + 0.05, done);
      left++;
    }
  }

  private run(node: AudioScheduledSourceNode, at: number, length: number, done: () => void): void {
    this.live++;
    node.onended = done;
    node.start(at);
    node.stop(at + length);
  }

  dispose(): void {
    this.out.dispose();
  }
}
