import { audioWhen, createGameAudioContext } from "@demos/audio/web";
import type { V3 } from "../world/vec.ts";
import { LOOP_IDS, LOOPS, renderLoop, type LoopId } from "./loops.ts";
import { Score, type Mood } from "./score.ts";
import { SOUNDS } from "./sounds.ts";
import { RATE } from "./voice.ts";

const pcmLoops = new Map<LoopId, Float32Array<ArrayBuffer>>();
const pcmTakes = new Map<string, Float32Array<ArrayBuffer>[]>();
const pcmWaiting: (() => void)[] = [];
let pcmDraining = false;

function renderTakesPcm(name: string): Float32Array<ArrayBuffer>[] | null {
  const have = pcmTakes.get(name);
  if (have) return have;
  const def = SOUNDS[name];
  if (!def) return null;
  const made = Array.from({ length: def[1] }, (_, i) => def[0](i * 7 + name.length));
  pcmTakes.set(name, made);
  return made;
}

function drainPcm(): void {
  if (pcmDraining) return;
  pcmDraining = true;
  const step = () => {
    const job = pcmWaiting.shift();
    job?.();
    if (pcmWaiting.length) setTimeout(step, 0);
    else pcmDraining = false;
  };
  setTimeout(step, 0);
}

/** Renders loop and effect PCM on idle turns during load, before a gesture creates the AudioContext. */
export function preloadHeliosAudio(): void {
  if (pcmLoops.size + pcmTakes.size + pcmWaiting.length > 0) return;
  for (const id of LOOP_IDS) {
    pcmWaiting.push(() => {
      if (!pcmLoops.has(id)) pcmLoops.set(id, renderLoop(id));
    });
  }
  for (const id of Object.keys(SOUNDS)) pcmWaiting.push(() => void renderTakesPcm(id));
  drainPcm();
}

/** True once every loop and effect take has been rendered to PCM. */
export function heliosAudioReady(): boolean {
  return !pcmDraining && pcmWaiting.length === 0 && pcmLoops.size === LOOP_IDS.length && pcmTakes.size === Object.keys(SOUNDS).length;
}

/** Where the ears are, and what is between them and the world. */
export interface Ears {
  pos: V3;
  right: V3;
  /** 0 to 1. How much air there is to carry a sound. In none, only what comes through boots and hull is left. */
  air: number;
  /** Behind a hull or a visor. */
  sealed: boolean;
}
/** How loud each endless sound is right now, 0 to 1, and how fast it runs. */
export type Levels = Partial<Record<LoopId, readonly [gain: number, rate?: number]>>;

const VOICES = 28;

/** Everything heard. It is given levels and events and knows nothing of the game. */
export class Audio {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private world!: BiquadFilterNode;
  private inner!: GainNode;
  private music!: GainNode;
  private score: Score | null = null;
  private readonly buffers = new Map<string, AudioBuffer[]>();
  private readonly loops = new Map<LoopId, { source: AudioBufferSourceNode; gain: GainNode }>();
  private readonly waiting: (() => void)[] = [];
  private readonly recent = new Map<string, number>();
  private live = 0;
  private turn = 0;
  private volume = 0.8;
  private tunes = 0.6;
  private muted = false;
  private ears: Ears = { pos: { x: 0, y: 0, z: 0 }, right: { x: 1, y: 0, z: 0 }, air: 1, sealed: false };

  get running(): boolean {
    return this.ctx?.state === "running";
  }

  /** Browsers only allow sound after a press, so this is called from one. */
  start(): void {
    if (this.ctx) {
      if (this.ctx.state !== "running") void this.ctx.resume().catch(() => undefined);
      return;
    }
    let ctx: AudioContext;
    try {
      ctx = createGameAudioContext();
    } catch {
      return;
    }
    this.ctx = ctx;
    if (ctx.state !== "running") void ctx.resume().catch(() => undefined);
    const squash = new DynamicsCompressorNode(ctx, { threshold: -14, ratio: 5, attack: 0.004, release: 0.2 });
    this.master = new GainNode(ctx, { gain: 0 });
    this.master.connect(squash).connect(ctx.destination);
    this.world = new BiquadFilterNode(ctx, { type: "lowpass", frequency: 16000, Q: 0.3 });
    this.world.connect(this.master);
    this.inner = new GainNode(ctx, { gain: 1 });
    this.inner.connect(this.master);
    this.music = new GainNode(ctx, { gain: this.tunes });
    this.music.connect(this.master);
    this.score = new Score(ctx, this.music);
    preloadHeliosAudio();
    // Wrap pre-rendered PCM on idle turns so the first play frames do not synthesise buffers.
    for (const id of LOOP_IDS) this.waiting.push(() => this.loop(id));
    for (const id of Object.keys(SOUNDS)) this.waiting.push(() => this.takes(id));
    this.drainWaiting();
    this.level();
  }

  private drainWaiting(): void {
    const step = () => {
      if (pcmWaiting.length) {
        setTimeout(step, 0);
        return;
      }
      const t0 = performance.now();
      while (this.waiting.length && performance.now() - t0 < 4) this.waiting.shift()?.();
      if (this.waiting.length) setTimeout(step, 0);
    };
    step();
  }

  setLevels(master: number, music: number): void {
    this.volume = master;
    this.tunes = music;
    this.level();
  }
  setMuted(on: boolean): void {
    this.muted = on;
    this.level();
  }
  private level(): void {
    if (!this.ctx) return;
    this.master.gain.setTargetAtTime(this.muted ? 0 : this.volume ** 1.5, this.ctx.currentTime, 0.08);
    this.music.gain.setTargetAtTime(this.tunes * 0.8, this.ctx.currentTime, 0.2);
  }

  private buffer(data: Float32Array<ArrayBuffer>): AudioBuffer {
    const b = new AudioBuffer({ length: data.length, sampleRate: RATE });
    b.copyToChannel(data, 0);
    return b;
  }

  private takes(name: string): AudioBuffer[] | null {
    const have = this.buffers.get(name);
    if (have) return have;
    const pcm = renderTakesPcm(name);
    if (!pcm) return null;
    const made = pcm.map((data) => this.buffer(data));
    this.buffers.set(name, made);
    return made;
  }

  private loop(id: LoopId): void {
    const ctx = this.ctx!;
    const pcm = pcmLoops.get(id) ?? renderLoop(id);
    pcmLoops.set(id, pcm);
    const source = new AudioBufferSourceNode(ctx, { buffer: this.buffer(pcm), loop: true });
    const gain = new GainNode(ctx, { gain: 0 });
    source.connect(gain).connect(this.inner);
    source.start(audioWhen(ctx), Math.random() * LOOPS[id].seconds);
    this.loops.set(id, { source, gain });
  }

  /** Plays a sound, from a place in the world if it has one. */
  play(name: string, at: V3 | null = null, gain = 1): void {
    const { ctx } = this;
    if (ctx?.state !== "running" || this.live >= VOICES) return;
    // Two of the same thing on one frame only sound louder, not better.
    if (ctx.currentTime - (this.recent.get(name) ?? -1) < 0.03) return;
    const takes = this.buffers.get(name);
    if (!takes) return;
    this.recent.set(name, ctx.currentTime);
    let loud = SOUNDS[name]![2] * gain;
    let pan = 0;
    let out: AudioNode = this.inner;
    if (at) {
      const { pos, right, air } = this.ears;
      const x = at.x - pos.x;
      const y = at.y - pos.y;
      const z = at.z - pos.z;
      const d = Math.hypot(x, y, z);
      loud *= (1 / (1 + (d / 34) ** 1.35)) * (0.35 + 0.65 * air);
      if (d > 0.5) pan = ((x * right.x + y * right.y + z * right.z) / d) * 0.75;
      out = this.world;
    }
    if (loud < 0.004) return;
    const source = new AudioBufferSourceNode(ctx, { buffer: takes[this.turn++ % takes.length]!, playbackRate: 0.95 + Math.random() * 0.1 });
    const g = new GainNode(ctx, { gain: loud });
    const p = new StereoPannerNode(ctx, { pan });
    source.connect(g).connect(p).connect(out);
    source.start(audioWhen(ctx));
    this.live++;
    source.onended = () => {
      this.live--;
      p.disconnect();
    };
  }

  update(dt: number, ears: Ears, levels: Levels, mood: Mood): void {
    const { ctx } = this;
    if (!ctx) return;
    this.ears = ears;
    if (ctx.state !== "running") return;
    const now = ctx.currentTime;
    // No air: high notes go first, and what is left arrives through the frame.
    this.world.frequency.setTargetAtTime(ears.sealed ? 700 + 1500 * ears.air : 320 + 15000 * ears.air, now, 0.15);
    for (const [id, l] of this.loops) {
      const [gain, rate] = levels[id] ?? [0];
      l.gain.gain.setTargetAtTime(gain * LOOPS[id].gain, now, 0.12);
      if (rate !== undefined) l.source.playbackRate.setTargetAtTime(rate, now, 0.15);
    }
    this.score!.update(dt, mood);
  }

  dispose(): void {
    this.score?.dispose();
    void this.ctx?.close();
    this.ctx = null;
    this.loops.clear();
    this.buffers.clear();
  }
}
