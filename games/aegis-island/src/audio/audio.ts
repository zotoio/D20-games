import { TRUE_PEAK_CEILING, computeDuckingFactor, type SurfaceKind } from "@demos/audio";
import { audioWhen, createGameAudioContext } from "@demos/audio/web";
import { clamp, clamp01 } from "@demos/core";
import { BIOMES, UNDERGROUND, type BiomeId } from "../content/biomes.ts";
import type { Settings } from "../content/settings/index.ts";
import type { RadioLine } from "../content/story/index.ts";
import type { VehicleKind } from "../content/vehicles.ts";
import { barkDuckGain } from "./bark-duck.ts";
import { oceanMix } from "./ocean-mix.ts";
import { Score } from "./score.ts";
import { RATE, SOUNDS, renderBed, type Bed } from "./synth.ts";
import { VehicleAudioBank, makeTruePeakCurve, type VehicleBankSnapshot, type VehicleVoiceInput } from "./vehicle-audio.ts";
import { Voices, npcClipId, radioClipId } from "./voices.ts";
import { loadWildlifeBank } from "./wildlife-bank.ts";

export interface EngineState {
  id?: string;
  kind: VehicleKind;
  rpm: number;
  load: number;
  boost: boolean;
  slip: number;
  speed?: number;
  forwardSpeed?: number;
  brake?: number;
  surface?: SurfaceKind;
  airborne?: boolean;
  relativeSpeed?: number;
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
  /** Stereo pan toward the nearest shore, −1 left to 1 right. */
  seaPan?: number;
  /** City fabric between the listener and the shore, 0 to 1. */
  seaOcclusion?: number;
  lava: number;
  won: boolean;
  low: boolean;
  rain: number;
  wind: number;
  /** Primary vehicle (backwards compatible) and optional additional nearby vehicles for Doppler layering. */
  engine: EngineState | null;
  vehicles?: readonly EngineState[];
}

const BEDS: readonly Bed[] = ["wind", "sea", "jungle", "night", "city", "lava", "cave", "rain"];
const MAX_VOICES = 40;

type Bus = "sfx" | "place" | "weather" | "wild" | "engine" | "ui" | "voice";
const BUSES: readonly Bus[] = ["sfx", "place", "weather", "wild", "engine", "ui", "voice"];
const LEVEL_OF = { sfx: "sfx", place: "ambience", weather: "weatherVolume", wild: "wildlifeVolume", engine: "engineVolume", ui: "uiVolume", voice: "voiceVolume" } as const satisfies Record<Bus, keyof Settings>;
const UI = new Set(["click", "hover", "denied", "radio", "pickup", "discover", "hack-tick", "hack-good", "hack-bad"]);
const busOf = (name: string): Bus => (name.startsWith("call-") || name.startsWith("wild-") ? "wild" : name.startsWith("thunder") ? "weather" : name.startsWith("horn") || name === "shift" || name === "blowoff" || name.startsWith("suspension") ? "engine" : UI.has(name) ? "ui" : "sfx");
const MIX = { wide: { threshold: -5, ratio: 2.2, makeup: 1 }, normal: { threshold: -14, ratio: 5, makeup: 1 }, night: { threshold: -32, ratio: 12, makeup: 1.5 } } as const;
export type AudioLevels = Pick<Settings, "master" | "sfx" | "music" | "ambience" | "weatherVolume" | "wildlifeVolume" | "engineVolume" | "uiVolume" | "voiceVolume" | "dynamics" | "mono" | "heartbeat" | "combatMusic">;

/** All sound in the game, synthesised at load. Silent until the first click, as browsers require. */
export class Audio {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private comp!: DynamicsCompressorNode;
  private limiter!: DynamicsCompressorNode;
  private ceiling!: WaveShaperNode;
  private readonly bus = {} as Record<Bus, GainNode>;
  private world!: BiquadFilterNode;
  private duck!: GainNode;
  private ambienceDuck!: GainNode;
  private echo!: GainNode;
  private beds = new Map<Bed, GainNode>();
  private seaFilter: BiquadFilterNode | null = null;
  private seaPan: StereoPannerNode | null = null;
  private lastOcean = { gain: 0, cutoffHz: 7200, pan: 0 };
  private readonly cache = new Map<string, AudioBuffer[]>();
  private readonly last = new Map<string, number>();
  private vehicleBank: VehicleAudioBank | null = null;
  /** Resolves when the CC0 wildlife calls are decoded, or when loading fails and synth calls remain. */
  wildlifeReady: Promise<number> = Promise.resolve(0);
  private score: Score | null = null;
  private readonly voicePlayer: Voices;
  private levels: AudioLevels = { master: 0.8, sfx: 0.9, music: 0.7, ambience: 0.9, weatherVolume: 0.9, wildlifeVolume: 0.9, engineVolume: 0.9, uiVolume: 0.9, voiceVolume: 1, dynamics: "normal", mono: false, heartbeat: true, combatMusic: true };
  private ear = { x: 0, y: 0, z: 0, yaw: 0 };
  private barkSpace: "open" | "jungle" | "city" = "open";
  private voices = 0;
  private heartbeat = 0;
  private transientDuck = 0;
  private voiceDuck = 1;
  private muted = false;
  private tap: MediaStreamAudioDestinationNode | null = null;
  private place: BiomeId = "coast";
  private under = 0;

  constructor() {
    this.voicePlayer = new Voices(
      () => this.ctx,
      () => this.bus.voice ?? null,
      (active) => this.applyVoiceDuck(active),
    );
  }

  private applyVoiceDuck(active: boolean): void {
    this.voiceDuck = barkDuckGain("music", active);
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    // Weapons and engines stay on the world bus. Only ambience beds duck under a bark.
    this.ambienceDuck?.gain.setTargetAtTime(barkDuckGain("ambience", active), t, active ? 0.12 : 0.42);
  }

  get running(): boolean {
    return this.ctx?.state === "running";
  }

  /** Snapshot of loaded/active vehicle audio buffers and oscillator count (always 0). */
  vehicleDebug(): VehicleBankSnapshot | null {
    return this.vehicleBank?.debugSnapshot() ?? null;
  }

  /** Must be called from a user gesture at least once. */
  start(): void {
    if (this.ctx) {
      if (this.ctx.state !== "running" && !this.muted) void this.ctx.resume().catch(() => undefined);
      return;
    }
    let ctx: AudioContext;
    try {
      ctx = createGameAudioContext();
    } catch {
      return;
    }
    if (ctx.state !== "running" && !this.muted) void ctx.resume().catch(() => undefined);
    this.ctx = ctx;

    // Master bus: musical compressor -> brickwall safety limiter -> soft-knee −1.0 dBFS true-peak ceiling.
    this.comp = new DynamicsCompressorNode(ctx, { threshold: -14, ratio: 5, attack: 0.004, release: 0.18, knee: 10 });
    this.limiter = new DynamicsCompressorNode(ctx, { threshold: -2.4, ratio: 20, attack: 0.001, release: 0.06, knee: 0 });
    this.ceiling = new WaveShaperNode(ctx, { curve: makeTruePeakCurve(Math.min(TRUE_PEAK_CEILING, 0.84)), oversample: "4x" });
    this.master = new GainNode(ctx, { gain: 0 });
    this.master.connect(this.comp).connect(this.limiter).connect(this.ceiling).connect(ctx.destination);

    this.world = new BiquadFilterNode(ctx, { type: "lowpass", frequency: 18000, Q: 0.4 });
    this.duck = new GainNode(ctx, { gain: 1 });
    this.ambienceDuck = new GainNode(ctx, { gain: 1 });
    this.world.connect(this.duck).connect(this.master);
    this.ambienceDuck.connect(this.world);
    // Menus and voices stay clear when the rest of the mix is muffled by water or low health.
    // Weapon SFX and engines bypass the bark duck. Ambience beds duck by 4 dB under a bark.
    for (const b of BUSES) {
      this.bus[b] = new GainNode(ctx);
      if (b === "ui" || b === "voice") this.bus[b].connect(this.master);
      else if (b === "place" || b === "weather" || b === "wild") this.bus[b].connect(this.ambienceDuck);
      else this.bus[b].connect(this.world);
    }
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
      if (b === "sea") {
        this.seaFilter = new BiquadFilterNode(ctx, { type: "lowpass", frequency: 7200, Q: 0.45 });
        this.seaPan = new StereoPannerNode(ctx, { pan: 0 });
        src.connect(g).connect(this.seaFilter).connect(this.seaPan).connect(this.bus.place);
      } else {
        src.connect(g).connect(this.bus[b === "rain" || b === "wind" ? "weather" : b === "night" ? "wild" : "place"]);
      }
      src.start(0, Math.random() * buf.duration);
      this.beds.set(b, g);
    }

    this.vehicleBank = new VehicleAudioBank(ctx, this.bus.engine, {
      onShift: (v, intensity) => {
        if (v.mine) this.play("shift", null, intensity * 0.72);
      },
      onBlowoff: (v, intensity) => {
        if (v.mine) this.vehicleBank?.playBlowoff(intensity, 0);
      },
    });
    // Begin lazy loading real CC0 + waveguide vehicle audio assets right after first gesture.
    this.vehicleBank.ensureLoaded();
    this.wildlifeReady = loadWildlifeBank(ctx, this.cache).catch(() => 0);
    this.score = new Score(ctx, this.master);
    this.setLevels(this.levels);
    void this.voicePlayer.preloadManifest();
    void this.voicePlayer.preloadBarks();
  }

  /** Decode ally bark clips at level load so the first play is not delayed. */
  preloadBarks(): Promise<void> {
    return this.voicePlayer.preloadBarks();
  }

  barkReady(clipId: string): boolean {
    return this.voicePlayer.ready(clipId);
  }

  barkDuration(clipId: string): number | null {
    return this.voicePlayer.durationOf(clipId);
  }

  /** Full mix after the limiter, for QA capture. */
  captureStream(): MediaStream | null {
    if (!this.ctx || !this.ceiling) return null;
    if (!this.tap) {
      this.tap = this.ctx.createMediaStreamDestination();
      this.ceiling.connect(this.tap);
    }
    return this.tap.stream;
  }

  playNpcLine(npcId: string, nodeId: string): Promise<number | null> {
    this.voicePlayer.stop("radio");
    if (this.muted || this.levels.voiceVolume <= 0 || this.levels.master <= 0) {
      this.voicePlayer.stop("dialogue");
      return Promise.resolve(null);
    }
    return this.voicePlayer.play(npcClipId(npcId, nodeId), { channel: "dialogue" });
  }

  stopNpcLine(): void {
    this.voicePlayer.stop("dialogue");
  }

  playRadioLine(line: RadioLine): Promise<number | null> {
    if (this.muted || this.levels.voiceVolume <= 0 || this.levels.master <= 0) {
      this.voicePlayer.stop("radio");
      return Promise.resolve(null);
    }
    if (line.clip) return this.playBark(line.clip, line.at ?? null);
    const id = radioClipId(line);
    if (!id) return Promise.resolve(null);
    return this.voicePlayer.play(id, { channel: "radio", radio: line.hostile ? "aegis" : "human" });
  }

  /** Spatial pre-rendered bark on the voice bus. Music and ambience duck by 4 dB; weapons do not. */
  playBark(clipId: string, p: { x: number; y: number; z: number } | null): Promise<number | null> {
    if (this.muted || this.levels.voiceVolume <= 0 || this.levels.master <= 0) {
      this.voicePlayer.stop("radio");
      return Promise.resolve(null);
    }
    if (p) {
      const d = Math.hypot(p.x - this.ear.x, p.y - this.ear.y, p.z - this.ear.z);
      if (d > 90) return Promise.resolve(null);
    }
    return this.voicePlayer.play(clipId, { channel: "radio", spatial: p ?? undefined, reverb: this.barkSpace });
  }

  stopRadioLine(): void {
    this.voicePlayer.stop("radio");
  }

  stopVoices(): void {
    this.voicePlayer.stop();
  }

  setMuted(on: boolean): void {
    this.muted = on;
    if (on) this.voicePlayer.stop();
    if (!this.ctx) return;
    if (on) void this.ctx.suspend();
    else void this.ctx.resume();
  }

  setLevels(l: AudioLevels): void {
    this.levels = { ...l };
    if (l.voiceVolume <= 0 || l.master <= 0) this.voicePlayer.stop();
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

  private buffers(name: string): AudioBuffer[] | null {
    const hit = this.cache.get(name);
    if (hit) return hit;
    // Wildlife recordings replace the synth fallback. Do not cache the synth first.
    if (name.startsWith("wild-")) return null;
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
  play(name: string, p: { x: number; y: number; z: number } | null, gain = 1, rate = 1, lockRate = false): void {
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
    // Never fall back to procedural synth impacts or blow-offs: play only decoded CC0 recordings.
    if (name === "crash" || name === "crash-light" || name === "crash-heavy") {
      if (this.vehicleBank) {
        const impulse = name === "crash-heavy" ? Math.max(0.75, clamp01(gain)) : name === "crash-light" ? Math.min(0.4, clamp01(gain * 0.7)) : clamp01(gain);
        if (this.vehicleBank.playCrash(impulse, pan, this.levels.sfx ** 1.5)) {
          this.last.set(name, now);
          this.transientDuck = Math.max(this.transientDuck, clamp01(impulse * 0.95));
        }
      }
      return;
    }
    if (name === "blowoff") {
      if (this.vehicleBank?.playBlowoff(clamp01(gain), pan)) this.last.set(name, now);
      return;
    }

    const list = this.buffers(name);
    if (!list?.length) return;
    this.last.set(name, now);

    // Trigger adaptive score ducking on high-impact transients.
    if (name === "explosion" || name === "emp" || name === "crash-heavy" || name === "relay-down") {
      this.transientDuck = Math.max(this.transientDuck, clamp01(g * 1.1));
    } else if (name.startsWith("fire-") || name === "crash" || name === "radio" || name === "suspension-bottom") {
      this.transientDuck = Math.max(this.transientDuck, clamp01(g * (name.startsWith("fire-") ? 0.85 : 0.7)));
    }

    const locked = lockRate || name.startsWith("reload");
    const jitter = name.startsWith("fire") ? 0.92 + Math.random() * 0.16 : 0.95 + Math.random() * 0.1;
    const src = new AudioBufferSourceNode(ctx, { buffer: list[Math.floor(Math.random() * list.length)]!, playbackRate: locked ? rate : rate * jitter });
    const vol = new GainNode(ctx, { gain: g });
    let node: AudioNode = src;
    if (cut) node = node.connect(new BiquadFilterNode(ctx, { type: "lowpass", frequency: cut, Q: 0.3 }));
    if (p) node = node.connect(new StereoPannerNode(ctx, { pan }));
    node.connect(vol).connect(this.bus[busOf(name)]);
    const tail = name.startsWith("fire-") ? this.gunTail(ctx, vol, name) : null;
    this.voices++;
    src.onended = () => {
      this.voices--;
      vol.disconnect();
      tail?.();
    };
    src.start(audioWhen(ctx));
  }

  /** Environment tail: open beach is short, jungle is soft, city slaps, caves already echo. */
  private gunTail(ctx: AudioContext, vol: GainNode, name: string): () => void {
    const city = this.place === "city";
    const jungle = this.place === "rainforest";
    const cave = this.under > 0.35;
    const delay = new DelayNode(ctx, { delayTime: cave ? 0.19 : city ? 0.15 : jungle ? 0.11 : 0.072, maxDelayTime: 0.4 });
    const tone = new BiquadFilterNode(ctx, { type: "lowpass", frequency: cave ? 1400 : city ? 1800 : jungle ? 2000 : 2800, Q: 0.4 });
    const wet = new GainNode(ctx, { gain: (cave ? 0.34 : city ? 0.26 : jungle ? 0.3 : 0.24) * (name === "fire-rifle" ? 1.35 : 1) });
    vol.connect(delay).connect(tone).connect(wet).connect(this.bus.sfx);
    return () => {
      delay.disconnect();
      tone.disconnect();
      wet.disconnect();
    };
  }

  listener(p: { x: number; y: number; z: number }, yaw: number): void {
    this.ear = { x: p.x, y: p.y, z: p.z, yaw };
    const ctx = this.ctx;
    if (!ctx) return;
    const listener = ctx.listener;
    const t = ctx.currentTime;
    const fx = -Math.sin(yaw);
    const fz = -Math.cos(yaw);
    if (listener.positionX) {
      listener.positionX.setTargetAtTime(p.x, t, 0.02);
      listener.positionY.setTargetAtTime(p.y, t, 0.02);
      listener.positionZ.setTargetAtTime(p.z, t, 0.02);
      listener.forwardX.setTargetAtTime(fx, t, 0.02);
      listener.forwardY.setTargetAtTime(0, t, 0.02);
      listener.forwardZ.setTargetAtTime(fz, t, 0.02);
      listener.upX.setTargetAtTime(0, t, 0.02);
      listener.upY.setTargetAtTime(1, t, 0.02);
      listener.upZ.setTargetAtTime(0, t, 0.02);
    } else {
      listener.setPosition(p.x, p.y, p.z);
      listener.setOrientation(fx, 0, fz, 0, 1, 0);
    }
  }

  update(dt: number, s: AudioScene): void {
    const preview = oceanMix({
      sea: s.sea,
      under: s.under,
      engineEnergy: 0,
      transientDuck: this.transientDuck,
      voiceActive: this.voiceDuck < 1,
      occlusion: s.seaOcclusion ?? 0,
    });
    this.lastOcean = { gain: preview.gain, cutoffHz: preview.cutoffHz, pan: s.seaPan ?? 0 };
    const ctx = this.ctx;
    if (ctx?.state !== "running") return;
    this.barkSpace = s.under > 0.45 || s.biome === "city" ? "city" : s.biome === "rainforest" ? "jungle" : "open";
    this.voicePlayer.setBarkSpace(this.barkSpace);
    const t = ctx.currentTime;
    this.place = s.biome;
    this.under = s.under;
    const out = 1 - s.under;
    const here = BIOMES[s.biome].sound;
    const inland = 1 - clamp01(s.sea);
    const level: Record<Bed, number> = {
      wind: Math.max(out * here.wind * (0.45 + s.wind * 0.55), out * inland * 0.16),
      rain: Math.max(out * Math.min(1.2, s.rain) ** 0.7 * 0.75, s.under > 0.05 && s.under < 0.95 ? s.rain * 0.12 : 0),
      night: out * s.night * (1 - Math.min(1, s.rain * 1.6)) * here.night,
      sea: 0,
      jungle: Math.max(out * (1 - s.night * 0.55) * here.jungle, out * inland * here.jungle * 0.35),
      city: Math.max(out * (s.won ? 0 : here.city), out * inland * here.city),
      lava: Math.max(out * s.lava, s.under * 0.12) * 0.9,
      cave: s.under * 0.8,
    };
    for (const b of BEDS) if (b !== "sea") this.beds.get(b)!.gain.setTargetAtTime(level[b], t, 0.9);
    this.world.frequency.setTargetAtTime(s.submerged ? 420 : s.low ? 3200 : 18000, t, 0.12);
    this.echo.gain.setTargetAtTime(s.under * 0.5, t, 0.3);
    this.vehicleBank?.setCave(s.under > 0.45);
    this.score?.update({ biome: s.under > 0.5 ? UNDERGROUND : s.biome, heat: s.heat, alert: s.alert, won: s.won, night: s.night });
    if (s.low && this.levels.heartbeat) {
      this.heartbeat -= dt;
      if (this.heartbeat <= 0) {
        this.heartbeat = 0.85;
        this.play("land", null, 0.6);
      }
    }

    const list = s.vehicles ?? (s.engine ? [s.engine] : []);
    const voiceInputs: VehicleVoiceInput[] = list.map((e, idx) => {
      const dx = e.x - this.ear.x;
      const dy = e.y - this.ear.y;
      const dz = e.z - this.ear.z;
      const d = e.mine ? 0 : Math.hypot(dx, dy, dz);
      const right = dx * Math.cos(this.ear.yaw) - dz * Math.sin(this.ear.yaw);
      const pan = e.mine ? 0 : clamp((right / Math.max(4, d)) * 0.85, -1, 1);
      return {
        id: e.id ?? `veh-${idx}-${e.kind}`,
        kind: e.kind,
        speed: e.speed ?? Math.abs(e.forwardSpeed ?? e.rpm * 34),
        forwardSpeed: e.forwardSpeed ?? e.rpm * 34,
        throttle: e.load,
        brake: e.brake ?? 0,
        boost: e.boost,
        slipRatio: e.slip,
        surface: e.surface ?? "road",
        airborne: e.airborne ?? false,
        mine: e.mine,
        distance: d,
        relativeSpeed: e.relativeSpeed ?? 0,
        pan,
      };
    });

    const engineEnergy = this.vehicleBank?.update(dt, voiceInputs) ?? 0;

    // Smoothly decay transient ducking and duck the adaptive score beneath loud engines/impacts/voices.
    this.transientDuck = Math.max(0, this.transientDuck - dt * 0.9);
    const ocean = oceanMix({
      sea: s.sea,
      under: s.under,
      engineEnergy: engineEnergy * this.levels.engineVolume,
      transientDuck: this.transientDuck,
      voiceActive: this.voiceDuck < 1,
      occlusion: s.seaOcclusion ?? 0,
    });
    this.lastOcean = { gain: ocean.gain, cutoffHz: ocean.cutoffHz, pan: s.seaPan ?? 0 };
    this.beds.get("sea")!.gain.setTargetAtTime(ocean.gain, t, ocean.gain < 0.02 ? 0.18 : 0.45);
    this.seaFilter?.frequency.setTargetAtTime(ocean.cutoffHz, t, 0.28);
    this.seaPan?.pan.setTargetAtTime(clamp(s.seaPan ?? 0, -1, 1), t, 0.22);
    const duckEnergy = Math.max(this.transientDuck, engineEnergy * 0.55 * this.levels.engineVolume);
    const vehicleDuck = computeDuckingFactor(duckEnergy, 7.5);
    const scoreDuck = Math.min(vehicleDuck, this.voiceDuck);
    this.score?.setDuck(scoreDuck, duckEnergy > 0.2 || this.voiceDuck < 1 ? 0.08 : 0.42);
  }

  oceanDebug(): { gain: number; cutoffHz: number; pan: number } {
    return this.lastOcean;
  }

  /** Title screen: shore-driven sea and the slow score. */
  idle(sea = 1, seaPan = 0, seaOcclusion = 0): void {
    this.update(0.016, { biome: "coast", under: 0, submerged: 0, night: 0, heat: 0, alert: 0, sea, seaPan, seaOcclusion, lava: 0, won: false, low: false, rain: 0, wind: 1, engine: null, vehicles: [] });
  }

  hush(): void {
    this.vehicleBank?.hush();
    this.voicePlayer.stop();
    this.score?.setDuck(1, 0.2);
  }
}
