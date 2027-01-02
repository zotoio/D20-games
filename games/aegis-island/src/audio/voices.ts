import { publicAssetUrl } from "@demos/render";
import { z } from "zod";
import { RADIO, RELAY_RADIO, type RadioLine } from "../content/story/index.ts";

const finite = z.number().finite();
const clipFile = z.string().regex(/^(?:npc|radio|bark)\/[A-Za-z0-9._-]+\.mp3$/);

const voiceSpeakerSchema = z.strictObject({
  speakerId: z.string().min(1).max(64),
  name: z.string().min(1).max(80),
  role: z.string().min(1).max(120),
  style: z.string().min(1).max(240),
});

const voiceClipSchema = z.strictObject({
  file: clipFile,
  character: z.string().min(1).max(32),
  speakerId: z.string().min(1).max(64),
  kind: z.enum(["dialogue", "radio", "bark"]),
  radioBaked: z.boolean().optional(),
  duration: finite.positive().max(120),
  bytes: z.number().int().positive().max(2_000_000),
  lufs: finite.min(-40).max(0),
  peakDbfs: finite.min(-80).max(0),
  truePeakDbfs: finite.min(-80).max(0),
  rmsDbfs: finite.min(-80).max(0),
  text: z.string().min(1).max(800),
});

/** Strict schema for the fetched voice manifest. Unknown keys and malformed clips are rejected. */
export const voiceManifestSchema = z
  .strictObject({
    version: z.literal(1),
    model: z.string().min(1).max(160),
    license: z.string().min(1).max(80),
    baseModelLicenseNote: z.string().min(1).max(600).optional(),
    barkModel: z.string().min(1).max(160).optional(),
    barkLicense: z.string().min(1).max(80).optional(),
    barkModelVersion: z.string().min(1).max(80).optional(),
    instructSupported: z.boolean(),
    expressiveTagsSupported: z.boolean().optional(),
    fallbackModel: z.string().min(1).max(160).optional(),
    radioBaked: z.boolean().optional(),
    format: z.literal("mp3"),
    sampleRate: z.literal(24000),
    targetLufs: finite.min(-40).max(0),
    truePeakLimitDbfs: finite.min(-12).max(0),
    totalClips: z.number().int().positive().max(800),
    totalBytes: z.number().int().positive().max(24_000_000),
    totalDuration: finite.positive().max(3600),
    speakers: z.record(z.string().min(1).max(32), voiceSpeakerSchema),
    clips: z.record(z.string().min(1).max(80), voiceClipSchema),
  })
  .refine((m) => Object.keys(m.clips).length === m.totalClips, { message: "totalClips must match clips" });

export type VoiceSpeakerMeta = z.infer<typeof voiceSpeakerSchema>;
export type VoiceClipMeta = z.infer<typeof voiceClipSchema>;
export type VoiceManifest = z.infer<typeof voiceManifestSchema>;

/** Parse network/file JSON into a voice manifest, or `null` when the payload is not ours. */
export function parseVoiceManifest(data: unknown): VoiceManifest | null {
  const parsed = voiceManifestSchema.safeParse(data);
  return parsed.success ? parsed.data : null;
}

export interface VoicePlayOptions {
  channel: "dialogue" | "radio";
  /** Apply radio bandpass shaping on playback (human comms vs clinical AI). */
  radio?: "human" | "aegis";
  /** Stereo pan −1..1 for spatial barks. */
  pan?: number;
  gain?: number;
  /** World position. When set, the clip is HRTF-panned from the speaker. */
  spatial?: { x: number; y: number; z: number };
  /** Short environment send for spatial barks. */
  reverb?: BarkSpace;
}

export type BarkSpace = "open" | "jungle" | "city";

const MANIFEST_REL_PATH = "assets/audio/voices/manifest.json";
const VOICE_BASE_PATH = "assets/audio/voices/";

const radioByRef = new WeakMap<RadioLine, string>();
const radioByText = new Map<string, string>();

for (const [relayId, entries] of Object.entries(RELAY_RADIO)) {
  entries.forEach((line, idx) => {
    const id = `radio:relay:${relayId}:${idx}`;
    radioByRef.set(line, id);
    radioByText.set(`${line.from.trim().toLowerCase()}|${line.text}`, id);
  });
}

for (const [key, entries] of Object.entries(RADIO)) {
  entries.forEach((line, idx) => {
    const id = `radio:${key}:${idx}`;
    radioByRef.set(line, id);
    radioByText.set(`${line.from.trim().toLowerCase()}|${line.text}`, id);
  });
}

export function npcClipId(npcId: string, nodeId: string): string {
  return `npc:${npcId}:${nodeId}`;
}

export function radioClipId(line: RadioLine): string | null {
  return radioByRef.get(line) ?? radioByText.get(`${line.from.trim().toLowerCase()}|${line.text}`) ?? null;
}

/** Gentle tanh soft-clipper curve for warm handheld radio comms. */
function makeWarmCurve(amount: number, n = 256): Float32Array<ArrayBuffer> {
  const buf = new ArrayBuffer(n * 4);
  const curve = new Float32Array(buf);
  const norm = Math.tanh(amount);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    curve[i] = Math.tanh(x * amount) / norm;
  }
  return curve;
}

interface ActiveSlot {
  source: AudioBufferSourceNode;
  cleanup: () => void;
}

/**
 * Lazy-loaded, cached Web Audio player for pre-rendered NPC dialogue & radio voices.
 * Gracefully degrades to silent subtitles if fetching/decoding fails or audio is muted.
 */
export class Voices {
  private readonly getCtx: () => AudioContext | null;
  private readonly getDest: () => AudioNode | null;
  private readonly onDuck: (active: boolean) => void;
  private readonly buffers = new Map<string, AudioBuffer>();
  private readonly pending = new Map<string, Promise<AudioBuffer | null>>();
  private readonly active: Partial<Record<"dialogue" | "radio", ActiveSlot>> = {};
  private readonly tokens = { dialogue: 0, radio: 0 };
  private manifestPromise: Promise<VoiceManifest | null> | null = null;
  private manifest: VoiceManifest | null = null;
  private warmCurve: Float32Array<ArrayBuffer> | null = null;
  private barkSpace: BarkSpace = "open";
  private reverb: Partial<Record<BarkSpace, { input: GainNode; wet: GainNode }>> = {};

  constructor(getCtx: () => AudioContext | null, getDest: () => AudioNode | null, onDuck: (active: boolean) => void) {
    this.getCtx = getCtx;
    this.getDest = getDest;
    this.onDuck = onDuck;
  }

  /** Kick off manifest fetch non-blockingly (safe to call multiple times). */
  preloadManifest(): Promise<VoiceManifest | null> {
    if (!this.manifestPromise) {
      this.manifestPromise = fetch(publicAssetUrl(MANIFEST_REL_PATH))
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          this.manifest = parseVoiceManifest(data);
          return this.manifest;
        })
        .catch(() => null);
    }
    return this.manifestPromise;
  }

  setBarkSpace(space: BarkSpace): void {
    this.barkSpace = space;
    const ctx = this.getCtx();
    if (!ctx) return;
    const t = ctx.currentTime;
    for (const key of ["open", "jungle", "city"] as const) {
      const bus = this.reverb[key];
      if (!bus) continue;
      const wet = key === "jungle" ? 0.28 : key === "city" ? 0.34 : 0.16;
      bus.wet.gain.setTargetAtTime(key === space ? wet : 0, t, 0.08);
    }
  }

  /** Known clip duration in seconds if the manifest has already loaded. */
  durationOf(clipId: string): number | null {
    const d = this.manifest?.clips[clipId]?.duration;
    return typeof d === "number" && Number.isFinite(d) && d > 0 ? d : null;
  }

  /** Decode every bark clip so the first shout is not waiting on fetch or decode. */
  async preloadBarks(): Promise<void> {
    const ctx = this.getCtx();
    if (!ctx) return;
    const manifest = await this.preloadManifest();
    if (!manifest) return;
    const ids = Object.keys(manifest.clips).filter((id) => id.startsWith("bark:"));
    const batch = 12;
    for (let i = 0; i < ids.length; i += batch) {
      await Promise.all(ids.slice(i, i + batch).map((id) => this.loadBuffer(id, ctx)));
    }
  }

  /** True when this clip is already decoded and can start on the same turn. */
  ready(clipId: string): boolean {
    return this.buffers.has(clipId);
  }

  private async loadBuffer(clipId: string, ctx: AudioContext): Promise<AudioBuffer | null> {
    const cached = this.buffers.get(clipId);
    if (cached) return cached;

    let req = this.pending.get(clipId);
    if (!req) {
      req = (async () => {
        const manifest = await this.preloadManifest();
        const meta = manifest?.clips[clipId];
        if (!meta) return null;
        try {
          const res = await fetch(publicAssetUrl(`${VOICE_BASE_PATH}${meta.file}`));
          if (!res.ok) return null;
          const bytes = await res.arrayBuffer();
          const buf = await ctx.decodeAudioData(bytes.slice(0));
          this.buffers.set(clipId, buf);
          return buf;
        } catch {
          return null;
        } finally {
          this.pending.delete(clipId);
        }
      })();
      this.pending.set(clipId, req);
    }
    return req;
  }

  private syncDuck(): void {
    this.onDuck(!!(this.active.dialogue || this.active.radio));
  }

  /**
   * Stops any current clip on `channel` and plays `clipId`.
   * Returns the clip duration in seconds once playback starts, or `null` if skipped/unavailable.
   */
  async play(clipId: string, opts: VoicePlayOptions): Promise<number | null> {
    const { channel } = opts;
    this.stop(channel);
    const token = ++this.tokens[channel];

    const ctx = this.getCtx();
    const dest = this.getDest();
    if (!ctx || !dest || ctx.state !== "running") return null;

    const buffer = await this.loadBuffer(clipId, ctx);
    // Drop stale request if dialogue advanced, closed, or context suspended while fetching.
    if (!buffer || token !== this.tokens[channel] || ctx.state !== "running") return null;

    const src = new AudioBufferSourceNode(ctx, { buffer });
    const nodes: AudioNode[] = [];
    let tail: AudioNode = src;

    const meta = this.manifest?.clips[clipId];
    const radioAlreadyBaked = Boolean(meta?.radioBaked ?? this.manifest?.radioBaked);
    if (opts.radio && !radioAlreadyBaked) {
      const hp = new BiquadFilterNode(ctx, {
        type: "highpass",
        frequency: opts.radio === "aegis" ? 220 : 280,
        Q: 0.85,
      });
      const lp = new BiquadFilterNode(ctx, {
        type: "lowpass",
        frequency: opts.radio === "aegis" ? 4500 : 3400,
        Q: 0.75,
      });
      const peak = new BiquadFilterNode(ctx, {
        type: "peaking",
        frequency: opts.radio === "aegis" ? 2200 : 1750,
        Q: 1.2,
        gain: opts.radio === "aegis" ? 1.5 : 3.0,
      });
      nodes.push(hp, lp, peak);
      tail = tail.connect(hp).connect(lp).connect(peak);

      if (opts.radio === "human") {
        this.warmCurve ??= makeWarmCurve(1.65);
        const shaper = new WaveShaperNode(ctx, { curve: this.warmCurve, oversample: "2x" });
        const trim = new GainNode(ctx, { gain: 0.92 });
        nodes.push(shaper, trim);
        tail = tail.connect(shaper).connect(trim);
      }
    }

    const gain = new GainNode(ctx, { gain: opts.gain ?? 1 });
    nodes.push(gain);
    tail = tail.connect(gain);
    if (opts.spatial) {
      const panner = new PannerNode(ctx, {
        panningModel: "HRTF",
        distanceModel: "inverse",
        refDistance: 2.4,
        maxDistance: 90,
        rolloffFactor: 1.05,
        coneInnerAngle: 360,
        coneOuterAngle: 360,
      });
      panner.positionX.value = opts.spatial.x;
      panner.positionY.value = opts.spatial.y;
      panner.positionZ.value = opts.spatial.z;
      nodes.push(panner);
      tail = tail.connect(panner);
      const send = new GainNode(ctx, { gain: 0.22 });
      nodes.push(send);
      tail.connect(send);
      send.connect(this.reverbBus(ctx, dest, opts.reverb ?? this.barkSpace).input);
    } else if (opts.pan !== undefined && Number.isFinite(opts.pan)) {
      const panner = new StereoPannerNode(ctx, { pan: Math.max(-1, Math.min(1, opts.pan)) });
      nodes.push(panner);
      tail = tail.connect(panner);
    }
    tail.connect(dest);

    let cleaned = false;
    const cleanup = () => {
      if (cleaned) return;
      cleaned = true;
      if (this.active[channel]?.source === src) delete this.active[channel];
      try {
        src.disconnect();
      } catch {
        // Already disconnected.
      }
      for (const n of nodes) {
        try {
          n.disconnect();
        } catch {
          // Already disconnected.
        }
      }
      this.syncDuck();
    };

    src.onended = cleanup;
    this.active[channel] = { source: src, cleanup };
    this.syncDuck();
    try {
      src.start(ctx.currentTime);
    } catch {
      cleanup();
      return null;
    }
    return buffer.duration;
  }

  /** Stops the active line on one channel, or all channels if omitted. */
  stop(channel?: "dialogue" | "radio"): void {
    const channels: ("dialogue" | "radio")[] = channel ? [channel] : ["dialogue", "radio"];
    for (const ch of channels) {
      this.tokens[ch]++;
      const slot = this.active[ch];
      if (!slot) continue;
      delete this.active[ch];
      try {
        slot.source.onended = null;
        slot.source.stop();
      } catch {
        // Already stopped.
      }
      slot.cleanup();
    }
  }

  dispose(): void {
    this.stop();
    this.buffers.clear();
    this.pending.clear();
  }

  private reverbBus(ctx: AudioContext, dest: AudioNode, space: BarkSpace): { input: GainNode; wet: GainNode } {
    const existing = this.reverb[space];
    if (existing) return existing;
    const spec = space === "jungle" ? { seconds: 0.72, decay: 2.1, wet: 0.28 } : space === "city" ? { seconds: 0.95, decay: 1.7, wet: 0.34 } : { seconds: 0.38, decay: 3.1, wet: 0.16 };
    const length = Math.max(1, Math.floor(ctx.sampleRate * spec.seconds));
    const impulse = ctx.createBuffer(2, length, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const data = impulse.getChannelData(c);
      for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length) ** spec.decay;
    }
    const input = new GainNode(ctx, { gain: 1 });
    const convolver = new ConvolverNode(ctx, { buffer: impulse, disableNormalization: false });
    const wet = new GainNode(ctx, { gain: space === this.barkSpace ? spec.wet : 0 });
    input.connect(convolver).connect(wet).connect(dest);
    const bus = { input, wet };
    this.reverb[space] = bus;
    return bus;
  }
}
