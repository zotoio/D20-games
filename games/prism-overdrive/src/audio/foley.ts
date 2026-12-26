import { clamp01 } from "@demos/core";
import * as Tone from "tone";

/** What the player's craft is doing, for the sounds that never stop. */
export interface Hum {
  /** 0 to 1 of a flat-out run. */
  speed: number;
  throttle: number;
  drifting: boolean;
  tier: number;
  boost: number;
  airborne: boolean;
  /** 0 to 1, how well it sits in a wake. */
  draft: number;
  /** Nothing should sound: paused, or before a race. */
  still: boolean;
}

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

/** Every one-off sound. Pitches are ratios of the tune's key where a sound has a note, so that they never clash with it. */
const SOUNDS = {
  count: (k: number): Sound => ({ tones: [{ from: k * 4, gain: 0.3, length: 0.28, wave: "triangle" }, { from: k * 8, gain: 0.1, length: 0.18 }] }),
  go: (k: number): Sound => ({ tones: [{ from: k * 8, gain: 0.3, length: 0.8, wave: "triangle" }, { from: k * 12, gain: 0.16, length: 0.7 }, { from: k * 2, to: k, gain: 0.4, length: 0.6 }], hiss: [{ from: 900, to: 6000, gain: 0.16, attack: 0.05, length: 0.6 }] }),
  tier: (k: number): Sound => ({ tones: chime([k * 8, k * 12], 0.05, 0.16, 0.45) }),
  boost: (k: number): Sound => ({ tones: [{ from: k * 3, to: k * 0.75, gain: 0.55, length: 0.5 }], hiss: [{ from: 400, to: 5200, q: 1.2, gain: 0.4, attack: 0.03, length: 0.55 }] }),
  pad: (k: number): Sound => ({ tones: [{ from: k * 4, to: k * 8, gain: 0.16, length: 0.22, wave: "sawtooth" }], hiss: [{ from: 1200, to: 7000, gain: 0.2, length: 0.3 }] }),
  overdrive: (k: number): Sound => ({
    tones: [{ from: k * 4, to: k * 0.5, gain: 0.8, length: 1.3 }, ...chime([k * 4, k * 6, k * 8, k * 12, k * 16], 0.045, 0.12, 0.9, "triangle")],
    hiss: [{ from: 200, to: 9000, q: 2.2, gain: 0.5, attack: 0.12, length: 1.1 }],
  }),
  ring: (k: number): Sound => ({ tones: chime([k * 8, k * 10, k * 12, k * 16, k * 20], 0.055, 0.13, 1.1), hiss: [{ from: 7000, to: 600, q: 3, gain: 0.2, attack: 0.02, length: 0.7 }], gap: 0.3 }),
  crystal: (k: number): Sound => ({
    tones: [31.4, 38.7, 47.1, 58.3, 71.9].map((r, i) => ({ from: k * r * 0.62, gain: 0.075, at: i * 0.012, length: 0.32 + (i % 3) * 0.12 })),
    hiss: [{ from: 5200, to: 9000, type: "highpass", gain: 0.24, length: 0.16 }],
    gap: 0.04,
  }),
  barrier: (k: number): Sound => ({
    tones: [{ from: k * 2.4, to: k * 0.7, gain: 0.7, length: 0.42 }, ...[14.2, 19.7, 27.1, 33.9, 44.3, 57.7, 70.3].map((r, i): Voice => ({ from: k * r * 0.7, gain: 0.07, at: 0.01 + i * 0.022, length: 0.5 + (i % 3) * 0.2 }))],
    hiss: [{ from: 3000, to: 8000, type: "highpass", gain: 0.42, length: 0.42 }, { from: 900, to: 300, gain: 0.35, length: 0.2 }],
  }),
  jump: (k: number): Sound => ({ tones: [{ from: k * 2, to: k * 5, gain: 0.14, length: 0.4 }], hiss: [{ from: 500, to: 2600, gain: 0.18, attack: 0.05, length: 0.5 }], gap: 0.3 }),
  land: (k: number): Sound => ({ tones: [{ from: k * 2.2, to: k * 0.8, gain: 0.6, length: 0.26 }], hiss: [{ from: 700, to: 240, gain: 0.3, length: 0.22 }], gap: 0.2 }),
  wall: (): Sound => ({ hiss: [{ from: 2600, to: 1100, q: 1.6, gain: 0.3, length: 0.16 }, { from: 5400, to: 4200, q: 6, gain: 0.16, length: 0.22 }], gap: 0.09 }),
  bump: (k: number): Sound => ({ tones: [{ from: k * 3, to: k * 1.2, gain: 0.45, length: 0.16, wave: "triangle" }], hiss: [{ from: 1500, to: 600, gain: 0.24, length: 0.1 }], gap: 0.12 }),
  draft: (): Sound => ({ hiss: [{ from: 500, to: 3200, q: 2.4, gain: 0.2, attack: 0.16, length: 0.6 }], gap: 0.8 }),
  up: (k: number): Sound => ({ tones: chime([k * 6, k * 8], 0.07, 0.12, 0.35, "triangle"), gap: 0.25 }),
  down: (k: number): Sound => ({ tones: chime([k * 6, k * 4.5], 0.07, 0.09, 0.3, "triangle"), gap: 0.25 }),
  lap: (k: number): Sound => ({ tones: chime([k * 4, k * 6, k * 8, k * 12], 0.09, 0.2, 0.7, "triangle"), gap: 1 }),
  best: (k: number): Sound => ({ tones: [...chime([k * 6, k * 8, k * 9, k * 12, k * 16], 0.08, 0.2, 0.9, "triangle"), { from: k * 2, gain: 0.3, length: 0.8, at: 0.32 }], gap: 1 }),
  finish: (k: number): Sound => ({ tones: [...chime([k * 4, k * 6, k * 8, k * 6, k * 8, k * 12, k * 16], 0.12, 0.2, 1.4, "triangle"), { from: k * 2, gain: 0.35, length: 2, at: 0.72 }, { from: k * 3, gain: 0.25, length: 2, at: 0.72 }], hiss: [{ from: 1000, to: 8000, gain: 0.18, attack: 0.5, length: 1.4 }] }),
  tick: (k: number): Sound => ({ tones: [{ from: k * 16, gain: 0.05, length: 0.05, wave: "triangle" }], gap: 0.03 }),
  choose: (k: number): Sound => ({ tones: chime([k * 8, k * 12], 0.04, 0.09, 0.22, "triangle"), gap: 0.05 }),
} satisfies Record<string, (key: number) => Sound>;
export type SoundId = keyof typeof SOUNDS;

const MOST = 90;

/** Every noise that is not music, made on the spot from oscillators and hiss. */
export class Foley {
  private readonly out: Tone.Gain;
  private readonly ctx = Tone.getContext();
  private readonly noise: AudioBuffer;
  private readonly last = new Map<string, number>();
  private key = 55;
  private live = 0;
  private readonly hum: { a: Tone.FatOscillator; b: Tone.Oscillator; c: Tone.Oscillator; low: Tone.Filter; gain: Tone.Gain };
  private readonly sing: { a: Tone.Oscillator; b: Tone.Oscillator; gain: Tone.Gain };
  private readonly wind: { source: Tone.Noise; band: Tone.Filter; gain: Tone.Gain };
  private readonly parts: Tone.ToneAudioNode[];

  constructor(out: Tone.InputNode) {
    this.out = new Tone.Gain(0.85).connect(out);
    const rate = this.ctx.sampleRate;
    this.noise = this.ctx.createBuffer(1, rate * 2, rate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

    const low = new Tone.Filter(400, "lowpass", -24);
    const gain = new Tone.Gain(0).connect(this.out);
    low.connect(gain);
    this.hum = {
      a: new Tone.FatOscillator({ type: "sawtooth", count: 2, spread: 16, volume: -13 }).connect(low).start(),
      b: new Tone.Oscillator({ type: "triangle", volume: -8 }).connect(low).start(),
      c: new Tone.Oscillator({ type: "sine", volume: -16 }).connect(gain).start(),
      low,
      gain,
    };
    const song = new Tone.Gain(0).connect(this.out);
    this.sing = { a: new Tone.Oscillator({ type: "triangle", volume: -14 }).connect(song).start(), b: new Tone.Oscillator({ type: "sine", volume: -12 }).connect(song).start(), gain: song };
    const band = new Tone.Filter(900, "bandpass", -12);
    const air = new Tone.Gain(0).connect(this.out);
    band.connect(air);
    this.wind = { source: new Tone.Noise({ type: "pink", volume: -8 }).connect(band).start(), band, gain: air };
    this.parts = [this.out, low, gain, this.hum.a, this.hum.b, this.hum.c, song, this.sing.a, this.sing.b, band, air, this.wind.source];
  }

  /** Tunes everything to a key, as a MIDI number. */
  tune(root: number): void {
    this.key = 440 * 2 ** ((root - 69) / 12);
  }

  update(h: Hum): void {
    const { key, hum, sing, wind } = this;
    const s = h.still ? 0 : clamp01(h.speed);
    const rev = 1 + s * 1.7 + h.throttle * 0.12 + h.boost * 0.35 + (h.airborne ? 0.18 : 0);
    hum.a.frequency.rampTo(key * rev, 0.09);
    hum.b.frequency.rampTo(key * rev * 1.5, 0.09);
    hum.c.frequency.rampTo(key * rev * 6.02, 0.12);
    hum.low.frequency.rampTo(260 + 1500 * s * s + 900 * h.boost + 260 * h.throttle, 0.1);
    hum.gain.gain.rampTo(h.still ? 0 : 0.2 + 0.12 * h.throttle + 0.08 * h.boost, 0.12);
    // A drift sings, a step higher for each tier it reaches.
    const note = key * [4, 5, 6, 8, 10][Math.min(4, h.tier)]!;
    sing.a.frequency.rampTo(note, 0.05);
    sing.b.frequency.rampTo(note * 1.004 * 1.5, 0.05);
    sing.gain.gain.rampTo(h.drifting && !h.still ? 0.13 + 0.05 * h.tier : 0, h.drifting ? 0.08 : 0.2);
    wind.band.frequency.rampTo(500 + 1900 * s + 1200 * h.draft, 0.15);
    wind.gain.gain.rampTo(h.still ? 0 : 0.03 + 0.17 * s * s + (h.drifting ? 0.1 : 0) + h.draft * 0.1, 0.15);
  }

  play(id: SoundId, gain = 1, pan = 0, pitch = 1): void {
    const sound: Sound = SOUNDS[id](this.key * pitch);
    const { ctx } = this;
    const now = ctx.currentTime;
    if (gain < 0.02 || now - (this.last.get(id) ?? -9) < (sound.gap ?? 0.02)) return;
    this.last.set(id, now);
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
      const at = now + (v.at ?? 0);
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
      const at = now + (h.at ?? 0);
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
    for (const n of this.parts) n.dispose();
  }
}
