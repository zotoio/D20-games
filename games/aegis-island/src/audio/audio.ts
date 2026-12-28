import { clamp, clamp01, damp } from "@demos/core";
import { BIOMES, UNDERGROUND, type BiomeId } from "../content/biomes.ts";
import type { Settings } from "../content/settings/index.ts";
import { VEHICLES, type VehicleKind } from "../content/vehicles.ts";
import { Score } from "./score.ts";
import { RATE, SOUNDS, renderBed, type Bed } from "./synth.ts";

export interface EngineState {
  kind: VehicleKind;
  rpm: number;
  load: number;
  boost: boolean;
  slip: number;
  x: number;
  y: number;
  z: number;
  mine: boolean;
}

export interface AudioScene {
  biome: BiomeId;
  under: number;
  submerged: number;
  night: number;
  heat: number;
  alert: number;
  sea: number;
  lava: number;
  won: boolean;
  low: boolean;
  rain: number;
  wind: number;
  engine: EngineState | null;
}

const BEDS: readonly Bed[] = ["wind", "sea", "jungle", "night", "city", "lava", "cave", "rain"];
const MAX_VOICES = 40;

type Bus = "sfx" | "place" | "weather" | "wild" | "engine" | "ui";
const BUSES: readonly Bus[] = ["sfx", "place", "weather", "wild", "engine", "ui"];
const LEVEL_OF = { sfx: "sfx", place: "ambience", weather: "weatherVolume", wild: "wildlifeVolume", engine: "engineVolume", ui: "uiVolume" } as const satisfies Record<Bus, keyof Settings>;
const UI = new Set(["click", "hover", "denied", "radio", "pickup", "discover", "hack-tick", "hack-good", "hack-bad"]);
const busOf = (name: string): Bus => (name.startsWith("call-") ? "wild" : name.startsWith("thunder") ? "weather" : name.startsWith("horn") ? "engine" : UI.has(name) ? "ui" : "sfx");
const MIX = { wide: { threshold: -5, ratio: 2.2, makeup: 1 }, normal: { threshold: -14, ratio: 5, makeup: 1 }, night: { threshold: -32, ratio: 12, makeup: 1.5 } } as const;
export type AudioLevels = Pick<Settings, "master" | "sfx" | "music" | "ambience" | "weatherVolume" | "wildlifeVolume" | "engineVolume" | "uiVolume" | "dynamics" | "mono" | "heartbeat" | "combatMusic">;

/** All sound in the game, synthesised at load. Silent until the first click, as browsers require. */
export class Audio {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private comp!: DynamicsCompressorNode;
  private readonly bus = {} as Record<Bus, GainNode>;
  private world!: BiquadFilterNode;
  private echo!: GainNode;
  private beds = new Map<Bed, GainNode>();
  private readonly cache = new Map<string, AudioBuffer[]>();
  private readonly last = new Map<string, number>();
  private engine: { osc: OscillatorNode; sub: OscillatorNode; whine: OscillatorNode; lp: BiquadFilterNode; out: GainNode; whineGain: GainNode; skid: GainNode } | null = null;
  private score: Score | null = null;
  private levels: AudioLevels = { master: 0.8, sfx: 0.9, music: 0.7, ambience: 0.9, weatherVolume: 0.9, wildlifeVolume: 0.9, engineVolume: 0.9, uiVolume: 0.9, dynamics: "normal", mono: false, heartbeat: true, combatMusic: true };
  private ear = { x: 0, y: 0, z: 0, yaw: 0 };
  private voices = 0;
  private rpm = 0;
  private heartbeat = 0;
  private muted = false;

  get running(): boolean {
    return this.ctx?.state === "running";
  }

  /** Must be called from a user gesture at least once. */
  start(): void {
    if (this.ctx) {
      if (this.ctx.state !== "running" && !this.muted) void this.ctx.resume().catch(() => undefined);
      return;
    }
    let ctx: AudioContext;
    try {
      ctx = new AudioContext({ latencyHint: "interactive" });
    } catch {
      return;
    }
    if (ctx.state !== "running" && !this.muted) void ctx.resume().catch(() => undefined);
    this.ctx = ctx;
    this.comp = new DynamicsCompressorNode(ctx, { threshold: -14, ratio: 5, attack: 0.004, release: 0.18, knee: 10 });
    this.master = new GainNode(ctx, { gain: 0 });
    this.master.connect(this.comp).connect(ctx.destination);
    this.world = new BiquadFilterNode(ctx, { type: "lowpass", frequency: 18000, Q: 0.4 });
    this.world.connect(this.master);
    // Menus stay clear when the rest of the mix is muffled by water or low health.
    for (const b of BUSES) (this.bus[b] = new GainNode(ctx)).connect(b === "ui" ? this.master : this.world);
    const delay = new DelayNode(ctx, { delayTime: 0.13, maxDelayTime: 0.5 });
    const tone = new BiquadFilterNode(ctx, { type: "lowpass", frequency: 1500 });
    const feed = new GainNode(ctx, { gain: 0.42 });
    this.echo = new GainNode(ctx, { gain: 0 });
    this.world.connect(this.echo).connect(delay).connect(tone).connect(feed).connect(delay);
    tone.connect(this.master);
    for (const b of BEDS) {
      const data = renderBed(b);
      const buf = ctx.createBuffer(1, data.length, RATE);
      buf.getChannelData(0).set(data);
      const src = new AudioBufferSourceNode(ctx, { buffer: buf, loop: true });
      const g = new GainNode(ctx, { gain: 0 });
      src.connect(g).connect(this.bus[b === "rain" || b === "wind" ? "weather" : b === "night" ? "wild" : "place"]);
      src.start(0, Math.random() * buf.duration);
      this.beds.set(b, g);
    }
    this.buildEngine(ctx);
    this.score = new Score(ctx, this.master);
    this.setLevels(this.levels);
  }

  setMuted(on: boolean): void {
    this.muted = on;
    if (!this.ctx) return;
    if (on) void this.ctx.suspend();
    else void this.ctx.resume();
  }

  setLevels(l: AudioLevels): void {
    this.levels = { ...l };
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const mix = MIX[l.dynamics];
    this.master.gain.setTargetAtTime(l.master ** 1.5 * mix.makeup, t, 0.05);
    this.comp.threshold.setTargetAtTime(mix.threshold, t, 0.05);
    this.comp.ratio.setTargetAtTime(mix.ratio, t, 0.05);
    this.master.channelCount = l.mono ? 1 : 2;
    this.master.channelCountMode = l.mono ? "explicit" : "max";
    for (const b of BUSES) this.bus[b].gain.setTargetAtTime(l[LEVEL_OF[b]] ** 1.5, t, 0.05);
    if (!this.score) return;
    this.score.setLevel(l.music ** 1.5);
    this.score.drums = l.combatMusic;
  }

  private buildEngine(ctx: AudioContext): void {
    const out = new GainNode(ctx, { gain: 0 });
    const lp = new BiquadFilterNode(ctx, { type: "lowpass", frequency: 400, Q: 1.2 });
    const osc = new OscillatorNode(ctx, { type: "sawtooth", frequency: 50 });
    const sub = new OscillatorNode(ctx, { type: "square", frequency: 25 });
    const whine = new OscillatorNode(ctx, { type: "triangle", frequency: 300 });
    const whineGain = new GainNode(ctx, { gain: 0 });
    const subGain = new GainNode(ctx, { gain: 0.5 });
    const n = ctx.createBuffer(1, RATE, RATE);
    const d = n.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const noise = new AudioBufferSourceNode(ctx, { buffer: n, loop: true });
    const band = new BiquadFilterNode(ctx, { type: "bandpass", frequency: 900, Q: 1.6 });
    const skid = new GainNode(ctx, { gain: 0 });
    osc.connect(lp);
    sub.connect(subGain).connect(lp);
    lp.connect(out);
    whine.connect(whineGain).connect(out);
    noise.connect(band).connect(skid).connect(out);
    out.connect(this.bus.engine);
    for (const s of [osc, sub, whine, noise]) s.start();
    this.engine = { osc, sub, whine, lp, out, whineGain, skid };
  }

  private buffers(name: string): AudioBuffer[] | null {
    const hit = this.cache.get(name);
    if (hit) return hit;
    const def = SOUNDS[name];
    if (!def || !this.ctx) return null;
    const list = Array.from({ length: def[1] }, (_, i) => {
      const data = def[0](i * 131 + name.length * 17 + 3);
      const b = this.ctx!.createBuffer(1, data.length, RATE);
      b.getChannelData(0).set(data);
      return b;
    });
    this.cache.set(name, list);
    return list;
  }

  /** Plays a sound at a place in the world, or in your head when `p` is null. */
  play(name: string, p: { x: number; y: number; z: number } | null, gain = 1, rate = 1): void {
    const ctx = this.ctx;
    if (ctx?.state !== "running" || this.voices >= MAX_VOICES) return;
    const now = ctx.currentTime;
    if (now - (this.last.get(name) ?? -1) < 0.022) return;
    let g = gain * (SOUNDS[name]?.[2] ?? 0.5);
    let pan = 0;
    let cut = 0;
    if (p) {
      const dx = p.x - this.ear.x;
      const dz = p.z - this.ear.z;
      const d = Math.hypot(dx, p.y - this.ear.y, dz);
      const reach = name === "explosion" || name === "alarm" || name === "emp" ? 420 : name.startsWith("thunder") ? 4000 : name.startsWith("fire") ? 260 : 90;
      if (d > reach) return;
      g *= name.startsWith("thunder") ? 1 : (1 - d / reach) / (1 + d * 0.045);
      const right = dx * Math.cos(this.ear.yaw) - dz * Math.sin(this.ear.yaw);
      pan = clamp((right / Math.max(4, d)) * 0.85, -1, 1);
      cut = name.startsWith("thunder") ? 9000 * Math.exp(-d / 500) + 350 : 16000 * Math.exp(-d / 80) + 500;
    }
    if (g < 0.004) return;
    const list = this.buffers(name);
    if (!list?.length) return;
    this.last.set(name, now);
    const src = new AudioBufferSourceNode(ctx, { buffer: list[Math.floor(Math.random() * list.length)]!, playbackRate: name.startsWith("reload") ? 1 : rate * (0.95 + Math.random() * 0.1) });
    const vol = new GainNode(ctx, { gain: g });
    let node: AudioNode = src;
    if (cut) node = node.connect(new BiquadFilterNode(ctx, { type: "lowpass", frequency: cut, Q: 0.3 }));
    if (p) node = node.connect(new StereoPannerNode(ctx, { pan }));
    node.connect(vol).connect(this.bus[busOf(name)]);
    this.voices++;
    src.onended = () => {
      this.voices--;
      vol.disconnect();
    };
    src.start();
  }

  listener(p: { x: number; y: number; z: number }, yaw: number): void {
    this.ear = { x: p.x, y: p.y, z: p.z, yaw };
  }

  update(dt: number, s: AudioScene): void {
    const ctx = this.ctx;
    if (ctx?.state !== "running") return;
    const t = ctx.currentTime;
    const out = 1 - s.under;
    const here = BIOMES[s.biome].sound;
    const level: Record<Bed, number> = {
      wind: out * here.wind * (0.45 + s.wind * 0.55),
      rain: Math.max(out * Math.min(1.2, s.rain) ** 0.7 * 0.75, s.under > 0.05 && s.under < 0.95 ? s.rain * 0.12 : 0),
      night: out * s.night * (1 - Math.min(1, s.rain * 1.6)) * here.night,
      sea: out * s.sea * 0.5,
      jungle: out * (1 - s.night * 0.55) * here.jungle,
      city: out * (s.won ? 0 : here.city),
      lava: Math.max(out * s.lava, s.under * 0.12) * 0.9,
      cave: s.under * 0.8,
    };
    for (const b of BEDS) this.beds.get(b)!.gain.setTargetAtTime(level[b], t, 0.9);
    this.world.frequency.setTargetAtTime(s.submerged ? 420 : s.low ? 3200 : 18000, t, 0.12);
    this.echo.gain.setTargetAtTime(s.under * 0.5, t, 0.3);
    this.score?.update({ biome: s.under > 0.5 ? UNDERGROUND : s.biome, heat: s.heat, alert: s.alert, won: s.won, night: s.night });
    if (s.low && this.levels.heartbeat) {
      this.heartbeat -= dt;
      if (this.heartbeat <= 0) {
        this.heartbeat = 0.85;
        this.play("land", null, 0.6);
      }
    }
    const g = this.engine!;
    const e = s.engine;
    if (!e) {
      g.out.gain.setTargetAtTime(0, t, 0.15);
      return;
    }
    const d = e.mine ? 0 : Math.hypot(e.x - this.ear.x, e.y - this.ear.y, e.z - this.ear.z);
    this.rpm = damp(this.rpm, clamp01(e.rpm + e.load * 0.16), 5, dt);
    const eng = VEHICLES[e.kind].engine;
    // With gears, revs climb and drop back at each one. Without, it is a single turbine sweep.
    const gears = this.rpm * eng.gears;
    const inGear = eng.gears ? 0.35 + (gears - Math.floor(Math.min(eng.gears - 0.01, gears))) * 0.45 + this.rpm * 0.35 : this.rpm;
    const base = eng.note[0] + inGear * eng.note[1];
    g.osc.frequency.setTargetAtTime(base, t, 0.05);
    g.sub.frequency.setTargetAtTime(base / 2, t, 0.05);
    g.whine.frequency.setTargetAtTime(eng.whine[0] + this.rpm * eng.whine[1] + (e.boost ? eng.whineBoost : 0), t, 0.08);
    g.whineGain.gain.setTargetAtTime(eng.whineLevel + (e.boost ? eng.whineLevelBoost : 0), t, 0.1);
    g.lp.frequency.setTargetAtTime(220 + inGear * 900 + e.load * 500, t, 0.06);
    g.skid.gain.setTargetAtTime(e.slip * 0.7, t, 0.05);
    g.out.gain.setTargetAtTime(((0.13 + e.load * 0.07 + this.rpm * 0.06) * eng.volume) / (1 + d * 0.08), t, 0.08);
  }

  /** Title screen: just the sea and the slow score. */
  idle(): void {
    this.update(0.016, { biome: "coast", under: 0, submerged: 0, night: 0, heat: 0, alert: 0, sea: 1, lava: 0, won: false, low: false, rain: 0, wind: 1, engine: null });
  }

  hush(): void {
    if (this.engine && this.ctx) this.engine.out.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
  }
}
