import { audioWhen, createGameAudioContext } from "@demos/audio/web";
import { loadBloodKernels, setBloodWanted } from "@demos/blood-wasm";
import { clamp } from "@demos/core";
import { AUDIO_DEFAULTS, type EmotionalState, type MechanicId } from "../content/index.ts";
import type { FoleyCue, GameSettings, InteractionKind, NarrativeState, SceneSnapshot } from "../world/index.ts";
import {
  buildCharcoalGrainBuffer,
  buildClickNoiseBuffer,
  buildFeltHammerBuffer,
  buildPaperRustleBuffer,
  buildPebbleTapBuffer,
  buildPinkNoiseBuffer,
  buildWoodCreakBuffer,
  buildWoodTapBuffer,
} from "./dsp.ts";
import {
  type MenuFoleyAction,
  type OrganicFoleyLayer,
  computeDragFoleyPlan,
  computeInteractionFoleyProfile,
  computeMenuFoleyPlan,
  computeOffTargetNudgePlan,
  computeOrganicVariation,
  computeProximitySighPlan,
  computeTransitionGustPlan,
} from "./organic.ts";
import {
  type AudioEnergyBands,
  type AudioSceneContext,
  type PointerAudioTelemetry,
  SILENT_ENERGY_BANDS,
  type StemWeights,
  computeStemTargets,
  createDefaultSceneContext,
  createStemWeights,
  extractAudioSceneContext,
  resolveHarmonicPalette,
  stepStemWeights,
} from "./state.ts";

export interface FoleyContext {
  readonly screenX?: number;
  readonly interactionKind?: InteractionKind;
  readonly progress?: number;
}

export interface AudioDiagnostics {
  readonly running: boolean;
  readonly muted: boolean;
  readonly masterVolume: number;
  readonly ambientIntensity: number;
  readonly activeEmotion: EmotionalState;
  readonly activeScene: MechanicId;
  readonly activeKeyId: string;
  readonly stemWeights: StemWeights;
  readonly rewindCount: number;
  readonly strayVoices: number;
  readonly crossPatchedCount: number;
  readonly activeOrbitVoices: number;
  readonly foleyEvents: number;
  readonly lastFoleyLayer: OrganicFoleyLayer | null;
  readonly lastPitchCents: number;
  readonly dragActive: boolean;
  readonly dragGain: number;
  readonly proxGain: number;
  readonly energy: AudioEnergyBands;
  readonly bedVoices?: number;
  readonly ducked: boolean;
  readonly masterGain: number;
}

/** Help overlay ducks the master to this fraction of the player's volume. */
export const HELP_DUCK_RATIO = 0.38;
export const HELP_DUCK_TAU = 0.14;

export function helpDuckMasterTarget(volume: number, muted: boolean, ducked: boolean, ambientIntensity = 1): number {
  if (muted || ambientIntensity <= 0.001) return 0;
  return volume * (ducked ? HELP_DUCK_RATIO : 1);
}

interface PooledVoice {
  readonly osc: OscillatorNode;
  readonly gain: GainNode;
  readonly filter: BiquadFilterNode;
  busyUntil: number;
}

const LOOKAHEAD_SEC = 0.22;
const SCHEDULER_MS = 25;
const NOTE_INTERVAL = 1.35;
const POOL_SIZE = 8;

/**
 * Night-house score. Continuous bed runs in an AudioWorklet (or a persistent oscillator fallback).
 * Melodic notes are scheduled on audioContext.currentTime with lookahead, using pooled voices and ramped gains.
 */
export class QuietHoursAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private ambientBus: GainNode | null = null;
  private foleyGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private bedGain: GainNode | null = null;
  private rainGain: GainNode | null = null;
  private worklet: AudioWorkletNode | null = null;
  private fallbackOsc: OscillatorNode[] = [];
  private fallbackGain: GainNode | null = null;
  private voices: PooledVoice[] = [];
  private pinkBuf: AudioBuffer | null = null;
  private clickBuf: AudioBuffer | null = null;
  private feltHammerBuf: AudioBuffer | null = null;
  private paperBuf: AudioBuffer | null = null;
  private woodTapBuf: AudioBuffer | null = null;
  private pebbleBuf: AudioBuffer | null = null;
  private woodCreakBuf: AudioBuffer | null = null;
  private grainBuf: AudioBuffer | null = null;
  private rainSrc: AudioBufferSourceNode | null = null;
  private persistentSources: AudioScheduledSourceNode[] = [];

  private started = false;
  private muted = false;
  private ducked = false;
  private volume: number = AUDIO_DEFAULTS.masterVolume;
  private ambientIntensity: number = AUDIO_DEFAULTS.ambientIntensity;
  private activeEmotion: EmotionalState = "overbooked";
  private sceneCtx: AudioSceneContext = createDefaultSceneContext();
  private stemWeights: StemWeights = createStemWeights("overbooked");
  private smoothedBands: AudioEnergyBands = SILENT_ENERGY_BANDS;
  private nextNoteTime = 0;
  private noteIndex = 0;
  private schedulerId: ReturnType<typeof setInterval> | null = null;
  private foleyEvents = 0;
  private lastFoleyLayer: OrganicFoleyLayer | null = null;
  private lastPitchCents = 0;
  private lastDragActive = false;
  private lastDragGain = 0;
  private lastProxGain = 0;
  private prngSeed = 1984;
  private dragGainNode: GainNode | null = null;
  private captureDest: MediaStreamAudioDestinationNode | null = null;

  private nextRand(): number {
    this.prngSeed = (Math.imul(this.prngSeed, 1664525) + 1013904223) >>> 0;
    return this.prngSeed / 4294967296;
  }

  unlock(): void {
    if (this.started) {
      if (this.ctx?.state === "suspended") void this.ctx.resume().catch(() => {});
      return;
    }
    if (typeof window === "undefined") return;
    try {
      const ctx = createGameAudioContext();
      this.buildGraph(ctx);
      this.started = true;
      this.applyGraphTargets(0.08);
      this.nextNoteTime = ctx.currentTime + 0.08;
      this.startScheduler();
      void this.tryStartWorklet(ctx);
    } catch {
      this.started = false;
    }
  }

  private buildGraph(ctx: AudioContext): void {
    this.ctx = ctx;
    this.masterGain = ctx.createGain();
    this.ambientBus = ctx.createGain();
    this.foleyGain = ctx.createGain();
    this.musicGain = ctx.createGain();
    this.bedGain = ctx.createGain();
    this.rainGain = ctx.createGain();
    this.dragGainNode = ctx.createGain();

    this.masterGain.gain.value = 0;
    this.ambientBus.gain.value = 0;
    this.foleyGain.gain.value = 0;
    this.musicGain.gain.value = 0;
    this.bedGain.gain.value = 0;
    this.rainGain.gain.value = 0;
    this.dragGainNode.gain.value = 0;

    this.ambientBus.connect(this.masterGain);
    this.musicGain.connect(this.ambientBus);
    this.bedGain.connect(this.musicGain);
    this.rainGain.connect(this.ambientBus);
    this.foleyGain.connect(this.masterGain);
    this.dragGainNode.connect(this.foleyGain);
    this.masterGain.connect(ctx.destination);

    this.pinkBuf = buildPinkNoiseBuffer(ctx);
    this.clickBuf = buildClickNoiseBuffer(ctx);
    this.feltHammerBuf = buildFeltHammerBuffer(ctx);
    this.paperBuf = buildPaperRustleBuffer(ctx);
    this.woodTapBuf = buildWoodTapBuffer(ctx);
    this.pebbleBuf = buildPebbleTapBuffer(ctx);
    this.woodCreakBuf = buildWoodCreakBuffer(ctx);
    this.grainBuf = buildCharcoalGrainBuffer(ctx);

    this.voices = [];
    for (let i = 0; i < POOL_SIZE; i++) {
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.value = 220;
      filter.type = "lowpass";
      filter.frequency.value = 1800;
      gain.gain.value = 0;
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.musicGain);
      osc.start(audioWhen(ctx));
      this.voices.push({ osc, gain, filter, busyUntil: 0 });
      this.persistentSources.push(osc);
    }

    this.startFallbackBed(ctx);
    this.startRainLoop(ctx);
  }

  private startFallbackBed(ctx: AudioContext): void {
    this.fallbackGain = ctx.createGain();
    this.fallbackGain.gain.value = 0.22;
    this.fallbackGain.connect(this.bedGain!);
    const freqs = [73.42, 110.0, 146.83];
    this.fallbackOsc = freqs.map((hz, i) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = i === 0 ? "sine" : "triangle";
      osc.frequency.value = hz;
      g.gain.value = i === 0 ? 0.18 : 0.08;
      osc.connect(g);
      g.connect(this.fallbackGain!);
      osc.start(audioWhen(ctx));
      this.persistentSources.push(osc);
      return osc;
    });
  }

  private startRainLoop(ctx: AudioContext): void {
    if (!this.pinkBuf || !this.rainGain) return;
    const src = ctx.createBufferSource();
    src.buffer = this.pinkBuf;
    src.loop = true;
    const filt = ctx.createBiquadFilter();
    filt.type = "bandpass";
    filt.frequency.value = 1800;
    filt.Q.value = 0.7;
    src.connect(filt);
    filt.connect(this.rainGain);
    src.start(audioWhen(ctx));
    this.rainSrc = src;
    this.persistentSources.push(src);
  }

  private async tryStartWorklet(ctx: AudioContext): Promise<void> {
    if (!ctx.audioWorklet || typeof AudioWorkletNode === "undefined") return;
    try {
      const playRoot = window.location.pathname.includes("/play")
        ? window.location.pathname.slice(0, window.location.pathname.indexOf("/play") + 1)
        : "/";
      await ctx.audioWorklet.addModule(new URL("bed-processor.js", `${window.location.origin}${playRoot}`));
      if (this.ctx !== ctx || !this.bedGain) return;
      const node = new AudioWorkletNode(ctx, "quiet-hours-bed");
      node.connect(this.bedGain);
      this.worklet = node;
      if (this.fallbackGain) {
        this.fallbackGain.gain.setTargetAtTime(0, ctx.currentTime, 0.08);
      }
      this.postBedParams();
    } catch {
      // Fallback oscillators already running.
    }
  }

  private postBedParams(): void {
    if (!this.worklet) return;
    const pal = resolveHarmonicPalette(this.sceneCtx.actId, this.sceneCtx.endingId);
    this.worklet.port.postMessage({
      rain: this.sceneCtx.rainLevel,
      warmth: pal.warmth,
      breeze: 0.16 + this.sceneCtx.progress * 0.12,
    });
  }

  private startScheduler(): void {
    if (this.schedulerId !== null) return;
    this.schedulerId = setInterval(() => this.scheduleLookahead(), SCHEDULER_MS);
  }

  private scheduleLookahead(): void {
    const ctx = this.ctx;
    if (!ctx || !this.started) return;
    const horizon = ctx.currentTime + LOOKAHEAD_SEC;
    while (this.nextNoteTime < horizon) {
      if (this.nextNoteTime >= ctx.currentTime - 0.01) {
        this.scheduleNote(this.nextNoteTime);
      }
      this.nextNoteTime += NOTE_INTERVAL * (0.92 + this.nextRand() * 0.16);
    }
  }

  private scheduleNote(when: number): void {
    const ctx = this.ctx;
    if (!ctx || this.muted || this.ambientIntensity <= 0.001) return;
    const pal = resolveHarmonicPalette(this.sceneCtx.actId, this.sceneCtx.endingId);
    const scale = pal.melodyScale;
    const hz = scale[this.noteIndex % scale.length]!;
    this.noteIndex += 1;
    const voice = this.voices.find((v) => v.busyUntil <= when) ?? this.voices[0];
    if (!voice) return;
    const dur = 1.15;
    voice.osc.frequency.setTargetAtTime(hz, when, 0.01);
    voice.filter.frequency.setTargetAtTime(900 + pal.warmth * 1400, when, 0.04);
    const peak = 0.045 * this.ambientIntensity * (0.55 + pal.warmth * 0.45);
    voice.gain.gain.cancelScheduledValues(when);
    voice.gain.gain.setTargetAtTime(0.0001, when, 0.01);
    voice.gain.gain.setTargetAtTime(peak, when + 0.02, 0.05);
    voice.gain.gain.setTargetAtTime(0.0001, when + dur * 0.55, 0.18);
    voice.busyUntil = when + dur;
  }

  private ramp(param: AudioParam | undefined, value: number, tau: number): void {
    if (!param || !this.ctx) return;
    param.setTargetAtTime(value, this.ctx.currentTime, tau);
  }

  private applyGraphTargets(tau: number): void {
    const silent = this.muted || this.ambientIntensity <= 0.001;
    const master = helpDuckMasterTarget(this.volume, this.muted, this.ducked, this.ambientIntensity);
    this.ramp(this.masterGain?.gain, master, this.ducked ? HELP_DUCK_TAU : tau);
    this.ramp(this.ambientBus?.gain, silent ? 0 : this.ambientIntensity, tau);
    this.ramp(this.foleyGain?.gain, this.muted ? 0 : 0.9, tau);
    this.ramp(this.musicGain?.gain, silent ? 0 : 0.72, tau);
    this.ramp(this.bedGain?.gain, silent ? 0 : 0.55, tau);
    this.ramp(this.rainGain?.gain, silent ? 0 : 0.08 + this.sceneCtx.rainLevel * 0.22, tau);
    this.postBedParams();
  }

  applySettings(settings: GameSettings): void {
    this.muted = settings.muted;
    this.volume = settings.masterVolume;
    this.ambientIntensity = settings.ambientIntensity;
    setBloodWanted(settings.bloodWasm);
    if (settings.bloodWasm) {
      void loadBloodKernels().then(() => {
        if (this.ctx) this.pinkBuf = buildPinkNoiseBuffer(this.ctx);
      });
    } else if (this.ctx) {
      this.pinkBuf = buildPinkNoiseBuffer(this.ctx);
    }
    this.applyGraphTargets(0.08);
  }

  setDucked(ducked: boolean): void {
    if (this.ducked === ducked) return;
    this.ducked = ducked;
    this.ramp(
      this.masterGain?.gain,
      helpDuckMasterTarget(this.volume, this.muted, this.ducked, this.ambientIntensity),
      HELP_DUCK_TAU,
    );
  }

  setEmotion(emotion: EmotionalState): void {
    this.activeEmotion = emotion;
  }

  syncScene(
    snapshot: SceneSnapshot,
    state: NarrativeState,
    pointer?: PointerAudioTelemetry,
    isEnding = false,
  ): void {
    this.sceneCtx = extractAudioSceneContext(snapshot, state, pointer, isEnding);
    this.activeEmotion = this.sceneCtx.emotion;
    this.applyGraphTargets(0.12);
  }

  triggerChoiceBloom(_honest: boolean, _truthsSpoken: number): void {
    this.playFoley("bloom");
  }

  playCompletionFlourish(_screenX = 0.5): void {
    this.playFoley("bloom");
  }

  playBeckonCue(_screenX: number, _hintStep = 0): void {
    this.playPooledChime(392, 0.04);
  }

  updateDragFoley(
    velocity: number,
    screenX: number,
    down: boolean,
    interactionKind: InteractionKind = "tap",
  ): void {
    const plan = computeDragFoleyPlan(velocity, screenX, down, interactionKind, this.ambientIntensity, this.muted);
    this.lastDragActive = plan.active;
    this.lastDragGain = plan.masterGain;
    this.ramp(this.dragGainNode?.gain, plan.masterGain, 0.06);
  }

  updateProximityResonance(proximity: number, _screenX: number, _dragging: boolean): void {
    const plan = computeProximitySighPlan(
      proximity,
      0.5,
      true,
      this.sceneCtx.actId,
      this.sceneCtx.endingId,
      this.ambientIntensity,
      this.muted,
    );
    this.lastProxGain = plan.gain;
  }

  playHoverSigh(_screenX: number, _interactionKind: InteractionKind = "tap"): void {
    if (this.muted || this.ambientIntensity <= 0.001) return;
    this.playPooledChime(329.63, 0.025);
  }

  playGentleNudge(_screenX: number): void {
    const plan = computeOffTargetNudgePlan(
      0.4,
      this.sceneCtx.actId,
      this.sceneCtx.endingId,
      computeOrganicVariation(this.prngSeed),
      this.ambientIntensity,
      this.muted,
    );
    if (plan.active) this.playFoley("brush");
  }

  playHarmonicLift(_screenX: number, stepIndex = 0, _interactionKind: InteractionKind = "tap"): void {
    if (this.muted || this.ambientIntensity <= 0.001) return;
    const pal = resolveHarmonicPalette(this.sceneCtx.actId, this.sceneCtx.endingId);
    this.playPooledChime(pal.melodyScale[stepIndex % pal.melodyScale.length]!, 0.05);
  }

  playTransitionGust(_gustStrength = 0.85, _dirX = 0.35, _actChanged = false, _suppressChord = false): void {
    const plan = computeTransitionGustPlan(0.85, 0.8, true, this.ambientIntensity, this.muted);
    if (plan.active) this.playFoley("creak");
  }

  playMenuFoley(action: MenuFoleyAction): void {
    const plan = computeMenuFoleyPlan(action, computeOrganicVariation(this.prngSeed), this.ambientIntensity, this.muted);
    if (plan.active) this.playFoley("brush");
  }

  playActRelease(): void {
    this.playFoley("bloom");
  }

  getAudioEnergy(): AudioEnergyBands {
    const pal = resolveHarmonicPalette(this.sceneCtx.actId, this.sceneCtx.endingId);
    const energy = this.muted ? 0 : clamp(0.18 + pal.warmth * 0.35 + this.sceneCtx.progress * 0.2, 0, 1);
    this.smoothedBands = {
      bass: energy * 0.7,
      mid: energy * 0.55,
      high: energy * 0.4,
      shimmer: energy * 0.3,
      energy,
    };
    return this.smoothedBands;
  }

  step(dt: number, _idleSeconds = 0, _targetHintX = 0.5, _movementEnergy = 0): void {
    this.stemWeights = stepStemWeights(this.stemWeights, this.activeEmotion, dt, AUDIO_DEFAULTS.crossfadeSeconds);
    computeStemTargets(this.stemWeights, this.ambientIntensity, this.sceneCtx);
  }

  playFoley(cue: FoleyCue, foleyCtx: FoleyContext = {}): void {
    if (!this.ctx || !this.started || this.muted || this.ambientIntensity <= 0.001) return;
    this.foleyEvents += 1;
    const variation = computeOrganicVariation(this.prngSeed);
    this.prngSeed = (this.prngSeed + 17) >>> 0;
    const profile = computeInteractionFoleyProfile(
      cue,
      foleyCtx.interactionKind ?? "tap",
      this.sceneCtx.sceneId,
      this.sceneCtx.actId,
      this.sceneCtx.endingId,
      foleyCtx.screenX ?? 0.5,
      variation,
      foleyCtx.progress ?? this.sceneCtx.progress,
    );
    this.lastFoleyLayer = profile.layer;
    this.lastPitchCents = variation.pitchCents;
    this.playPooledChime(profile.harmonicHz, 0.05);
    this.playBuffer(this.bufferForCue(cue), 0.08);
  }

  private bufferForCue(cue: FoleyCue): AudioBuffer | null {
    if (cue === "brush") return this.paperBuf ?? this.grainBuf;
    if (cue === "creak") return this.woodCreakBuf;
    if (cue === "press" || cue === "brass") return this.woodTapBuf;
    if (cue === "rain" || cue === "water") return this.pinkBuf;
    if (cue === "echo") return this.pebbleBuf;
    if (cue === "bloom") return this.feltHammerBuf;
    return this.clickBuf;
  }

  private playBuffer(buf: AudioBuffer | null, peak: number): void {
    const ctx = this.ctx;
    if (!ctx || !buf || !this.foleyGain) return;
    const src = ctx.createBufferSource();
    const g = ctx.createGain();
    src.buffer = buf;
    const now = ctx.currentTime;
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), now + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, now + Math.min(0.45, buf.duration || 0.3));
    src.connect(g);
    g.connect(this.foleyGain);
    src.start(now);
    src.stop(now + Math.min(0.5, (buf.duration || 0.3) + 0.02));
  }

  private playPooledChime(hz: number, peak: number): void {
    const ctx = this.ctx;
    if (!ctx || this.muted || this.ambientIntensity <= 0.001) return;
    const now = ctx.currentTime;
    const voice = this.voices.find((v) => v.busyUntil <= now) ?? this.voices[0];
    if (!voice) return;
    voice.osc.frequency.setTargetAtTime(hz, now, 0.008);
    voice.gain.gain.cancelScheduledValues(now);
    voice.gain.gain.setTargetAtTime(0.0001, now, 0.008);
    voice.gain.gain.setTargetAtTime(peak * (this.muted ? 0 : 1), now + 0.015, 0.03);
    voice.gain.gain.setTargetAtTime(0.0001, now + 0.28, 0.08);
    voice.busyUntil = now + 0.5;
  }

  getCaptureStream(): MediaStream | null {
    if (!this.ctx || !this.masterGain) return null;
    if (!this.captureDest) {
      this.captureDest = this.ctx.createMediaStreamDestination();
      this.masterGain.connect(this.captureDest);
    }
    return this.captureDest.stream;
  }

  get running(): boolean {
    return this.started;
  }

  getStateSummary(): AudioDiagnostics {
    const pal = resolveHarmonicPalette(this.sceneCtx.actId, this.sceneCtx.endingId);
    return {
      running: this.started,
      muted: this.muted,
      masterVolume: this.volume,
      ambientIntensity: this.ambientIntensity,
      activeEmotion: this.activeEmotion,
      activeScene: this.sceneCtx.sceneId,
      activeKeyId: pal.id,
      stemWeights: { ...this.stemWeights },
      rewindCount: this.sceneCtx.rewindCount,
      strayVoices: this.sceneCtx.strayVoices,
      crossPatchedCount: this.sceneCtx.crossPatchedCount,
      activeOrbitVoices: 0,
      foleyEvents: this.foleyEvents,
      lastFoleyLayer: this.lastFoleyLayer,
      lastPitchCents: this.lastPitchCents,
      dragActive: this.lastDragActive,
      dragGain: this.lastDragGain,
      proxGain: this.lastProxGain,
      energy: { ...this.smoothedBands },
      bedVoices: this.fallbackOsc.length + (this.rainSrc ? 1 : 0),
      ducked: this.ducked,
      masterGain: this.masterGain?.gain.value ?? 0,
    };
  }

  dispose(): void {
    if (this.schedulerId !== null) {
      clearInterval(this.schedulerId);
      this.schedulerId = null;
    }
    for (const src of this.persistentSources) {
      try {
        src.stop();
        src.disconnect();
      } catch {
        // ignore teardown errors
      }
    }
    this.persistentSources = [];
    this.voices = [];
    this.fallbackOsc = [];
    try {
      this.worklet?.disconnect();
    } catch {
      // ignore
    }
    this.worklet = null;
    this.captureDest = null;
    try {
      void this.ctx?.close();
    } catch {
      // ignore teardown errors
    }
    this.ctx = null;
    this.masterGain = null;
    this.ambientBus = null;
    this.foleyGain = null;
    this.musicGain = null;
    this.bedGain = null;
    this.rainGain = null;
    this.fallbackGain = null;
    this.dragGainNode = null;
    this.rainSrc = null;
    this.fallbackOsc = [];
    this.pinkBuf = null;
    this.clickBuf = null;
    this.feltHammerBuf = null;
    this.paperBuf = null;
    this.woodTapBuf = null;
    this.pebbleBuf = null;
    this.woodCreakBuf = null;
    this.grainBuf = null;
    this.smoothedBands = SILENT_ENERGY_BANDS;
    this.started = false;
  }
}
