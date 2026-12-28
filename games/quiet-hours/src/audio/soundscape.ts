import { clamp } from "@demos/core";
import {
  AUDIO_DEFAULTS,
  type ActId,
  type EmotionalState,
  type EndingId,
  type MechanicId,
} from "../content/index.ts";
import type { DrawPrimitive, FoleyCue, GameSettings, NarrativeState, SceneSnapshot } from "../world/index.ts";
import {
  buildClickNoiseBuffer,
  buildPinkNoiseBuffer,
  buildReverseChimeBuffer,
  buildSeaCaveImpulse,
  buildStoneHallImpulse,
} from "./dsp.ts";
import {
  type HarmonicPalette,
  type MusicalGuidanceCue,
  type ScorePage,
  TITLE_PALETTE,
  computeMusicalGuidanceCue,
  pickInKeyPitch,
  pickMotifNote,
  resolveHarmonicPalette,
} from "./score.ts";
import {
  type AudioReactivityFrame,
  type AudioSceneContext,
  IDLE_POINTER_TELEMETRY,
  type MutableAudioReactivityFrame,
  type PointerAudioTelemetry,
  type StemWeights,
  analyzeAnalyserBins,
  computeChoirPolyrhythm,
  computeEchoParameters,
  computeGroundedChimeBloom,
  computeMirrorIntervals,
  computeOrbitPartials,
  computeRewindWeirdness,
  computeStemTargets,
  computeSyntheticReactivity,
  createAudioReactivityFrame,
  createDefaultSceneContext,
  createStemWeights,
  extractAudioSceneContext,
  stepStemWeights,
} from "./state.ts";

interface PannerLike {
  readonly node: AudioNode;
  setPan(value: number, time: number, tau?: number): void;
}

interface OrbitVoiceSlot {
  readonly osc: OscillatorNode;
  readonly gain: GainNode;
  readonly panner: PannerLike;
}

export interface AudioDiagnostics {
  readonly running: boolean;
  readonly muted: boolean;
  readonly masterVolume: number;
  readonly ambientIntensity: number;
  readonly activeEmotion: EmotionalState;
  readonly activeScene: MechanicId;
  readonly stemWeights: StemWeights;
  readonly rewindCount: number;
  readonly strayVoices: number;
  readonly crossPatchedCount: number;
  readonly activeOrbitVoices: number;
  readonly analyserAttached: boolean;
  readonly activeKey: string;
  readonly guidanceProximity: number;
  readonly musicBusActive: boolean;
  readonly reactivity: {
    readonly bass: number;
    readonly mid: number;
    readonly high: number;
    readonly rms: number;
    readonly transient: number;
    readonly breath: number;
    readonly live: boolean;
  };
}

const OVERBOOKED_CHORDS: readonly (readonly number[])[] = [
  [146.83, 174.61, 220.0, 261.63, 329.63], // Dm9
  [164.81, 196.0, 246.94, 293.66, 369.99], // Em9
  [110.0, 130.81, 164.81, 196.0, 246.94], // Am9
  [98.0, 116.54, 146.83, 174.61, 220.0], // Gm9
];

const CLOCKWORK_INTERVALS: readonly number[] = [0.24, 0.24, 0.19, 0.31, 0.22, 0.29];
const DISSOCIATED_CLOUD_NOTES: readonly number[] = [587.33, 659.25, 739.99, 830.61, 880.0, 1108.73];
const STORM_FOGHORN_NOTES: readonly number[] = [65.41, 73.42, 82.41, 87.31];
const GROUNDED_PIANO_NOTES: readonly number[] = [293.66, 369.99, 440.0, 493.88, 587.33, 659.25, 739.99, 440.0];

function makePanner(ctx: AudioContext): PannerLike {
  if (typeof ctx.createStereoPanner === "function") {
    const p = ctx.createStereoPanner();
    return {
      node: p,
      setPan(value: number, time: number, tau = 0.05) {
        p.pan.setTargetAtTime(clamp(value, -1, 1), time, tau);
      },
    };
  }
  const g = ctx.createGain();
  return {
    node: g,
    setPan() {
      // Mono fallback when StereoPannerNode is absent
    },
  };
}

/**
 * Multi-bus adaptive procedural WebAudio ambient soundscape & tactile foley synthesizer.
 * Features dual convolution spaces (coastal stone hall + foggy sea-cave), modulated stereo
 * tape delay with wow/flutter drift, 4 continuously morphing emotional stems, and live
 * mechanic-specific generative sound design reacting to player input & pointer velocity.
 * 100% procedural WebAudio — zero external downloads, zero spoken voice.
 */
export class QuietHoursAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private ambientBus: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private foleyGain: GainNode | null = null;
  private mechanicBus: GainNode | null = null;

  // Emotive proximity harmonic resonance & subtle ghostly wordless coastal choir breath
  private proximityOscA: OscillatorNode | null = null;
  private proximityOscB: OscillatorNode | null = null;
  private proximityFilter: BiquadFilterNode | null = null;
  private proximityGain: GainNode | null = null;
  private proximityPanner: PannerLike | null = null;
  private ghostFormantA: BiquadFilterNode | null = null;
  private ghostFormantB: BiquadFilterNode | null = null;
  private ghostChoirGain: GainNode | null = null;

  // Adaptive 5-Act + 4-Ending musical score & spatial guidance state
  private scorePage: ScorePage = "title";
  private palette: HarmonicPalette = TITLE_PALETTE;
  private guidanceCue: MusicalGuidanceCue = {
    hasTarget: false,
    targetX: 0.5,
    targetY: 0.5,
    pan: 0,
    proximity: 0,
    waitingTension: 0,
    proximityChordHz: [293.66, 440.0],
    beckonDyadHz: [369.99, 659.25],
  };
  private motifAcc = 0;
  private motifStep = 0;
  private celloAcc = 0;
  private beckonAcc = 0;
  private lastSceneProgress = 0;
  private lastReadyToResolve = false;
  private lastGuidedSceneKey = "";
  private welcomePlayed = false;

  // Pre-allocated zero-GC per-frame FFT & time-domain analysis buffers
  private freqBins = new Uint8Array(128);
  private timeBins = new Uint8Array(256);
  private readonly reactivity: MutableAudioReactivityFrame = createAudioReactivityFrame();
  private foleyImpulse = 0;
  private reactivityClock = 0;
  private lastHoverDetentTime = -1;
  private lastRustleTime = -1;

  // Spatial FX send buses
  private stoneHallSend: GainNode | null = null;
  private seaCaveSend: GainNode | null = null;
  private tapeDelaySend: GainNode | null = null;
  private tapeWowGainL: GainNode | null = null;
  private tapeWowGainR: GainNode | null = null;
  private tapeFlutterGain: GainNode | null = null;
  private tapeFbL: GainNode | null = null;
  private tapeFbR: GainNode | null = null;

  // 4 Continuous Morphing Emotional Stem gain nodes
  private stemNodes: Record<EmotionalState, GainNode> | null = null;
  private stormRainGain: GainNode | null = null;
  private airShimmerFilter: BiquadFilterNode | null = null;

  // Continuous mechanic-weirdness nodes
  private radioStaticGain: GainNode | null = null;
  private radioFilter: BiquadFilterNode | null = null;
  private radioCarrierOsc: OscillatorNode | null = null;
  private cavePresenceGain: GainNode | null = null;
  private cavePresenceFilter: BiquadFilterNode | null = null;
  private orbitSlots: OrbitVoiceSlot[] = [];

  // Shared procedural buffers & persistent source nodes for clean teardown
  private clickBuf: AudioBuffer | null = null;
  private persistentSources: AudioScheduledSourceNode[] = [];

  // Adaptive state & deterministic PRNG
  private activeEmotion: EmotionalState = "overbooked";
  private stemWeights: StemWeights = createStemWeights("overbooked");
  private sceneCtx: AudioSceneContext = createDefaultSceneContext("overbooked");
  private started = false;
  private muted = false;
  private volume: number = AUDIO_DEFAULTS.masterVolume;
  private ambientIntensity: number = AUDIO_DEFAULTS.ambientIntensity;
  private prngSeed = 41821984;

  // Generative scheduling accumulators
  private tickAcc = 0;
  private tickStep = 0;
  private pianoAcc = 0;
  private pianoStep = 0;
  private cloudAcc = 0;
  private cloudStep = 0;
  private foghornAcc = 0;
  private foghornStep = 0;
  private rainAcc = 0;
  private creakAcc = 0;
  private chimeAcc = 0;
  private chimeStep = 0;
  private watchAcc = 0;
  private pressAcc = 0;
  private pressStep = 0;
  private mirrorAcc = 0;
  private choirVoiceAccs: number[] = new Array<number>(8).fill(0);

  private nextRand(): number {
    this.prngSeed = (Math.imul(this.prngSeed, 1664525) + 1013904223) >>> 0;
    return this.prngSeed / 4294967296;
  }

  /** Unlocks/creates the full multi-bus WebAudio graph on first user gesture. */
  unlock(): void {
    if (this.started) {
      if (this.ctx?.state === "suspended") {
        void this.ctx.resume().catch(() => {});
      }
      return;
    }
    const Ctor =
      typeof window !== "undefined"
        ? (window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext)
        : undefined;
    if (!Ctor) return;
    try {
      const ctx = new Ctor();
      this.buildGraph(ctx);
      this.started = true;
      this.applyGraphTargets(0.06);
      if (ctx.state === "suspended") {
        void ctx.resume().catch(() => {});
      }
    } catch {
      this.started = false;
    }
  }

  private buildGraph(ctx: AudioContext): void {
    const pinkBuf = buildPinkNoiseBuffer(ctx);
    const clickBuf = buildClickNoiseBuffer(ctx);
    const stoneIr = buildStoneHallImpulse(ctx);
    const caveIr = buildSeaCaveImpulse(ctx);
    const sources: AudioScheduledSourceNode[] = [];

    // Master chain with gentle safety dynamics limiter
    const master = ctx.createGain();
    master.gain.value = this.muted ? 0 : this.volume;

    const outputBus: AudioNode =
      typeof ctx.createDynamicsCompressor === "function"
        ? (() => {
            const comp = ctx.createDynamicsCompressor();
            comp.threshold.value = -14;
            comp.knee.value = 18;
            comp.ratio.value = 3.2;
            comp.attack.value = 0.012;
            comp.release.value = 0.22;
            comp.connect(master);
            return comp;
          })()
        : (() => {
            const sum = ctx.createGain();
            sum.connect(master);
            return sum;
          })();
    // Master output bus -> live AnalyserNode (fftSize 256, smoothing 0.82) -> destination
    if (typeof ctx.createAnalyser === "function") {
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.82;
      master.connect(analyser);
      analyser.connect(ctx.destination);
      this.analyser = analyser;
      if (this.freqBins.length !== analyser.frequencyBinCount) {
        this.freqBins = new Uint8Array(analyser.frequencyBinCount);
      }
      if (this.timeBins.length !== analyser.fftSize) {
        this.timeBins = new Uint8Array(analyser.fftSize);
      }
    } else {
      master.connect(ctx.destination);
      this.analyser = null;
    }

    // Core mix buses
    const ambientBus = ctx.createGain();
    ambientBus.gain.value = AUDIO_DEFAULTS.musicVolume;
    const musicBus = ctx.createGain();
    musicBus.gain.value = AUDIO_DEFAULTS.musicVolume * 1.12;
    const foleyGain = ctx.createGain();
    foleyGain.gain.value = AUDIO_DEFAULTS.foleyVolume;
    const mechanicBus = ctx.createGain();
    mechanicBus.gain.value = AUDIO_DEFAULTS.musicVolume * 0.92;

    ambientBus.connect(outputBus);
    musicBus.connect(outputBus);
    foleyGain.connect(outputBus);
    mechanicBus.connect(outputBus);

    // 1. Warm coastal stone hall ConvolverNode bus
    const stoneHallSend = ctx.createGain();
    stoneHallSend.gain.value = 0.36;
    const stoneConvolver = ctx.createConvolver();
    stoneConvolver.buffer = stoneIr;
    const stoneReturn = ctx.createGain();
    stoneReturn.gain.value = 0.38;
    stoneHallSend.connect(stoneConvolver);
    stoneConvolver.connect(stoneReturn);
    stoneReturn.connect(outputBus);

    // 2. Long foggy sea-cave ConvolverNode bus
    const seaCaveSend = ctx.createGain();
    seaCaveSend.gain.value = 0.25;
    const caveConvolver = ctx.createConvolver();
    caveConvolver.buffer = caveIr;
    const caveReturn = ctx.createGain();
    caveReturn.gain.value = 0.34;
    seaCaveSend.connect(caveConvolver);
    caveConvolver.connect(caveReturn);
    caveReturn.connect(outputBus);

    // 3. Modulated stereo cross-coupled tape-delay with wow + flutter pitch drift
    const tapeDelaySend = ctx.createGain();
    tapeDelaySend.gain.value = 0.24;
    const delayL = ctx.createDelay(1.2);
    const delayR = ctx.createDelay(1.2);
    delayL.delayTime.value = 0.29;
    delayR.delayTime.value = 0.41;

    const tapeFilterL = ctx.createBiquadFilter();
    tapeFilterL.type = "lowpass";
    tapeFilterL.frequency.value = 1350;
    const tapeFilterR = ctx.createBiquadFilter();
    tapeFilterR.type = "lowpass";
    tapeFilterR.frequency.value = 1150;

    const tapeFbL = ctx.createGain();
    const tapeFbR = ctx.createGain();
    tapeFbL.gain.value = 0.28;
    tapeFbR.gain.value = 0.28;

    const tapePanL = makePanner(ctx);
    const tapePanR = makePanner(ctx);
    tapePanL.setPan(-0.74, ctx.currentTime, 0.01);
    tapePanR.setPan(0.74, ctx.currentTime, 0.01);

    const tapeReturn = ctx.createGain();
    tapeReturn.gain.value = 0.34;

    tapeDelaySend.connect(delayL);
    tapeDelaySend.connect(delayR);
    delayL.connect(tapeFilterL);
    delayR.connect(tapeFilterR);
    // Cross-feed L -> R and R -> L for swirling stereo tape echoes
    tapeFilterL.connect(tapeFbL);
    tapeFbL.connect(delayR);
    tapeFilterR.connect(tapeFbR);
    tapeFbR.connect(delayL);
    tapeFilterL.connect(tapePanL.node);
    tapeFilterR.connect(tapePanR.node);
    tapePanL.node.connect(tapeReturn);
    tapePanR.node.connect(tapeReturn);
    tapeReturn.connect(outputBus);
    tapeReturn.connect(stoneHallSend);

    // Wow LFO (0.31 Hz) & Flutter LFO (5.3 Hz) modulating delayTime in stereo opposition
    const wowLfo = ctx.createOscillator();
    wowLfo.type = "sine";
    wowLfo.frequency.value = 0.31;
    const wowGainL = ctx.createGain();
    const wowGainR = ctx.createGain();
    wowGainL.gain.value = 0.0022;
    wowGainR.gain.value = -0.0022;
    wowLfo.connect(wowGainL);
    wowLfo.connect(wowGainR);
    wowGainL.connect(delayL.delayTime);
    wowGainR.connect(delayR.delayTime);
    wowLfo.start();
    sources.push(wowLfo);

    const flutterLfo = ctx.createOscillator();
    flutterLfo.type = "triangle";
    flutterLfo.frequency.value = 5.3;
    const flutterGain = ctx.createGain();
    flutterGain.gain.value = 0.00045;
    flutterLfo.connect(flutterGain);
    flutterGain.connect(delayL.delayTime);
    flutterGain.connect(delayR.delayTime);
    flutterLfo.start();
    sources.push(flutterLfo);

    // Pointer-reactive coastal air shimmer filter feeding FX subtly
    const airNoise = ctx.createBufferSource();
    airNoise.buffer = pinkBuf;
    airNoise.loop = true;
    const airShimmerFilter = ctx.createBiquadFilter();
    airShimmerFilter.type = "bandpass";
    airShimmerFilter.frequency.value = 820;
    airShimmerFilter.Q.value = 1.6;
    const airGain = ctx.createGain();
    airGain.gain.value = 0.014;
    airNoise.connect(airShimmerFilter);
    airShimmerFilter.connect(airGain);
    airGain.connect(ambientBus);
    airGain.connect(stoneHallSend);
    airNoise.start();
    sources.push(airNoise);

    // =========================================================================
    // STEM 1: OVERBOOKED — Muted press-room sub-pulse + tight bandpass static
    // =========================================================================
    const stemOverbooked = ctx.createGain();
    stemOverbooked.gain.value = 0;
    stemOverbooked.connect(ambientBus);
    stemOverbooked.connect(stoneHallSend);

    const pressOscSub = ctx.createOscillator();
    pressOscSub.type = "sine";
    pressOscSub.frequency.value = 55.0; // A1
    const pressOscBody = ctx.createOscillator();
    pressOscBody.type = "triangle";
    pressOscBody.frequency.value = 110.0; // A2
    const pressFilter = ctx.createBiquadFilter();
    pressFilter.type = "lowpass";
    pressFilter.frequency.value = 195;
    pressFilter.Q.value = 1.4;
    const pressPulseGain = ctx.createGain();
    pressPulseGain.gain.value = 0.068;

    const pressLfo = ctx.createOscillator();
    pressLfo.type = "sine";
    pressLfo.frequency.value = 1.47; // off-kilter restless pulse
    const pressLfoDepth = ctx.createGain();
    pressLfoDepth.gain.value = 0.024;
    pressLfo.connect(pressLfoDepth);
    pressLfoDepth.connect(pressPulseGain.gain);

    pressOscSub.connect(pressFilter);
    pressOscBody.connect(pressFilter);
    pressFilter.connect(pressPulseGain);
    pressPulseGain.connect(stemOverbooked);
    pressOscSub.start();
    pressOscBody.start();
    pressLfo.start();
    sources.push(pressOscSub, pressOscBody, pressLfo);

    const staticNoise = ctx.createBufferSource();
    staticNoise.buffer = pinkBuf;
    staticNoise.loop = true;
    const staticFilter = ctx.createBiquadFilter();
    staticFilter.type = "bandpass";
    staticFilter.frequency.value = 1850;
    staticFilter.Q.value = 4.6;
    const staticGain = ctx.createGain();
    staticGain.gain.value = 0.022;
    staticNoise.connect(staticFilter);
    staticFilter.connect(staticGain);
    staticGain.connect(stemOverbooked);
    staticNoise.start();
    sources.push(staticNoise);

    // =========================================================================
    // STEM 2: DISSOCIATED (DRIFTING) — Glass-harmonica shimmer + binaural surf
    // =========================================================================
    const stemDissociated = ctx.createGain();
    stemDissociated.gain.value = 0;
    stemDissociated.connect(ambientBus);
    stemDissociated.connect(seaCaveSend);
    stemDissociated.connect(tapeDelaySend);

    const glassSpec = [
      { freq: 293.66, detune: -3.2, pan: -0.58, lfoHz: 0.14, gain: 0.032 }, // D4
      { freq: 440.0, detune: 4.5, pan: 0.62, lfoHz: 0.19, gain: 0.026 }, // A4
      { freq: 739.99, detune: -5.5, pan: 0.08, lfoHz: 0.11, gain: 0.015 }, // F#5 bowed metal overtone
    ];
    for (const g of glassSpec) {
      const osc = ctx.createOscillator();
      osc.type = "sine";
      osc.frequency.value = g.freq;
      osc.detune.value = g.detune;
      const vGain = ctx.createGain();
      vGain.gain.value = g.gain;
      const lfo = ctx.createOscillator();
      lfo.type = "sine";
      lfo.frequency.value = g.lfoHz;
      const lfoDepth = ctx.createGain();
      lfoDepth.gain.value = g.gain * 0.48;
      lfo.connect(lfoDepth);
      lfoDepth.connect(vGain.gain);
      const panner = makePanner(ctx);
      panner.setPan(g.pan, ctx.currentTime, 0.01);
      osc.connect(vGain);
      vGain.connect(panner.node);
      panner.node.connect(stemDissociated);
      osc.start();
      lfo.start();
      sources.push(osc, lfo);
    }

    // Binaural dual-LFO sea-fog surf swells
    for (let side = 0; side < 2; side++) {
      const surfSrc = ctx.createBufferSource();
      surfSrc.buffer = pinkBuf;
      surfSrc.loop = true;
      const surfFilter = ctx.createBiquadFilter();
      surfFilter.type = "bandpass";
      surfFilter.frequency.value = side === 0 ? 480 : 620;
      surfFilter.Q.value = 0.85;
      const surfLfo = ctx.createOscillator();
      surfLfo.type = "sine";
      surfLfo.frequency.value = side === 0 ? 0.09 : 0.13;
      const surfSweep = ctx.createGain();
      surfSweep.gain.value = 260;
      surfLfo.connect(surfSweep);
      surfSweep.connect(surfFilter.frequency);
      const surfGain = ctx.createGain();
      surfGain.gain.value = 0.042;
      const surfPan = makePanner(ctx);
      surfPan.setPan(side === 0 ? -0.78 : 0.78, ctx.currentTime, 0.01);
      surfSrc.connect(surfFilter);
      surfFilter.connect(surfGain);
      surfGain.connect(surfPan.node);
      surfPan.node.connect(stemDissociated);
      surfSrc.start(0, side * 1.7);
      surfLfo.start();
      sources.push(surfSrc, surfLfo);
    }

    // =========================================================================
    // STEM 3: UNSPOKEN STORM — Deep harbour drone + storm rain sheet
    // =========================================================================
    const stemStorm = ctx.createGain();
    stemStorm.gain.value = 0;
    stemStorm.connect(ambientBus);
    stemStorm.connect(seaCaveSend);

    const stormSub = ctx.createOscillator();
    stormSub.type = "sawtooth";
    stormSub.frequency.value = 65.41; // C2
    const stormFifth = ctx.createOscillator();
    stormFifth.type = "triangle";
    stormFifth.frequency.value = 98.0; // G2
    const stormFilter = ctx.createBiquadFilter();
    stormFilter.type = "lowpass";
    stormFilter.frequency.value = 185;
    stormFilter.Q.value = 1.6;
    const stormDroneGain = ctx.createGain();
    stormDroneGain.gain.value = 0.068;
    stormSub.connect(stormFilter);
    stormFifth.connect(stormFilter);
    stormFilter.connect(stormDroneGain);
    stormDroneGain.connect(stemStorm);
    stormSub.start();
    stormFifth.start();
    sources.push(stormSub, stormFifth);

    const stormRainSrc = ctx.createBufferSource();
    stormRainSrc.buffer = pinkBuf;
    stormRainSrc.loop = true;
    const stormRainFilter = ctx.createBiquadFilter();
    stormRainFilter.type = "bandpass";
    stormRainFilter.frequency.value = 1520;
    stormRainFilter.Q.value = 0.75;
    const stormRainGain = ctx.createGain();
    stormRainGain.gain.value = 0.055;
    stormRainSrc.connect(stormRainFilter);
    stormRainFilter.connect(stormRainGain);
    stormRainGain.connect(stemStorm);
    stormRainSrc.start(0, 0.9);
    sources.push(stormRainSrc);

    // =========================================================================
    // STEM 4: GROUNDED — Sunlit acoustic reed fifths + gentle coastal tide wash
    // =========================================================================
    const stemGrounded = ctx.createGain();
    stemGrounded.gain.value = 0;
    stemGrounded.connect(ambientBus);
    stemGrounded.connect(stoneHallSend);
    stemGrounded.connect(tapeDelaySend);

    const reedRoot = ctx.createOscillator();
    reedRoot.type = "triangle";
    reedRoot.frequency.value = 146.83; // D3
    const reedFifth = ctx.createOscillator();
    reedFifth.type = "sine";
    reedFifth.frequency.value = 220.0; // A3
    const reedWarm = ctx.createOscillator();
    reedWarm.type = "sine";
    reedWarm.frequency.value = 293.66; // D4
    const reedFilter = ctx.createBiquadFilter();
    reedFilter.type = "lowpass";
    reedFilter.frequency.value = 540;
    reedFilter.Q.value = 0.8;
    const reedGain = ctx.createGain();
    reedGain.gain.value = 0.055;

    const reedBreath = ctx.createOscillator();
    reedBreath.type = "sine";
    reedBreath.frequency.value = 0.16;
    const reedBreathDepth = ctx.createGain();
    reedBreathDepth.gain.value = 0.014;
    reedBreath.connect(reedBreathDepth);
    reedBreathDepth.connect(reedGain.gain);

    reedRoot.connect(reedFilter);
    reedFifth.connect(reedFilter);
    reedWarm.connect(reedFilter);
    reedFilter.connect(reedGain);
    reedGain.connect(stemGrounded);
    reedRoot.start();
    reedFifth.start();
    reedWarm.start();
    reedBreath.start();
    sources.push(reedRoot, reedFifth, reedWarm, reedBreath);

    const tideSrc = ctx.createBufferSource();
    tideSrc.buffer = pinkBuf;
    tideSrc.loop = true;
    const tideFilter = ctx.createBiquadFilter();
    tideFilter.type = "lowpass";
    tideFilter.frequency.value = 420;
    const tideLfo = ctx.createOscillator();
    tideLfo.type = "sine";
    tideLfo.frequency.value = 0.11;
    const tideSweep = ctx.createGain();
    tideSweep.gain.value = 170;
    tideLfo.connect(tideSweep);
    tideSweep.connect(tideFilter.frequency);
    const tideGain = ctx.createGain();
    tideGain.gain.value = 0.036;
    tideSrc.connect(tideFilter);
    tideFilter.connect(tideGain);
    tideGain.connect(stemGrounded);
    tideSrc.start(0, 2.3);
    tideLfo.start();
    sources.push(tideSrc, tideLfo);

    // =========================================================================
    // LIVE MECHANIC WEIRDNESS CONTINUOUS BUSES
    // =========================================================================

    // A) Switchboard City: ghostly filtered radio-static harmonics + heterodyne carrier
    const radioNoise = ctx.createBufferSource();
    radioNoise.buffer = pinkBuf;
    radioNoise.loop = true;
    const radioFilter = ctx.createBiquadFilter();
    radioFilter.type = "bandpass";
    radioFilter.frequency.value = 1100;
    radioFilter.Q.value = 6.5;
    const radioCarrier = ctx.createOscillator();
    radioCarrier.type = "sine";
    radioCarrier.frequency.value = 1104;
    const radioCarrierGain = ctx.createGain();
    radioCarrierGain.gain.value = 0.14;
    const radioStaticGain = ctx.createGain();
    radioStaticGain.gain.value = 0;
    radioNoise.connect(radioFilter);
    radioCarrier.connect(radioCarrierGain);
    radioCarrierGain.connect(radioFilter);
    radioFilter.connect(radioStaticGain);
    radioStaticGain.connect(mechanicBus);
    radioStaticGain.connect(tapeDelaySend);
    radioNoise.start(0, 0.4);
    radioCarrier.start();
    sources.push(radioNoise, radioCarrier);

    // B) Echo Cartographer / Salt and Silence: cave-wall acoustic presence hum
    const caveNoise = ctx.createBufferSource();
    caveNoise.buffer = pinkBuf;
    caveNoise.loop = true;
    const cavePresenceFilter = ctx.createBiquadFilter();
    cavePresenceFilter.type = "bandpass";
    cavePresenceFilter.frequency.value = 280;
    cavePresenceFilter.Q.value = 3.4;
    const cavePresenceGain = ctx.createGain();
    cavePresenceGain.gain.value = 0;
    caveNoise.connect(cavePresenceFilter);
    cavePresenceFilter.connect(cavePresenceGain);
    cavePresenceGain.connect(mechanicBus);
    cavePresenceGain.connect(seaCaveSend);
    caveNoise.start(0, 1.1);
    sources.push(caveNoise);

    // C) Local Gravity Garden: 6-voice orbiting harmonic partial bank
    const orbitSlots: OrbitVoiceSlot[] = [];
    for (let i = 0; i < 6; i++) {
      const osc = ctx.createOscillator();
      osc.type = i % 3 === 0 ? "triangle" : "sine";
      osc.frequency.value = 293.66 * (1 + i * 0.25);
      const gain = ctx.createGain();
      gain.gain.value = 0;
      const panner = makePanner(ctx);
      osc.connect(gain);
      gain.connect(panner.node);
      panner.node.connect(mechanicBus);
      panner.node.connect(stoneHallSend);
      panner.node.connect(tapeDelaySend);
      osc.start();
      sources.push(osc);
      orbitSlots.push({ osc, gain, panner });
    }

    this.ctx = ctx;
    this.masterGain = master;
    this.ambientBus = ambientBus;
    this.musicBus = musicBus;
    this.foleyGain = foleyGain;
    this.mechanicBus = mechanicBus;
    this.stoneHallSend = stoneHallSend;
    this.seaCaveSend = seaCaveSend;
    this.tapeDelaySend = tapeDelaySend;
    this.tapeWowGainL = wowGainL;
    this.tapeWowGainR = wowGainR;
    this.tapeFlutterGain = flutterGain;
    this.tapeFbL = tapeFbL;
    this.tapeFbR = tapeFbR;
    this.stemNodes = {
      overbooked: stemOverbooked,
      dissociated: stemDissociated,
      unspoken_storm: stemStorm,
      grounded: stemGrounded,
    };
    this.stormRainGain = stormRainGain;
    this.airShimmerFilter = airShimmerFilter;
    this.radioStaticGain = radioStaticGain;
    this.radioFilter = radioFilter;
    this.radioCarrierOsc = radioCarrier;
    this.cavePresenceGain = cavePresenceGain;
    this.cavePresenceFilter = cavePresenceFilter;
    this.orbitSlots = orbitSlots;
    this.clickBuf = clickBuf;
    this.persistentSources = sources;

    // 9. Live Proximity Harmonic Resonance (gentle warm 5th tuning in as pointer nears an active target)
    const proxOscA = ctx.createOscillator();
    const proxOscB = ctx.createOscillator();
    proxOscA.type = "sine";
    proxOscB.type = "triangle";
    proxOscA.frequency.value = this.palette.resolvedDyadHz[0];
    proxOscB.frequency.value = this.palette.resolvedDyadHz[1];
    proxOscB.detune.value = 2.4;

    const proxSubB = ctx.createGain();
    proxSubB.gain.value = 0.42;
    const proxFilt = ctx.createBiquadFilter();
    proxFilt.type = "lowpass";
    proxFilt.frequency.value = 380;
    proxFilt.Q.value = 0.85;
    const proxGain = ctx.createGain();
    proxGain.gain.value = 0;
    const proxPanner = makePanner(ctx);

    proxOscA.connect(proxFilt);
    proxOscB.connect(proxSubB);
    proxSubB.connect(proxFilt);
    proxFilt.connect(proxGain);
    proxGain.connect(proxPanner.node);
    proxPanner.node.connect(musicBus);
    proxPanner.node.connect(stoneHallSend);
    proxOscA.start();
    proxOscB.start();
    sources.push(proxOscA, proxOscB);

    this.proximityOscA = proxOscA;
    this.proximityOscB = proxOscB;
    this.proximityFilter = proxFilt;
    this.proximityGain = proxGain;
    this.proximityPanner = proxPanner;

    // 10. Subtle ghostly wordless coastal formant breath (zero speech — pure atmospheric mist choir)
    const ghostNoise = ctx.createBufferSource();
    ghostNoise.buffer = pinkBuf;
    ghostNoise.loop = true;
    const ghostFormantA = ctx.createBiquadFilter();
    ghostFormantA.type = "bandpass";
    ghostFormantA.frequency.value = this.palette.ghostlyFormantsHz[0];
    ghostFormantA.Q.value = 7.5;
    const ghostFormantB = ctx.createBiquadFilter();
    ghostFormantB.type = "bandpass";
    ghostFormantB.frequency.value = this.palette.ghostlyFormantsHz[1];
    ghostFormantB.Q.value = 9.0;
    const ghostBScale = ctx.createGain();
    ghostBScale.gain.value = 0.48;
    const ghostChoirGain = ctx.createGain();
    ghostChoirGain.gain.value = 0;

    // Very slow coastal inhalation modulation so the ghostly breath sighs gently with the harbour
    const ghostLfo = ctx.createOscillator();
    ghostLfo.type = "sine";
    ghostLfo.frequency.value = 0.11;
    const ghostLfoDepth = ctx.createGain();
    ghostLfoDepth.gain.value = 26;
    ghostLfo.connect(ghostLfoDepth);
    ghostLfoDepth.connect(ghostFormantA.frequency);

    ghostNoise.connect(ghostFormantA);
    ghostNoise.connect(ghostFormantB);
    ghostFormantA.connect(ghostChoirGain);
    ghostFormantB.connect(ghostBScale);
    ghostBScale.connect(ghostChoirGain);
    ghostChoirGain.connect(musicBus);
    ghostChoirGain.connect(seaCaveSend);
    ghostNoise.start();
    ghostLfo.start();
    sources.push(ghostNoise, ghostLfo);

    this.ghostFormantA = ghostFormantA;
    this.ghostFormantB = ghostFormantB;
    this.ghostChoirGain = ghostChoirGain;
  }

  applySettings(settings: GameSettings): void {
    this.muted = settings.muted;
    this.volume = clamp(settings.masterVolume, 0, 1);
    this.ambientIntensity = clamp(settings.ambientIntensity, 0, 1);
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.04);
    }
    this.applyGraphTargets(0.08);
  }

  setEmotion(emotion: EmotionalState): void {
    this.activeEmotion = emotion;
    if (this.sceneCtx.emotion !== emotion) {
      this.sceneCtx = { ...this.sceneCtx, emotion };
    }
  }

  /** Syncs live mechanic telemetry, narrative flags, and pointer velocity into the adaptive engine. */
  syncScene(
    snapshot: SceneSnapshot,
    state: NarrativeState,
    pointer: PointerAudioTelemetry = IDLE_POINTER_TELEMETRY,
    isEnding = Boolean(state.activeEnding),
  ): void {
    this.sceneCtx = extractAudioSceneContext(snapshot, state, pointer, isEnding);
    this.activeEmotion = this.sceneCtx.emotion;
    this.applyGraphTargets(0.09);
  }

  /** Blooms warm wind-chime overtones outward across the coastal stone hall on honest choices. */
  triggerChoiceBloom(honest: boolean, truthsSpoken: number): void {
    this.foleyImpulse = Math.max(this.foleyImpulse, honest ? 0.85 : 0.45);
    if (!this.started || !this.ctx || !this.ambientBus || this.muted) return;
    if (!honest) return;
    const plan = computeGroundedChimeBloom(truthsSpoken);
    const now = this.ctx.currentTime;
    const scale = 0.45 + 0.55 * this.ambientIntensity;
    plan.notes.forEach((freq, idx) => {
      if (!this.ctx || !this.ambientBus) return;
      const start = now + idx * plan.spreadSeconds;
      const pan = clamp(-0.7 + (idx / Math.max(1, plan.notes.length - 1)) * 1.4, -0.85, 0.85);
      this.spawnChimeNote(freq, start, 1.55, plan.gain * scale, pan);
    });
  }

  private applyGraphTargets(tau: number): void {
    if (!this.ctx || !this.stemNodes) return;
    const now = this.ctx.currentTime;
    const plan = computeStemTargets(this.stemWeights, this.ambientIntensity, this.sceneCtx);

    const ambientOn = this.ambientIntensity > 0.001;
    this.ambientBus?.gain.setTargetAtTime(ambientOn ? AUDIO_DEFAULTS.musicVolume : 0, now, tau);
    this.musicBus?.gain.setTargetAtTime(ambientOn ? AUDIO_DEFAULTS.musicVolume * 1.12 : 0, now, tau);
    this.mechanicBus?.gain.setTargetAtTime(ambientOn ? AUDIO_DEFAULTS.musicVolume * 0.92 : 0, now, tau);

    // Live proximity harmonic resonance & ghostly wordless coastal breath — strictly 0 when ambientIntensity === 0
    const proxLevel =
      ambientOn && this.guidanceCue.hasTarget
        ? (0.006 + this.guidanceCue.proximity * 0.036 + this.guidanceCue.waitingTension * 0.007) *
          this.ambientIntensity
        : 0;
    const proxCutoff = 320 + this.guidanceCue.proximity * 980 + this.sceneCtx.pointer.velocity * 240;
    this.proximityOscA?.frequency.setTargetAtTime(this.guidanceCue.proximityChordHz[0], now, 0.14);
    this.proximityOscB?.frequency.setTargetAtTime(this.guidanceCue.proximityChordHz[1], now, 0.14);
    this.proximityFilter?.frequency.setTargetAtTime(proxCutoff, now, 0.08);
    this.proximityGain?.gain.setTargetAtTime(proxLevel, now, 0.1);
    this.proximityPanner?.setPan(this.guidanceCue.pan, now, 0.08);

    const ghostGain = ambientOn
      ? (0.008 + this.palette.ghostBias * 0.022 + this.guidanceCue.waitingTension * 0.008) * this.ambientIntensity
      : 0;
    this.ghostFormantA?.frequency.setTargetAtTime(this.palette.ghostlyFormantsHz[0], now, 0.45);
    this.ghostFormantB?.frequency.setTargetAtTime(this.palette.ghostlyFormantsHz[1], now, 0.45);
    this.ghostChoirGain?.gain.setTargetAtTime(ghostGain, now, 0.35);

    this.stemNodes.overbooked.gain.setTargetAtTime(plan.stemGains.overbooked, now, tau);
    this.stemNodes.dissociated.gain.setTargetAtTime(plan.stemGains.dissociated, now, tau);
    this.stemNodes.unspoken_storm.gain.setTargetAtTime(plan.stemGains.unspoken_storm, now, tau);
    this.stemNodes.grounded.gain.setTargetAtTime(plan.stemGains.grounded, now, tau);

    this.stoneHallSend?.gain.setTargetAtTime(plan.stoneHallSend, now, tau);
    this.seaCaveSend?.gain.setTargetAtTime(plan.seaCaveSend, now, tau);
    this.tapeDelaySend?.gain.setTargetAtTime(plan.tapeDelaySend, now, tau);
    this.tapeWowGainL?.gain.setTargetAtTime(plan.tapeWowDepth, now, tau * 1.5);
    this.tapeWowGainR?.gain.setTargetAtTime(-plan.tapeWowDepth, now, tau * 1.5);
    this.tapeFlutterGain?.gain.setTargetAtTime(plan.tapeFlutterDepth, now, tau * 1.5);
    this.tapeFbL?.gain.setTargetAtTime(plan.tapeFeedback, now, tau * 1.5);
    this.tapeFbR?.gain.setTargetAtTime(plan.tapeFeedback, now, tau * 1.5);

    this.stormRainGain?.gain.setTargetAtTime(
      ambientOn ? (0.018 + this.sceneCtx.rainLevel * 0.068) * this.ambientIntensity : 0,
      now,
      tau,
    );
    this.airShimmerFilter?.frequency.setTargetAtTime(plan.airShimmerHz, now, 0.08);

    // Switchboard City ghostly filtered radio-static harmonics
    this.radioStaticGain?.gain.setTargetAtTime(plan.radioStaticGain, now, 0.06);
    this.radioFilter?.frequency.setTargetAtTime(plan.radioFilterHz, now, 0.06);
    this.radioCarrierOsc?.frequency.setTargetAtTime(plan.radioFilterHz * 1.004, now, 0.06);

    // Echo Cartographer / Salt & Silence cave presence hum
    this.cavePresenceGain?.gain.setTargetAtTime(plan.cavePresenceGain, now, 0.08);
    this.cavePresenceFilter?.frequency.setTargetAtTime(
      220 + this.sceneCtx.voiceScarcity * 180 + this.sceneCtx.pointer.velocity * 260,
      now,
      0.08,
    );

    // Local Gravity Garden orbiting harmonic partial bank
    const activePartials =
      this.sceneCtx.sceneId === "local_gravity_garden" ? computeOrbitPartials(this.sceneCtx.orbits) : [];
    const orbitScale = ambientOn ? 0.35 + 0.65 * this.ambientIntensity : 0;
    for (let i = 0; i < this.orbitSlots.length; i++) {
      const slot = this.orbitSlots[i]!;
      const spec = activePartials[i];
      if (spec) {
        slot.osc.type = spec.waveform;
        slot.osc.frequency.setTargetAtTime(spec.freqHz * spec.dopplerRatio, now, 0.05);
        slot.gain.gain.setTargetAtTime(spec.gain * orbitScale, now, 0.08);
        slot.panner.setPan(spec.pan, now, 0.04);
      } else {
        slot.gain.gain.setTargetAtTime(0, now, 0.12);
      }
    }
  }

  /** Drives smooth stem crossfades, 4 generative emotional motif layers, and live mechanic weirdness. */
  step(dt: number): void {
    const safeDt = Math.max(0, Math.min(0.25, dt));
    // Always advance stem weights so state transitions stay deterministic even before unlock
    this.stemWeights = stepStemWeights(
      this.stemWeights,
      this.activeEmotion,
      safeDt,
      AUDIO_DEFAULTS.crossfadeSeconds,
    );

    if (!this.started || !this.ctx || !this.ambientBus || this.muted || this.ctx.state !== "running") return;

    this.applyGraphTargets(0.12);
    const intensity = this.ambientIntensity;
    if (intensity <= 0.01) return;

    // 1. Overbooked generative layer: off-kilter clockwork ticks + minor-9th felt-piano voicings
    const wOver = this.stemWeights.overbooked * intensity;
    if (wOver > 0.06) {
      this.tickAcc += safeDt;
      const tickPeriod = CLOCKWORK_INTERVALS[this.tickStep % CLOCKWORK_INTERVALS.length]!;
      if (this.tickAcc >= tickPeriod) {
        this.tickAcc = 0;
        this.spawnClockworkTick(wOver, this.tickStep % 3 === 0);
        this.tickStep = (this.tickStep + 1) % 24;
      }

      this.pianoAcc += safeDt;
      if (this.pianoAcc >= 2.65) {
        this.pianoAcc = 0;
        const chord = OVERBOOKED_CHORDS[this.pianoStep % OVERBOOKED_CHORDS.length]!;
        this.spawnMinorNinthVoicing(chord, wOver);
        this.pianoStep = (this.pianoStep + 1) % 8;
      }
    }

    // 2. Drifting / Dissociated generative layer: ghostly inverted-envelope harmonic clouds
    const wDiss = this.stemWeights.dissociated * intensity;
    if (wDiss > 0.06) {
      this.cloudAcc += safeDt;
      if (this.cloudAcc >= 2.15) {
        this.cloudAcc = 0;
        const freq = DISSOCIATED_CLOUD_NOTES[this.cloudStep % DISSOCIATED_CLOUD_NOTES.length]!;
        this.spawnInvertedHarmonicCloud(freq, wDiss);
        this.cloudStep = (this.cloudStep + 1) % DISSOCIATED_CLOUD_NOTES.length;
      }
    }

    // 3. Unspoken Storm generative layer: foghorn brass swells, rain-on-glass bursts, creaking pier timber
    const wStorm = this.stemWeights.unspoken_storm * intensity;
    if (wStorm > 0.06 || this.sceneCtx.rainLevel > 0.35) {
      const rainDrive = Math.max(wStorm, this.sceneCtx.rainLevel * intensity * 0.8);
      this.rainAcc += safeDt;
      const rainInterval = clamp(0.46 - rainDrive * 0.24, 0.16, 0.48);
      if (this.rainAcc >= rainInterval) {
        this.rainAcc = 0;
        this.spawnRainOnGlassBurst(rainDrive);
      }
    }
    if (wStorm > 0.08) {
      this.foghornAcc += safeDt;
      if (this.foghornAcc >= 5.2) {
        this.foghornAcc = 0;
        const root = STORM_FOGHORN_NOTES[this.foghornStep % STORM_FOGHORN_NOTES.length]!;
        this.spawnFoghornBrassSwell(root, wStorm);
        this.foghornStep = (this.foghornStep + 1) % STORM_FOGHORN_NOTES.length;
      }

      this.creakAcc += safeDt;
      if (this.creakAcc >= 3.4) {
        this.creakAcc = 0;
        this.spawnPierTimberCreak(wStorm);
      }
    }

    // 4. Grounded generative layer: warm sunlit felt-piano + blooming wind-chime overtones
    const wGround = this.stemWeights.grounded * intensity;
    if (wGround > 0.06) {
      this.pianoAcc += safeDt;
      if (this.pianoAcc >= 1.38) {
        this.pianoAcc = 0;
        const note = GROUNDED_PIANO_NOTES[this.pianoStep % GROUNDED_PIANO_NOTES.length]!;
        this.spawnFeltPianoNote(note, wGround * 0.056, (this.nextRand() - 0.5) * 0.45);
        // Subtle sunlit fifth companion every other step
        if (this.pianoStep % 2 === 0) {
          this.spawnFeltPianoNote(note * 1.5, wGround * 0.028, 0.35);
        }
        this.pianoStep = (this.pianoStep + 1) % GROUNDED_PIANO_NOTES.length;
      }

      this.chimeAcc += safeDt;
      const chimeInterval = clamp(2.8 - Math.min(this.sceneCtx.truthsSpoken, 10) * 0.14, 1.15, 2.8);
      if (this.chimeAcc >= chimeInterval) {
        this.chimeAcc = 0;
        const bloom = computeGroundedChimeBloom(this.sceneCtx.truthsSpoken);
        const freq = bloom.notes[this.chimeStep % bloom.notes.length]!;
        this.spawnChimeNote(freq, this.ctx.currentTime, 1.35, bloom.gain * wGround, (this.nextRand() - 0.5) * 1.4);
        this.chimeStep = (this.chimeStep + 1) % bloom.notes.length;
      }
    }

    // 5. Adaptive 5-Act / 4-Ending Emotive Score (Felt Piano motifs + Warm Cello swells)
    this.stepEmotiveScore(safeDt, intensity);

    // 6. Mechanic-specific live audio weirdness ticks
    this.stepMechanicWeirdness(safeDt, intensity);
  }

  /** Syncs active Act/Ending harmonic key, proximity chord tuning, progress lifts, and stereo beckoning cues. */
  syncMusicalGuidance(
    page: ScorePage,
    act: ActId,
    endingId: EndingId | null,
    primitives: readonly DrawPrimitive[],
    pointerX: number,
    pointerY: number,
    progress: number,
    readyToResolve: boolean,
    dt: number,
  ): { beckoned: boolean; targetX: number; targetY: number; cue: MusicalGuidanceCue } {
    this.scorePage = page;
    this.palette = resolveHarmonicPalette(page, act, endingId);

    const cue = computeMusicalGuidanceCue(
      primitives,
      pointerX,
      pointerY,
      progress,
      readyToResolve,
      this.palette,
    );
    this.guidanceCue = cue;

    const sceneKey = `${page}:${act}:${this.sceneCtx.sceneId}:${endingId ?? ""}`;
    if (sceneKey !== this.lastGuidedSceneKey) {
      this.lastGuidedSceneKey = sceneKey;
      this.lastSceneProgress = progress;
      this.lastReadyToResolve = readyToResolve;
      this.beckonAcc = 1.8; // Unhurried initial beckon ~3s after entering a fresh scene
    } else {
      // Ascending felt-piano + glass lift on meaningful engagement progress
      if (page === "play" && progress > this.lastSceneProgress + 0.14) {
        this.playProgressLift(progress, cue.pan);
        this.lastSceneProgress = progress;
        this.beckonAcc = 0;
      } else if (progress < this.lastSceneProgress) {
        this.lastSceneProgress = progress;
      }

      // Warm resolved harmonic lift + cello swell when scene becomes ready to continue
      if (page === "play" && readyToResolve && !this.lastReadyToResolve) {
        this.triggerReadyLift(cue.pan);
        this.beckonAcc = 0;
      }
      this.lastReadyToResolve = readyToResolve;
    }

    // Periodic gentle directional beckoning while a target waits unhurriedly
    let beckoned = false;
    if (page === "play" && cue.hasTarget && !readyToResolve && cue.proximity < 0.72) {
      this.beckonAcc += Math.max(0, Math.min(0.25, dt));
      const interval = 4.8 + (this.motifStep % 3) * 0.45;
      if (this.beckonAcc >= interval) {
        this.beckonAcc = 0;
        this.playDirectionalBeckon(cue);
        beckoned = true;
      }
    } else {
      this.beckonAcc = Math.max(0, this.beckonAcc - dt * 0.6);
    }

    return { beckoned, targetX: cue.targetX, targetY: cue.targetY, cue };
  }

  /** Soft welcoming Dmaj9 felt-piano & cello breath when the player first moves or enters Saltmere. */
  triggerWelcomeBreath(pointerNormX = 0.5): void {
    if (this.welcomePlayed) return;
    this.welcomePlayed = true;
    this.foleyImpulse = Math.max(this.foleyImpulse, 0.55);
    if (!this.started || !this.ctx || !this.musicBus || this.muted || this.ambientIntensity <= 0.001) return;
    const now = this.ctx.currentTime;
    const pan = clamp((pointerNormX - 0.5) * 0.7, -0.5, 0.5);
    const scale = 0.4 + 0.6 * this.ambientIntensity;
    this.playEmotiveFeltPiano(this.palette.pianoScaleHz[2] ?? 293.66, 0.55 * scale, pan - 0.14, 3.4, now);
    this.playEmotiveFeltPiano(this.palette.pianoScaleHz[4] ?? 369.99, 0.48 * scale, pan + 0.12, 3.8, now + 0.28);
    this.playBowedGlassChime(this.palette.glassHarmonicsHz[1] ?? 659.25, 0.026 * scale, pan + 0.2, 3.0, now + 0.42);
    this.playCelloSwell(this.palette.celloRootHz, this.palette.celloFifthHz, 4.4, 0.042 * scale, 0);
  }

  /** Breathable, hopeful harmonic release carrying the player seamlessly into the next scene/Act/Ending. */
  triggerSceneTransitionBloom(nextPage: ScorePage, nextAct: ActId, nextEndingId: EndingId | null): void {
    this.scorePage = nextPage;
    this.palette = resolveHarmonicPalette(nextPage, nextAct, nextEndingId);
    this.foleyImpulse = Math.max(this.foleyImpulse, 0.72);
    if (!this.started || !this.ctx || !this.musicBus || this.muted || this.ambientIntensity <= 0.001) return;

    const now = this.ctx.currentTime;
    const scale = 0.45 + 0.55 * this.ambientIntensity;
    const [rA, rB] = this.palette.resolvedDyadHz;
    this.playCelloSwell(this.palette.celloRootHz, this.palette.celloFifthHz, 4.6, 0.052 * scale, 0);
    this.playEmotiveFeltPiano(rA, 0.6 * scale, -0.22, 3.6, now + 0.06);
    this.playEmotiveFeltPiano(rB, 0.54 * scale, 0.24, 4.0, now + 0.34);
    this.playBowedGlassChime(this.palette.glassHarmonicsHz[2] ?? 783.99, 0.03 * scale, 0.08, 3.2, now + 0.55);
  }

  /** Gentle stereo-panned musical nudge when the player clicks open cotton paper — points ears toward the active subject. */
  playGentleNudge(targetPan: number): void {
    this.foleyImpulse = Math.max(this.foleyImpulse, 0.42);
    if (!this.started || !this.ctx || !this.foleyGain || this.muted) return;
    const now = this.ctx.currentTime;
    const pan = clamp(targetPan, -0.78, 0.78);
    const scale = 0.45 + 0.55 * this.ambientIntensity;
    const [nA, nB] = this.guidanceCue.beckonDyadHz;
    // Tender ascending two-note felt-piano + bowed glass invitation toward the target
    this.playEmotiveFeltPiano(nA, 0.42 * scale, pan * 0.55, 1.9, now, true);
    this.playBowedGlassChime(nB, 0.028 * scale, pan, 2.2, now + 0.14, true);
  }

  /** Warm ascending in-key felt-piano + glass interval rewarding player engagement progress. */
  playProgressLift(progress: number, pan = 0): void {
    this.foleyImpulse = Math.max(this.foleyImpulse, 0.52);
    if (!this.started || !this.ctx || !this.foleyGain || this.muted) return;
    const now = this.ctx.currentTime;
    const scale = 0.45 + 0.55 * this.ambientIntensity;
    const note = pickInKeyPitch(this.palette, clamp(0.25 + progress * 0.65, 0, 1), false);
    const glass = pickInKeyPitch(this.palette, clamp(progress, 0, 1), true);
    this.playEmotiveFeltPiano(note, 0.5 * scale, pan * 0.6, 2.4, now, true);
    this.playBowedGlassChime(glass, 0.024 * scale, pan, 2.4, now + 0.1, true);
  }

  /** Warm resolved consonant harmonic lift + cello swell when a mechanic is ready to continue. */
  triggerReadyLift(pan = 0): void {
    this.foleyImpulse = Math.max(this.foleyImpulse, 0.8);
    if (!this.started || !this.ctx || !this.musicBus || this.muted || this.ambientIntensity <= 0.001) return;
    const now = this.ctx.currentTime;
    const scale = 0.5 + 0.5 * this.ambientIntensity;
    const [rA, rB] = this.palette.resolvedDyadHz;
    this.playEmotiveFeltPiano(rA, 0.64 * scale, clamp(pan - 0.18, -0.7, 0.7), 3.4, now);
    this.playEmotiveFeltPiano(rB, 0.58 * scale, clamp(pan + 0.18, -0.7, 0.7), 3.8, now + 0.2);
    this.playBowedGlassChime(this.palette.glassHarmonicsHz[2] ?? rB * 1.5, 0.032 * scale, pan, 3.0, now + 0.34);
    this.playCelloSwell(this.palette.celloRootHz, this.palette.celloFifthHz, 4.2, 0.056 * scale, pan * 0.35);
  }

  /** Soft stereo-panned beckoning dyad inviting the mouse/finger toward the waiting interactive subject. */
  private playDirectionalBeckon(cue: MusicalGuidanceCue): void {
    this.foleyImpulse = Math.max(this.foleyImpulse, 0.34);
    if (!this.started || !this.ctx || !this.musicBus || this.muted || this.ambientIntensity <= 0.001) return;
    const now = this.ctx.currentTime;
    const scale = (0.4 + 0.6 * this.ambientIntensity) * (0.65 + cue.waitingTension * 0.35);
    const [bA, bB] = cue.beckonDyadHz;
    this.playEmotiveFeltPiano(bA, 0.36 * scale, cue.pan * 0.85, 2.3, now);
    this.playBowedGlassChime(bB, 0.022 * scale, cue.pan, 2.6, now + 0.18);
  }

  /** Adaptive 5-Act / 4-Ending felt-piano motif & warm bowed cello swell scheduler. */
  private stepEmotiveScore(dt: number, intensity: number): void {
    if (!this.ctx || !this.musicBus) return;
    const p = this.palette;

    // 1. Expressive felt-piano phrases shaped by current Act/Ending & emotional state
    this.motifAcc += dt;
    const spacing = p.phraseSpacingSec * (this.scorePage === "title" ? 1.15 : 1);
    if (this.motifAcc >= spacing) {
      this.motifAcc = 0;
      const pick = pickMotifNote(p, this.motifStep, this.activeEmotion, this.lastSceneProgress);
      const gainScale = intensity * p.pianoBias;
      const now = this.ctx.currentTime;
      this.playEmotiveFeltPiano(pick.freq, pick.velocity * gainScale * 0.72, pick.pan, 3.2, now);
      if (pick.harmonicBloom) {
        const glassHz = p.glassHarmonicsHz[this.motifStep % p.glassHarmonicsHz.length] ?? pick.freq * 2;
        this.playBowedGlassChime(glassHz, 0.018 * intensity * p.glassBias, -pick.pan * 0.85, 2.9, now + 0.32);
      }
      // Subtle suspended 9th shimmer while waiting on an unresolved beat
      if (this.guidanceCue.waitingTension > 0.35 && this.motifStep % 3 === 1) {
        this.playEmotiveFeltPiano(
          p.suspendedDyadHz[1],
          0.28 * gainScale,
          this.guidanceCue.pan * 0.7,
          2.6,
          now + 0.48,
        );
      }
      this.motifStep = (this.motifStep + 1) % 32;
    }

    // 2. Warm bowed cello / low string swells breathing across each Act & Ending
    this.celloAcc += dt;
    const celloPeriod = this.scorePage === "ending" ? 6.2 : 7.6;
    if (this.celloAcc >= celloPeriod) {
      this.celloAcc = 0;
      const swellGain = 0.044 * intensity * p.celloBias;
      const pan = (this.nextRand() - 0.5) * 0.35;
      this.playCelloSwell(p.celloRootHz, p.celloFifthHz, 5.2, swellGain, pan);
    }
  }

  /** Soft wool-felt piano voice: warm low-passed hammer thump + detuned triangle/sine body + hall tail. */
  private playEmotiveFeltPiano(
    freq: number,
    velocity: number,
    pan: number,
    durationSec: number,
    startTime?: number,
    routeToFoley = false,
  ): void {
    if (!this.ctx) return;
    const bus = routeToFoley ? this.foleyGain : this.musicBus;
    if (!bus) return;
    const now = startTime ?? this.ctx.currentTime;
    const vel = clamp(velocity, 0.05, 1);

    const bodyA = this.ctx.createOscillator();
    const bodyB = this.ctx.createOscillator();
    const overtone = this.ctx.createOscillator();
    bodyA.type = "triangle";
    bodyB.type = "sine";
    overtone.type = "sine";

    bodyA.frequency.setValueAtTime(freq, now);
    bodyB.frequency.setValueAtTime(freq, now);
    bodyB.detune.value = 1.9; // intimate felt-piano unison warmth
    overtone.frequency.setValueAtTime(freq * 2, now);

    const bodyBGain = this.ctx.createGain();
    bodyBGain.gain.value = 0.55;
    const overGain = this.ctx.createGain();
    overGain.gain.value = 0.14 * vel;

    // Velocity-shaped warm felt lowpass sweep
    const filt = this.ctx.createBiquadFilter();
    filt.type = "lowpass";
    filt.frequency.setValueAtTime(540 + vel * 1150, now);
    filt.frequency.exponentialRampToValueAtTime(340, now + durationSec * 0.85);
    filt.Q.value = 0.65;

    const env = this.ctx.createGain();
    const peak = Math.max(0.001, 0.072 * vel);
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(peak, now + 0.022);
    env.gain.exponentialRampToValueAtTime(peak * 0.36, now + durationSec * 0.34);
    env.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

    const panner = makePanner(this.ctx);
    panner.setPan(clamp(pan, -0.82, 0.82), now, 0.01);

    bodyA.connect(filt);
    bodyB.connect(bodyBGain);
    bodyBGain.connect(filt);
    overtone.connect(overGain);
    overGain.connect(filt);
    filt.connect(env);
    env.connect(panner.node);
    panner.node.connect(bus);
    if (this.stoneHallSend) panner.node.connect(this.stoneHallSend);

    bodyA.start(now);
    bodyB.start(now);
    overtone.start(now);
    const stopAt = now + durationSec + 0.05;
    bodyA.stop(stopAt);
    bodyB.stop(stopAt);
    overtone.stop(stopAt);

    // Subtle wool-felt hammer thump transient
    if (this.clickBuf) {
      const thump = this.ctx.createBufferSource();
      thump.buffer = this.clickBuf;
      const thumpFilt = this.ctx.createBiquadFilter();
      thumpFilt.type = "lowpass";
      thumpFilt.frequency.value = 320 + vel * 340;
      const thumpEnv = this.ctx.createGain();
      thumpEnv.gain.setValueAtTime(0.0001, now);
      thumpEnv.gain.linearRampToValueAtTime(0.024 * vel, now + 0.004);
      thumpEnv.gain.exponentialRampToValueAtTime(0.0001, now + 0.028);
      thump.connect(thumpFilt);
      thumpFilt.connect(thumpEnv);
      thumpEnv.connect(panner.node);
      thump.start(now);
      thump.stop(now + 0.036);
    }
  }

  /** Warm bowed cello / low string swell with wood-body formant filters and slow expressive vibrato. */
  private playCelloSwell(
    rootHz: number,
    fifthHz: number,
    durationSec: number,
    peakGain: number,
    pan: number,
  ): void {
    if (!this.ctx || !this.musicBus) return;
    const now = this.ctx.currentTime;

    const saw = this.ctx.createOscillator();
    const tri = this.ctx.createOscillator();
    const fifth = this.ctx.createOscillator();
    saw.type = "sawtooth";
    tri.type = "triangle";
    fifth.type = "triangle";

    saw.frequency.setValueAtTime(rootHz, now);
    tri.frequency.setValueAtTime(rootHz * 2, now);
    tri.detune.value = -2.2;
    fifth.frequency.setValueAtTime(fifthHz, now);
    fifth.detune.value = 2.6;

    // Gentle expressive bowed vibrato
    const vibLfo = this.ctx.createOscillator();
    vibLfo.type = "sine";
    vibLfo.frequency.value = 4.3;
    const vibDepth = this.ctx.createGain();
    vibDepth.gain.setValueAtTime(0.2, now);
    vibDepth.gain.linearRampToValueAtTime(2.6, now + durationSec * 0.45);
    vibLfo.connect(vibDepth);
    vibDepth.connect(saw.detune);
    vibDepth.connect(fifth.detune);

    // Dual wood-body cello resonance formants (warm lowpass + resonant chest body)
    const bodyLp = this.ctx.createBiquadFilter();
    bodyLp.type = "lowpass";
    bodyLp.frequency.setValueAtTime(360, now);
    bodyLp.frequency.linearRampToValueAtTime(680, now + durationSec * 0.42);
    bodyLp.frequency.exponentialRampToValueAtTime(310, now + durationSec);
    bodyLp.Q.value = 1.3;

    const triGain = this.ctx.createGain();
    triGain.gain.value = 0.34;
    const fifthGain = this.ctx.createGain();
    fifthGain.gain.value = 0.38;

    const env = this.ctx.createGain();
    const peak = Math.max(0.001, peakGain);
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(peak, now + durationSec * 0.32);
    env.gain.linearRampToValueAtTime(peak * 0.78, now + durationSec * 0.65);
    env.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

    const panner = makePanner(this.ctx);
    panner.setPan(clamp(pan, -0.5, 0.5), now, 0.02);

    saw.connect(bodyLp);
    tri.connect(triGain);
    triGain.connect(bodyLp);
    fifth.connect(fifthGain);
    fifthGain.connect(bodyLp);
    bodyLp.connect(env);
    env.connect(panner.node);
    panner.node.connect(this.musicBus);
    if (this.stoneHallSend) panner.node.connect(this.stoneHallSend);

    saw.start(now);
    tri.start(now);
    fifth.start(now);
    vibLfo.start(now);
    const stopAt = now + durationSec + 0.08;
    saw.stop(stopAt);
    tri.stop(stopAt);
    fifth.stop(stopAt);
    vibLfo.stop(stopAt);
  }

  /** Luminous bowed glass / harmonic chime with slow crystal bow bloom and stereo guidance panning. */
  private playBowedGlassChime(
    freq: number,
    peakGain: number,
    pan: number,
    durationSec: number,
    startTime?: number,
    routeToFoley = false,
  ): void {
    if (!this.ctx) return;
    const bus = routeToFoley ? this.foleyGain : this.musicBus;
    if (!bus) return;
    const now = startTime ?? this.ctx.currentTime;

    const oscA = this.ctx.createOscillator();
    const oscB = this.ctx.createOscillator();
    oscA.type = "sine";
    oscB.type = "sine";
    oscA.frequency.setValueAtTime(freq, now);
    oscB.frequency.setValueAtTime(freq * 2.0, now);
    oscB.detune.value = 3.2;

    const bGain = this.ctx.createGain();
    bGain.gain.value = 0.22;

    const env = this.ctx.createGain();
    const peak = Math.max(0.0005, peakGain);
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(peak, now + 0.22);
    env.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

    const panner = makePanner(this.ctx);
    panner.setPan(clamp(pan, -0.82, 0.82), now, 0.01);

    oscA.connect(env);
    oscB.connect(bGain);
    bGain.connect(env);
    env.connect(panner.node);
    panner.node.connect(bus);
    if (this.stoneHallSend) panner.node.connect(this.stoneHallSend);
    if (this.tapeDelaySend) panner.node.connect(this.tapeDelaySend);

    oscA.start(now);
    oscB.start(now);
    const stopAt = now + durationSec + 0.05;
    oscA.stop(stopAt);
    oscB.stop(stopAt);
  }

  private stepMechanicWeirdness(dt: number, intensity: number): void {
    if (this.sceneCtx.isEnding) return;
    const id = this.sceneCtx.sceneId;

    // Borrowed Hours: unsettling pocket-watch pendulum that begins ticking backwards after rewinds
    if (id === "borrowed_hours") {
      this.watchAcc += dt;
      const rewindParams = computeRewindWeirdness(Math.max(1, this.sceneCtx.rewindCount));
      const period = this.sceneCtx.rewindCount > 0 ? 0.58 : 0.75;
      if (this.watchAcc >= period) {
        this.watchAcc = 0;
        const backwards = this.sceneCtx.rewindCount > 0 && this.nextRand() < rewindParams.backwardsTickChance;
        this.spawnClockworkTick(0.45 * intensity, !backwards);
        if (backwards) {
          // Eerie quick reverse double-tick
          this.spawnPocketWatchBackTick(intensity, rewindParams.dissonance);
        }
      }
    }

    // Choir of Machines: live polyrhythmic printworks percussion + eccentric stray metallic/woodblock voices
    if (id === "choir_of_machines") {
      this.pressAcc += dt;
      if (this.pressAcc >= 0.72) {
        this.pressAcc = 0;
        this.spawnPrintworksPulse(this.pressStep % 4, intensity);
        this.pressStep = (this.pressStep + 1) % 4;
      }
      const voices = computeChoirPolyrhythm(this.sceneCtx.strayVoices);
      for (const voice of voices) {
        this.choirVoiceAccs[voice.index] = (this.choirVoiceAccs[voice.index] ?? 0) + dt;
        if (this.choirVoiceAccs[voice.index]! >= voice.periodSeconds) {
          this.choirVoiceAccs[voice.index] = 0;
          this.spawnStrayChoirVoice(voice.freqHz, voice.timbre, voice.pan, intensity);
        }
      }
    }

    // Symmetry Thief: periodic shimmering mirrored interval chords responding to water reflections
    if (id === "symmetry_thief") {
      this.mirrorAcc += dt;
      if (this.mirrorAcc >= 2.25) {
        this.mirrorAcc = 0;
        this.spawnMirroredChord(this.sceneCtx.mirrorStolenCount, 0.55 * intensity);
      }
    }
  }

  /** Tactile procedural foley cues enriched with live mechanic-specific acoustic behavior. */
  playFoley(cue: FoleyCue): void {
    const impulse =
      cue === "bloom" || cue === "echo" || cue === "foghorn" || cue === "rewind"
        ? 0.82
        : cue === "plug" || cue === "brass" || cue === "press"
          ? 0.62
          : 0.42;
    this.foleyImpulse = Math.max(this.foleyImpulse, impulse);
    if (!this.started || !this.ctx || !this.foleyGain || this.muted) return;

    // Mechanic-specific overrides for unforgettable interactive audio weirdness
    if (cue === "rewind") {
      this.playRewindWeirdness(Math.max(1, this.sceneCtx.rewindCount + 1));
      return;
    }

    if (
      (cue === "echo" || cue === "foghorn") &&
      (this.sceneCtx.sceneId === "echo_cartographer" || this.sceneCtx.sceneId === "salt_and_silence")
    ) {
      this.playMultiTapCaveEcho(cue === "foghorn" ? 196.0 : 523.25);
      return;
    }

    if ((cue === "plug" || cue === "brass") && this.sceneCtx.sceneId === "switchboard_city") {
      this.playSwitchboardPatchFoley(cue === "plug");
      return;
    }

    if (cue === "water" && this.sceneCtx.sceneId === "symmetry_thief") {
      this.spawnMirroredChord(this.sceneCtx.mirrorStolenCount, 0.9);
      return;
    }

    if (cue === "bloom" && this.sceneCtx.sceneId === "choir_of_machines") {
      const voices = computeChoirPolyrhythm(Math.max(1, this.sceneCtx.strayVoices));
      const latest = voices[voices.length - 1];
      if (latest) {
        this.spawnStrayChoirVoice(latest.freqHz, latest.timbre, latest.pan, 1.0);
        this.spawnStrayChoirVoice(latest.freqHz * 1.5, "metallic", -latest.pan * 0.7, 0.65);
        return;
      }
    }

    if (cue === "brush" && this.sceneCtx.sceneId === "local_gravity_garden") {
      this.playSpiralWickGlissando();
      return;
    }

    if (cue === "foghorn") {
      this.spawnFoghornBrassSwell(87.31, 1.05, true);
      return;
    }

    // Standard refined tactile foley
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    osc.connect(env);
    env.connect(this.foleyGain);

    const freqMap: Record<Exclude<FoleyCue, "foghorn" | "rewind">, [number, number, number]> = {
      brush: [340, 240, 0.095],
      brass: [860, 520, 0.12],
      plug: [460, 175, 0.065],
      rain: [1220, 740, 0.12],
      bloom: [440, 587.33, 0.34],
      press: [148, 72, 0.095],
      echo: [520, 780, 0.38],
      creak: [220, 165, 0.22],
      water: [310, 490, 0.18],
    };
    const [f0, f1, dur] = freqMap[cue];
    osc.type = cue === "bloom" || cue === "echo" ? "sine" : "triangle";
    osc.frequency.setValueAtTime(f0, now);
    osc.frequency.exponentialRampToValueAtTime(f1, now + dur);
    env.gain.setValueAtTime(0.072, now);
    env.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    if ((cue === "bloom" || cue === "echo" || cue === "water") && this.stoneHallSend) {
      env.connect(this.stoneHallSend);
    }
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  // ===========================================================================
  // GENERATIVE & MECHANIC-WEIRDNESS VOICE BUILDERS
  // ===========================================================================

  private spawnClockworkTick(weight: number, accent: boolean): void {
    if (!this.ctx || !this.ambientBus) return;
    const now = this.ctx.currentTime;
    if (this.clickBuf) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.clickBuf;
      const filt = this.ctx.createBiquadFilter();
      filt.type = "bandpass";
      filt.frequency.value = accent ? 2450 : 1780;
      filt.Q.value = 5.2;
      const env = this.ctx.createGain();
      env.gain.setValueAtTime((accent ? 0.068 : 0.042) * weight, now);
      env.gain.exponentialRampToValueAtTime(0.0001, now + 0.032);
      const pan = makePanner(this.ctx);
      pan.setPan(accent ? -0.22 : 0.24, now, 0.005);
      src.connect(filt);
      filt.connect(env);
      env.connect(pan.node);
      pan.node.connect(this.ambientBus);
      src.start(now);
      src.stop(now + 0.04);
    }
    // Crisp pitched wood/brass body
    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(accent ? 860 : 640, now);
    osc.frequency.exponentialRampToValueAtTime(210, now + 0.038);
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime((accent ? 0.036 : 0.022) * weight, now + 0.003);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 0.045);
    osc.connect(env);
    env.connect(this.ambientBus);
    osc.start(now);
    osc.stop(now + 0.055);
  }

  private spawnPocketWatchBackTick(intensity: number, dissonance: number): void {
    if (!this.ctx || !this.mechanicBus) return;
    const now = this.ctx.currentTime + 0.095;
    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(420, now);
    osc.frequency.exponentialRampToValueAtTime(1180 + dissonance * 380, now + 0.055);
    env.gain.setValueAtTime(0.0001, now);
    env.gain.exponentialRampToValueAtTime(0.036 * intensity, now + 0.05);
    env.gain.linearRampToValueAtTime(0.0001, now + 0.062);
    osc.connect(env);
    env.connect(this.mechanicBus);
    if (this.tapeDelaySend) env.connect(this.tapeDelaySend);
    osc.start(now);
    osc.stop(now + 0.07);
  }

  private spawnMinorNinthVoicing(chord: readonly number[], weight: number): void {
    if (!this.ctx || !this.ambientBus) return;
    const now = this.ctx.currentTime;
    chord.forEach((freq, idx) => {
      const delay = idx * 0.048;
      this.spawnFeltPianoNote(freq, 0.022 * weight, -0.45 + idx * 0.22, now + delay, 0.92);
    });
  }

  private spawnFeltPianoNote(
    fundamental: number,
    peakGain: number,
    pan: number,
    startTime?: number,
    duration = 1.25,
  ): void {
    if (!this.ctx || !this.ambientBus) return;
    const now = startTime ?? this.ctx.currentTime;
    const body = this.ctx.createOscillator();
    const overtone = this.ctx.createOscillator();
    const ovGain = this.ctx.createGain();
    const filt = this.ctx.createBiquadFilter();
    const env = this.ctx.createGain();
    const panner = makePanner(this.ctx);
    panner.setPan(pan, now, 0.01);

    body.type = "sine";
    overtone.type = "triangle";
    body.frequency.setValueAtTime(fundamental, now);
    overtone.frequency.setValueAtTime(fundamental * 2, now);
    ovGain.gain.value = 0.15;

    filt.type = "lowpass";
    filt.frequency.setValueAtTime(1320, now);
    filt.frequency.exponentialRampToValueAtTime(360, now + duration * 0.72);

    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(Math.max(0.001, peakGain), now + 0.018);
    env.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    body.connect(filt);
    overtone.connect(ovGain);
    ovGain.connect(filt);
    filt.connect(env);
    env.connect(panner.node);
    panner.node.connect(this.ambientBus);
    if (this.stoneHallSend) panner.node.connect(this.stoneHallSend);

    body.start(now);
    overtone.start(now);
    body.stop(now + duration + 0.04);
    overtone.stop(now + duration + 0.04);
  }

  private spawnInvertedHarmonicCloud(freq: number, weight: number): void {
    if (!this.ctx || !this.ambientBus) return;
    const now = this.ctx.currentTime;
    const swellDur = 1.55;
    const oscA = this.ctx.createOscillator();
    const oscB = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    const panner = makePanner(this.ctx);
    panner.setPan((this.nextRand() - 0.5) * 1.5, now, 0.02);

    oscA.type = "sine";
    oscB.type = "triangle";
    oscA.frequency.setValueAtTime(freq, now);
    oscB.frequency.setValueAtTime(freq * 1.5, now);
    oscB.detune.value = 6.5;

    // Inverted envelope: ghostly slow exponential swell -> sudden cutoff into sea-cave tail
    env.gain.setValueAtTime(0.0001, now);
    env.gain.exponentialRampToValueAtTime(Math.max(0.001, 0.032 * weight), now + swellDur);
    env.gain.linearRampToValueAtTime(0.0001, now + swellDur + 0.065);

    const bGain = this.ctx.createGain();
    bGain.gain.value = 0.28;
    oscA.connect(env);
    oscB.connect(bGain);
    bGain.connect(env);
    env.connect(panner.node);
    panner.node.connect(this.seaCaveSend ?? this.ambientBus);
    if (this.tapeDelaySend) panner.node.connect(this.tapeDelaySend);

    oscA.start(now);
    oscB.start(now);
    oscA.stop(now + swellDur + 0.1);
    oscB.stop(now + swellDur + 0.1);
  }

  private spawnFoghornBrassSwell(rootHz: number, weight: number, toFoley = false): void {
    if (!this.ctx || !this.ambientBus || !this.foleyGain) return;
    const now = this.ctx.currentTime;
    const dur = toFoley ? 1.5 : 2.9;
    const oscA = this.ctx.createOscillator();
    const oscB = this.ctx.createOscillator();
    const filt = this.ctx.createBiquadFilter();
    const env = this.ctx.createGain();

    oscA.type = "sawtooth";
    oscB.type = "sawtooth";
    oscA.frequency.setValueAtTime(rootHz, now);
    oscA.frequency.linearRampToValueAtTime(rootHz * 0.96, now + dur);
    oscB.frequency.setValueAtTime(rootHz * 1.006, now);
    oscB.frequency.linearRampToValueAtTime(rootHz * 0.965, now + dur);

    filt.type = "lowpass";
    filt.Q.value = 2.6;
    filt.frequency.setValueAtTime(140, now);
    filt.frequency.linearRampToValueAtTime(360, now + dur * 0.42);
    filt.frequency.exponentialRampToValueAtTime(145, now + dur);

    const peak = (toFoley ? 0.088 : 0.044) * weight;
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(Math.max(0.001, peak), now + dur * 0.35);
    env.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    oscA.connect(filt);
    oscB.connect(filt);
    filt.connect(env);
    env.connect(toFoley ? this.foleyGain : this.ambientBus);
    if (this.seaCaveSend) env.connect(this.seaCaveSend);

    oscA.start(now);
    oscB.start(now);
    oscA.stop(now + dur + 0.05);
    oscB.stop(now + dur + 0.05);
  }

  private spawnRainOnGlassBurst(weight: number): void {
    if (!this.ctx || !this.ambientBus) return;
    const now = this.ctx.currentTime;
    const count = 2 + Math.floor(this.nextRand() * 3);
    for (let i = 0; i < count; i++) {
      const start = now + i * (0.032 + this.nextRand() * 0.045);
      const drop = this.ctx.createOscillator();
      const env = this.ctx.createGain();
      const panner = makePanner(this.ctx);
      panner.setPan((this.nextRand() - 0.5) * 1.65, start, 0.005);

      drop.type = "sine";
      const f = 1350 + this.nextRand() * 1350;
      drop.frequency.setValueAtTime(f, start);
      drop.frequency.exponentialRampToValueAtTime(f * 0.58, start + 0.032);

      env.gain.setValueAtTime(0.0001, start);
      env.gain.linearRampToValueAtTime(Math.max(0.0005, 0.014 * weight), start + 0.004);
      env.gain.exponentialRampToValueAtTime(0.0001, start + 0.038);

      drop.connect(env);
      env.connect(panner.node);
      panner.node.connect(this.stoneHallSend ?? this.ambientBus);
      drop.start(start);
      drop.stop(start + 0.046);
    }
  }

  private spawnPierTimberCreak(weight: number): void {
    if (!this.ctx || !this.ambientBus) return;
    const now = this.ctx.currentTime;
    const dur = 0.72 + this.nextRand() * 0.38;
    const osc = this.ctx.createOscillator();
    const filt = this.ctx.createBiquadFilter();
    const env = this.ctx.createGain();
    const panner = makePanner(this.ctx);
    panner.setPan((this.nextRand() - 0.5) * 1.2, now, 0.02);

    osc.type = "sawtooth";
    const startHz = 108 + this.nextRand() * 24;
    osc.frequency.setValueAtTime(startHz, now);
    osc.frequency.linearRampToValueAtTime(startHz * 0.72, now + dur * 0.58);
    osc.frequency.linearRampToValueAtTime(startHz * 0.84, now + dur);

    filt.type = "bandpass";
    filt.frequency.setValueAtTime(290, now);
    filt.frequency.linearRampToValueAtTime(195, now + dur);
    filt.Q.value = 5.5;

    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(Math.max(0.0005, 0.032 * weight), now + dur * 0.28);
    env.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    osc.connect(filt);
    filt.connect(env);
    env.connect(panner.node);
    panner.node.connect(this.ambientBus);
    if (this.seaCaveSend) panner.node.connect(this.seaCaveSend);

    osc.start(now);
    osc.stop(now + dur + 0.04);
  }

  private spawnChimeNote(freq: number, startTime: number, dur: number, peakGain: number, pan: number): void {
    if (!this.ctx || !this.ambientBus) return;
    const oscA = this.ctx.createOscillator();
    const oscB = this.ctx.createOscillator();
    const bGain = this.ctx.createGain();
    const env = this.ctx.createGain();
    const panner = makePanner(this.ctx);
    panner.setPan(pan, startTime, 0.01);

    oscA.type = "sine";
    oscB.type = "sine";
    oscA.frequency.setValueAtTime(freq, startTime);
    oscB.frequency.setValueAtTime(freq * 2.756, startTime); // metallic wind-chime overtone
    bGain.gain.value = 0.22;

    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(Math.max(0.0005, peakGain), startTime + 0.012);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + dur);

    oscA.connect(env);
    oscB.connect(bGain);
    bGain.connect(env);
    env.connect(panner.node);
    panner.node.connect(this.ambientBus);
    if (this.stoneHallSend) panner.node.connect(this.stoneHallSend);
    if (this.tapeDelaySend) panner.node.connect(this.tapeDelaySend);

    oscA.start(startTime);
    oscB.start(startTime);
    oscA.stop(startTime + dur + 0.04);
    oscB.stop(startTime + dur + 0.04);
  }

  /** Borrowed Hours: reverse-envelope pocket-watch chimes + time-scrape pitch-bends escalating per rewind! */
  private playRewindWeirdness(rewindCount: number): void {
    if (!this.ctx || !this.foleyGain || !this.mechanicBus) return;
    const now = this.ctx.currentTime;
    const params = computeRewindWeirdness(rewindCount);

    // 1. Layered time-reversed pocket-watch chime buffers
    params.chimeFreqs.forEach((freq, idx) => {
      if (!this.ctx || !this.foleyGain) return;
      const revBuf = buildReverseChimeBuffer(this.ctx, freq, params.chimeDuration, params.dissonance);
      const src = this.ctx.createBufferSource();
      src.buffer = revBuf;
      const env = this.ctx.createGain();
      env.gain.value = 0.095 / Math.sqrt(params.chimeFreqs.length);
      const panner = makePanner(this.ctx);
      panner.setPan(clamp(-0.65 + idx * 0.45, -0.85, 0.85), now, 0.01);
      src.connect(env);
      env.connect(panner.node);
      panner.node.connect(this.foleyGain);
      if (this.tapeDelaySend) panner.node.connect(this.tapeDelaySend);
      if (this.seaCaveSend) panner.node.connect(this.seaCaveSend);
      src.start(now + idx * 0.045);
    });

    // 2. Time-scrape pitch-bend (metal watch hand dragging backward across brass teeth)
    const scrape = this.ctx.createOscillator();
    const scrapeFilter = this.ctx.createBiquadFilter();
    const scrapeEnv = this.ctx.createGain();
    scrape.type = "sawtooth";
    scrape.frequency.setValueAtTime(params.scrapeStartHz, now);
    scrape.frequency.exponentialRampToValueAtTime(params.scrapeEndHz, now + params.scrapeDuration * 0.72);
    scrape.frequency.exponentialRampToValueAtTime(params.scrapeStartHz * 1.18, now + params.scrapeDuration);

    scrapeFilter.type = "bandpass";
    scrapeFilter.frequency.setValueAtTime(1400, now);
    scrapeFilter.frequency.exponentialRampToValueAtTime(340, now + params.scrapeDuration * 0.72);
    scrapeFilter.Q.value = 4.2 + params.dissonance * 3.5;

    scrapeEnv.gain.setValueAtTime(0.001, now);
    scrapeEnv.gain.linearRampToValueAtTime(0.095, now + 0.04);
    scrapeEnv.gain.exponentialRampToValueAtTime(0.0001, now + params.scrapeDuration);

    scrape.connect(scrapeFilter);
    scrapeFilter.connect(scrapeEnv);
    scrapeEnv.connect(this.foleyGain);
    if (this.tapeDelaySend) scrapeEnv.connect(this.tapeDelaySend);
    scrape.start(now);
    scrape.stop(now + params.scrapeDuration + 0.04);

    // 3. Momentary tape-flutter jolt
    if (this.tapeFlutterGain) {
      this.tapeFlutterGain.gain.setValueAtTime(params.flutterBoost, now);
      this.tapeFlutterGain.gain.setTargetAtTime(0.0008, now + 0.35, 0.4);
    }
  }

  /** Choir of Machines: industrial 4/4 iron press pulse. */
  private spawnPrintworksPulse(beat: number, intensity: number): void {
    if (!this.ctx || !this.mechanicBus) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    osc.type = beat === 0 ? "sine" : "triangle";
    const startHz = beat === 0 ? 115 : beat === 2 ? 165 : 280;
    osc.frequency.setValueAtTime(startHz, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.075);
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime((beat === 0 ? 0.048 : 0.026) * intensity, now + 0.005);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);
    osc.connect(env);
    env.connect(this.mechanicBus);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  /** Choir of Machines: eccentric tuned metallic / woodblock / reed stray voice spawned by missed beats. */
  private spawnStrayChoirVoice(
    freqHz: number,
    timbre: "metallic" | "woodblock" | "reed",
    pan: number,
    intensity: number,
  ): void {
    if (!this.ctx || !this.mechanicBus) return;
    const now = this.ctx.currentTime;
    const panner = makePanner(this.ctx);
    panner.setPan(pan, now, 0.005);
    panner.node.connect(this.mechanicBus);
    if (this.stoneHallSend) panner.node.connect(this.stoneHallSend);

    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    if (timbre === "woodblock") {
      osc.type = "triangle";
      osc.frequency.setValueAtTime(freqHz * 1.06, now);
      osc.frequency.exponentialRampToValueAtTime(freqHz, now + 0.022);
      env.gain.setValueAtTime(0.0001, now);
      env.gain.linearRampToValueAtTime(0.042 * intensity, now + 0.003);
      env.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);
      osc.connect(env);
      env.connect(panner.node);
      osc.start(now);
      osc.stop(now + 0.13);
    } else if (timbre === "metallic") {
      osc.type = "sine";
      const mod = this.ctx.createOscillator();
      const modGain = this.ctx.createGain();
      osc.frequency.setValueAtTime(freqHz, now);
      mod.frequency.setValueAtTime(freqHz * 2.41, now);
      modGain.gain.setValueAtTime(freqHz * 0.45, now);
      modGain.gain.exponentialRampToValueAtTime(1, now + 0.34);
      mod.connect(modGain);
      modGain.connect(osc.frequency);
      env.gain.setValueAtTime(0.0001, now);
      env.gain.linearRampToValueAtTime(0.036 * intensity, now + 0.006);
      env.gain.exponentialRampToValueAtTime(0.0001, now + 0.42);
      osc.connect(env);
      env.connect(panner.node);
      osc.start(now);
      mod.start(now);
      osc.stop(now + 0.45);
      mod.stop(now + 0.45);
    } else {
      // Eccentric reed pipe
      osc.type = "sawtooth";
      const filt = this.ctx.createBiquadFilter();
      filt.type = "bandpass";
      filt.frequency.value = freqHz * 1.8;
      filt.Q.value = 3.2;
      osc.frequency.setValueAtTime(freqHz, now);
      env.gain.setValueAtTime(0.0001, now);
      env.gain.linearRampToValueAtTime(0.03 * intensity, now + 0.035);
      env.gain.exponentialRampToValueAtTime(0.0001, now + 0.36);
      osc.connect(filt);
      filt.connect(env);
      env.connect(panner.node);
      osc.start(now);
      osc.stop(now + 0.4);
    }
  }

  /** Echo Cartographer & Salt and Silence: real 6-tap spatial cave echoes shifting decay & pitch with scarcity. */
  private playMultiTapCaveEcho(baseFreq: number): void {
    if (!this.ctx || !this.foleyGain) return;
    const now = this.ctx.currentTime;
    const plan = computeEchoParameters(this.sceneCtx.voiceScarcity, this.sceneCtx.caveDepth);

    // Initial direct shout / voice syllable
    this.spawnEchoTap(baseFreq, now, 0.082, 0, plan.filterHz, 0.24, plan.caveSend);

    // Multi-tap spatial cave reflections bouncing L <-> R with scarcity-driven decay & pitch shift
    for (const tap of plan.taps) {
      const tapStart = now + tap.delaySeconds;
      const tapFreq = baseFreq * tap.pitchRatio;
      const tapFilt = Math.max(380, plan.filterHz * Math.pow(0.84, tap.delaySeconds * 2.2));
      this.spawnEchoTap(tapFreq, tapStart, 0.085 * tap.gain, tap.pan, tapFilt, 0.28 + plan.baseDecay * 0.22, plan.caveSend);
    }
  }

  private spawnEchoTap(
    freq: number,
    startTime: number,
    peakGain: number,
    pan: number,
    filterHz: number,
    dur: number,
    caveSendAmt: number,
  ): void {
    if (!this.ctx || !this.foleyGain) return;
    const osc = this.ctx.createOscillator();
    const filt = this.ctx.createBiquadFilter();
    const env = this.ctx.createGain();
    const panner = makePanner(this.ctx);
    panner.setPan(pan, startTime, 0.01);

    osc.type = "sine";
    osc.frequency.setValueAtTime(freq, startTime);
    osc.frequency.exponentialRampToValueAtTime(freq * 1.08, startTime + dur);

    filt.type = "lowpass";
    filt.frequency.value = filterHz;

    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(Math.max(0.0005, peakGain), startTime + 0.018);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + dur);

    osc.connect(filt);
    filt.connect(env);
    env.connect(panner.node);
    panner.node.connect(this.foleyGain);
    if (this.seaCaveSend && caveSendAmt > 0.1) {
      const sendTap = this.ctx.createGain();
      sendTap.gain.value = caveSendAmt;
      panner.node.connect(sendTap);
      sendTap.connect(this.seaCaveSend);
    }
    osc.start(startTime);
    osc.stop(startTime + dur + 0.03);
  }

  /** Switchboard City: tactile brass plug-in click + rapid rotary dial relay pulses. */
  private playSwitchboardPatchFoley(isPlugIn: boolean): void {
    if (!this.ctx || !this.foleyGain) return;
    const now = this.ctx.currentTime;

    // 1. Crisp mechanical brass jack click
    if (this.clickBuf) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.clickBuf;
      const filt = this.ctx.createBiquadFilter();
      filt.type = "bandpass";
      filt.frequency.value = isPlugIn ? 2100 : 2850;
      filt.Q.value = 3.2;
      const env = this.ctx.createGain();
      env.gain.setValueAtTime(0.14, now);
      env.gain.exponentialRampToValueAtTime(0.0001, now + 0.048);
      src.connect(filt);
      filt.connect(env);
      env.connect(this.foleyGain);
      src.start(now);
      src.stop(now + 0.055);
    }

    // 2. Resonant brass sleeve ring
    const ring = this.ctx.createOscillator();
    const ringEnv = this.ctx.createGain();
    ring.type = "triangle";
    ring.frequency.setValueAtTime(isPlugIn ? 520 : 880, now);
    ring.frequency.exponentialRampToValueAtTime(isPlugIn ? 190 : 540, now + 0.075);
    ringEnv.gain.setValueAtTime(0.075, now);
    ringEnv.gain.exponentialRampToValueAtTime(0.0001, now + 0.085);
    ring.connect(ringEnv);
    ringEnv.connect(this.foleyGain);
    ring.start(now);
    ring.stop(now + 0.095);

    // 3. Rotary dial pulse train (4-6 rapid electromagnetic clicks at ~10.5 Hz)
    if (isPlugIn) {
      const pulses = 4 + (this.sceneCtx.crossPatchedCount % 3);
      for (let i = 0; i < pulses; i++) {
        const t = now + 0.085 + i * 0.068;
        const pOsc = this.ctx.createOscillator();
        const pEnv = this.ctx.createGain();
        pOsc.type = "square";
        pOsc.frequency.setValueAtTime(1420 + i * 45, t);
        pEnv.gain.setValueAtTime(0.0001, t);
        pEnv.gain.linearRampToValueAtTime(0.028, t + 0.002);
        pEnv.gain.exponentialRampToValueAtTime(0.0001, t + 0.018);
        pOsc.connect(pEnv);
        pEnv.connect(this.foleyGain);
        if (this.tapeDelaySend) pEnv.connect(this.tapeDelaySend);
        pOsc.start(t);
        pOsc.stop(t + 0.024);
      }
    }
  }

  /** Symmetry Thief: shimmering mirrored interval chords (dry voice + opposite-panned water reflection). */
  private spawnMirroredChord(stolenCount: number, weight: number): void {
    if (!this.ctx || !this.mechanicBus) return;
    const now = this.ctx.currentTime;
    const pair = computeMirrorIntervals(stolenCount);
    const plan = computeStemTargets(this.stemWeights, this.ambientIntensity, this.sceneCtx);

    const voices = [
      { freq: pair.dryHz, pan: -pair.panSpread, detune: 0 },
      { freq: pair.reflectionHz, pan: pair.panSpread, detune: pair.detuneCents },
      { freq: pair.dryHz * 2, pan: pair.panSpread * 0.5, detune: -pair.detuneCents * 0.6 },
    ];
    voices.forEach((v, idx) => {
      if (!this.ctx || !this.mechanicBus) return;
      const start = now + idx * 0.035;
      const osc = this.ctx.createOscillator();
      const filt = this.ctx.createBiquadFilter();
      const env = this.ctx.createGain();
      const panner = makePanner(this.ctx);
      panner.setPan(v.pan, start, 0.01);

      osc.type = idx === 1 ? "triangle" : "sine";
      osc.frequency.setValueAtTime(v.freq, start);
      osc.detune.value = v.detune;
      filt.type = "lowpass";
      filt.frequency.value = plan.mirrorFilterHz;

      const dur = 1.25;
      env.gain.setValueAtTime(0.0001, start);
      env.gain.linearRampToValueAtTime(Math.max(0.0005, 0.036 * weight), start + 0.045);
      env.gain.exponentialRampToValueAtTime(0.0001, start + dur);

      osc.connect(filt);
      filt.connect(env);
      env.connect(panner.node);
      panner.node.connect(this.mechanicBus);
      if (this.stoneHallSend) panner.node.connect(this.stoneHallSend);
      if (this.tapeDelaySend) panner.node.connect(this.tapeDelaySend);

      osc.start(start);
      osc.stop(start + dur + 0.04);
    });
  }

  /** Local Gravity Garden: descending harmonic glissando when a rushed stone/seed spirals into the wick. */
  private playSpiralWickGlissando(): void {
    if (!this.ctx || !this.foleyGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(659.25, now);
    osc.frequency.exponentialRampToValueAtTime(220.0, now + 0.36);
    env.gain.setValueAtTime(0.052, now);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 0.38);
    osc.connect(env);
    env.connect(this.foleyGain);
    if (this.tapeDelaySend) env.connect(this.tapeDelaySend);
    osc.start(now);
    osc.stop(now + 0.41);
  }

  /** Tactile, in-key micro-harmonic glass/felt detent when hovering a live canvas target. */
  playHoverDetent(pitchNorm = 0.5, pan?: number): void {
    const nowWall = this.reactivityClock;
    if (nowWall - this.lastHoverDetentTime < 0.12) return;
    this.lastHoverDetentTime = nowWall;
    this.foleyImpulse = Math.max(this.foleyImpulse, 0.26);
    if (!this.started || !this.ctx || !this.foleyGain || this.muted) return;

    const now = this.ctx.currentTime;
    const p = clamp(pitchNorm, 0, 1);
    const freq = pickInKeyPitch(this.palette, p, true);
    const stereoPan = pan !== undefined ? clamp(pan, -0.78, 0.78) : (p - 0.5) * 0.7;

    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    const panner = makePanner(this.ctx);
    panner.setPan(stereoPan, now, 0.01);

    osc.type = "sine";
    osc.frequency.setValueAtTime(freq, now);
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(0.024 * (0.45 + 0.55 * this.ambientIntensity), now + 0.012);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);

    osc.connect(env);
    env.connect(panner.node);
    panner.node.connect(this.foleyGain);
    if (this.stoneHallSend) panner.node.connect(this.stoneHallSend);
    osc.start(now);
    osc.stop(now + 0.32);
  }

  /** Subtle dry-brush charcoal / cotton-paper rustle synced to analogue pointer drag velocity. */
  playPaperRustle(velocity: number, pan = 0): void {
    const vel = clamp(velocity, 0, 1);
    if (vel < 0.12) return;
    const nowWall = this.reactivityClock;
    if (nowWall - this.lastRustleTime < 0.13) return;
    this.lastRustleTime = nowWall;
    this.foleyImpulse = Math.max(this.foleyImpulse, vel * 0.3);
    if (!this.started || !this.ctx || !this.foleyGain || !this.clickBuf || this.muted) return;

    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.clickBuf;
    const filt = this.ctx.createBiquadFilter();
    filt.type = "bandpass";
    filt.frequency.value = 950 + vel * 1450;
    filt.Q.value = 1.6;
    const env = this.ctx.createGain();
    const panner = makePanner(this.ctx);
    panner.setPan(clamp(pan, -0.8, 0.8), now, 0.01);

    const amp = (0.012 + vel * 0.032) * (0.45 + 0.55 * this.ambientIntensity);
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(amp, now + 0.008);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 0.052);

    src.connect(filt);
    filt.connect(env);
    env.connect(panner.node);
    panner.node.connect(this.foleyGain);
    src.start(now);
    src.stop(now + 0.058);
  }

  /**
   * Zero-allocation per-frame audio reactivity sampler.
   * Reads the live WebAudio AnalyserNode when unmuted and running, and gracefully
   * returns a gentle synthetic coastal breath curve when muted or before audio unlocks.
   */
  sampleReactivity(dt = 1 / 60): AudioReactivityFrame {
    const safeDt = clamp(dt, 0, 0.15);
    this.reactivityClock += safeDt;
    this.foleyImpulse *= Math.exp(-safeDt * 6.5);
    if (this.foleyImpulse < 0.002) this.foleyImpulse = 0;

    if (
      this.started &&
      !this.muted &&
      this.volume > 0.001 &&
      this.ctx &&
      this.ctx.state === "running" &&
      this.analyser
    ) {
      this.analyser.getByteFrequencyData(this.freqBins);
      this.analyser.getByteTimeDomainData(this.timeBins);
      return analyzeAnalyserBins(
        this.freqBins,
        this.timeBins,
        this.ctx.sampleRate,
        this.reactivityClock,
        safeDt,
        this.foleyImpulse,
        this.activeEmotion,
        this.reactivity,
      );
    }

    return computeSyntheticReactivity(
      this.reactivityClock,
      this.activeEmotion,
      this.foleyImpulse,
      this.reactivity,
    );
  }

  get running(): boolean {
    return this.started;
  }

  getStateSummary(): AudioDiagnostics {
    return {
      running: this.started,
      muted: this.muted,
      masterVolume: this.volume,
      ambientIntensity: this.ambientIntensity,
      activeEmotion: this.activeEmotion,
      activeScene: this.sceneCtx.sceneId,
      stemWeights: { ...this.stemWeights },
      rewindCount: this.sceneCtx.rewindCount,
      strayVoices: this.sceneCtx.strayVoices,
      crossPatchedCount: this.sceneCtx.crossPatchedCount,
      activeOrbitVoices:
        this.sceneCtx.sceneId === "local_gravity_garden" ? Math.min(6, this.sceneCtx.orbits.length) : 0,
      analyserAttached: this.analyser !== null,
      activeKey: this.palette.keyName,
      guidanceProximity: Math.round(this.guidanceCue.proximity * 1000) / 1000,
      musicBusActive: this.musicBus !== null && this.ambientIntensity > 0.001,
      reactivity: {
        bass: Math.round(this.reactivity.bass * 1000) / 1000,
        mid: Math.round(this.reactivity.mid * 1000) / 1000,
        high: Math.round(this.reactivity.high * 1000) / 1000,
        rms: Math.round(this.reactivity.rms * 1000) / 1000,
        transient: Math.round(this.reactivity.transient * 1000) / 1000,
        breath: Math.round(this.reactivity.breath * 1000) / 1000,
        live: this.reactivity.live,
      },
    };
  }

  dispose(): void {
    for (const src of this.persistentSources) {
      try {
        src.stop();
        src.disconnect();
      } catch {
        // ignore teardown errors
      }
    }
    this.persistentSources = [];
    this.orbitSlots = [];
    this.stemNodes = null;
    try {
      void this.ctx?.close();
    } catch {
      // ignore teardown errors
    }
    this.ctx = null;
    this.masterGain = null;
    this.analyser = null;
    this.foleyImpulse = 0;
    this.ambientBus = null;
    this.musicBus = null;
    this.foleyGain = null;
    this.mechanicBus = null;
    this.proximityOscA = null;
    this.proximityOscB = null;
    this.proximityFilter = null;
    this.proximityGain = null;
    this.proximityPanner = null;
    this.ghostFormantA = null;
    this.ghostFormantB = null;
    this.ghostChoirGain = null;
    this.stoneHallSend = null;
    this.seaCaveSend = null;
    this.tapeDelaySend = null;
    this.tapeWowGainL = null;
    this.tapeWowGainR = null;
    this.tapeFlutterGain = null;
    this.tapeFbL = null;
    this.tapeFbR = null;
    this.stormRainGain = null;
    this.airShimmerFilter = null;
    this.radioStaticGain = null;
    this.radioFilter = null;
    this.radioCarrierOsc = null;
    this.cavePresenceGain = null;
    this.cavePresenceFilter = null;
    this.clickBuf = null;
    this.started = false;
  }
}
