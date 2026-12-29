import { clamp } from "@demos/core";
import { AUDIO_DEFAULTS, type EmotionalState, GUIDANCE_TUNING, type MechanicId } from "../content/index.ts";
import type { FoleyCue, GameSettings, InteractionKind, NarrativeState, SceneSnapshot } from "../world/index.ts";
import {
  buildCharcoalGrainBuffer,
  buildClickNoiseBuffer,
  buildFeltHammerBuffer,
  buildPaperRustleBuffer,
  buildPebbleTapBuffer,
  buildPinkNoiseBuffer,
  buildReverseChimeBuffer,
  buildSeaCaveImpulse,
  buildStoneHallImpulse,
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
  IDLE_POINTER_TELEMETRY,
  type PointerAudioTelemetry,
  SILENT_ENERGY_BANDS,
  type StemWeights,
  computeChoirPolyrhythm,
  computeEchoParameters,
  computeGroundedChimeBloom,
  computeMirrorIntervals,
  computeOrbitPartials,
  computeRewindWeirdness,
  computeStemTargets,
  createDefaultSceneContext,
  createStemWeights,
  extractAudioSceneContext,
  resolveHarmonicPalette,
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
}

const CLOCKWORK_INTERVALS: readonly number[] = [0.24, 0.24, 0.19, 0.31, 0.22, 0.29];
const STORM_FOGHORN_NOTES: readonly number[] = [65.41, 73.42, 82.41, 87.31];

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
  private ambientBus: GainNode | null = null;
  private foleyGain: GainNode | null = null;
  private mechanicBus: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private fftBins: Uint8Array<ArrayBuffer> | null = null;
  private smoothedBands: AudioEnergyBands = SILENT_ENERGY_BANDS;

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
  private airGain: GainNode | null = null;
  private airShimmerFilter: BiquadFilterNode | null = null;

  // Subtle proximity resonance voice (swells gently on hover/proximity/drag toward active target)
  private proxOscA: OscillatorNode | null = null;
  private proxOscB: OscillatorNode | null = null;
  private proxGain: GainNode | null = null;
  private proxAirGain: GainNode | null = null;
  private proxFilter: BiquadFilterNode | null = null;
  private proxPan: PannerLike | null = null;

  // Continuous velocity-reactive charcoal-on-cotton-paper + coastal breeze drag foley bus
  private dragGain: GainNode | null = null;
  private dragPaperGain: GainNode | null = null;
  private dragCharcoalGain: GainNode | null = null;
  private dragBreezeGain: GainNode | null = null;
  private dragFormantFilter: BiquadFilterNode | null = null;
  private dragToothFilter: BiquadFilterNode | null = null;
  private dragBreezeFilter: BiquadFilterNode | null = null;
  private dragPan: PannerLike | null = null;

  // Continuous mechanic-weirdness nodes
  private radioStaticGain: GainNode | null = null;
  private radioFilter: BiquadFilterNode | null = null;
  private radioCarrierOsc: OscillatorNode | null = null;
  private cavePresenceGain: GainNode | null = null;
  private cavePresenceFilter: BiquadFilterNode | null = null;
  private orbitSlots: OrbitVoiceSlot[] = [];

  // Shared procedural buffers & persistent source nodes for clean teardown
  private clickBuf: AudioBuffer | null = null;
  private feltHammerBuf: AudioBuffer | null = null;
  private pinkBuf: AudioBuffer | null = null;
  private paperBuf: AudioBuffer | null = null;
  private woodTapBuf: AudioBuffer | null = null;
  private pebbleBuf: AudioBuffer | null = null;
  private woodCreakBuf: AudioBuffer | null = null;
  private persistentSources: AudioScheduledSourceNode[] = [];

  // Adaptive state & deterministic PRNG
  private activeEmotion: EmotionalState = "overbooked";
  private stemWeights: StemWeights = createStemWeights("overbooked");
  private sceneCtx: AudioSceneContext = createDefaultSceneContext("overbooked");
  private started = false;
  private muted = false;
  private ducked = false;
  private volume: number = AUDIO_DEFAULTS.masterVolume;
  private ambientIntensity: number = AUDIO_DEFAULTS.ambientIntensity;
  private prngSeed = 41821984;
  private variationCounter = 1;
  private foleyEvents = 0;
  private lastFoleyLayer: OrganicFoleyLayer | null = null;
  private lastPitchCents = 0;
  private lastDragActive = false;
  private lastDragGain = 0;
  private lastProxGain = 0;
  private lastHoverSighTime = -10;
  private lastGustTime = -10;

  // Generative scheduling accumulators
  private tickAcc = 0;
  private tickStep = 0;
  private pianoAcc = 0;
  private pianoStep = 0;
  private celloAcc = 0;
  private celloStep = 0;
  private glassAcc = 0;
  private glassStep = 0;
  private choirPadAcc = 0;
  private choirPadStep = 0;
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
  private idleShimmerAcc = 0;
  private waitingShimmerCooldown = 0;
  private lastBeckonTime = -10;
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
    const feltHammerBuf = buildFeltHammerBuffer(ctx);
    const paperBuf = buildPaperRustleBuffer(ctx);
    const charcoalBuf = buildCharcoalGrainBuffer(ctx);
    const woodTapBuf = buildWoodTapBuffer(ctx);
    const pebbleBuf = buildPebbleTapBuffer(ctx);
    const woodCreakBuf = buildWoodCreakBuffer(ctx);
    const stoneIr = buildStoneHallImpulse(ctx);
    const caveIr = buildSeaCaveImpulse(ctx);
    const sources: AudioScheduledSourceNode[] = [];

    // Master chain with gentle safety dynamics limiter + real-time AnalyserNode for audio-reactive visuals
    const master = ctx.createGain();
    master.gain.value = this.muted ? 0 : this.volume;

    const analyser: AnalyserNode | null =
      typeof ctx.createAnalyser === "function"
        ? (() => {
            const an = ctx.createAnalyser();
            an.fftSize = 256;
            an.smoothingTimeConstant = 0.82;
            return an;
          })()
        : null;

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
    if (analyser) {
      master.connect(analyser);
      analyser.connect(ctx.destination);
    } else {
      master.connect(ctx.destination);
    }

    // Core mix buses — ALL buses drop cleanly to exact 0 when muted or ambientIntensity === 0
    const isSilent = this.muted || this.ambientIntensity <= 0.0001;
    const ambientBus = ctx.createGain();
    ambientBus.gain.value = isSilent ? 0 : AUDIO_DEFAULTS.musicVolume;
    const foleyGain = ctx.createGain();
    foleyGain.gain.value = isSilent ? 0 : AUDIO_DEFAULTS.foleyVolume;
    const mechanicBus = ctx.createGain();
    mechanicBus.gain.value = isSilent ? 0 : AUDIO_DEFAULTS.musicVolume * 0.92;

    ambientBus.connect(outputBus);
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

    // D) Subtle hover/proximity/drag bowed-glass & acoustic string harmonic sigh (panned to pointer X)
    const proxOscA = ctx.createOscillator();
    const proxOscB = ctx.createOscillator();
    proxOscA.type = "sine";
    proxOscB.type = "triangle";
    proxOscA.frequency.value = 293.66;
    proxOscB.frequency.value = 440.0;
    const proxFilter = ctx.createBiquadFilter();
    proxFilter.type = "lowpass";
    proxFilter.frequency.value = 620;
    proxFilter.Q.value = 0.9;
    const proxGain = ctx.createGain();
    proxGain.gain.value = 0;
    const proxPan = makePanner(ctx);
    proxOscA.connect(proxFilter);
    proxOscB.connect(proxFilter);
    proxFilter.connect(proxGain);
    proxGain.connect(proxPan.node);
    proxPan.node.connect(ambientBus);
    proxPan.node.connect(stoneHallSend);
    proxOscA.start();
    proxOscB.start();
    sources.push(proxOscA, proxOscB);

    const proxAirSrc = ctx.createBufferSource();
    proxAirSrc.buffer = pinkBuf;
    proxAirSrc.loop = true;
    const proxAirFilt = ctx.createBiquadFilter();
    proxAirFilt.type = "bandpass";
    proxAirFilt.frequency.value = 920;
    proxAirFilt.Q.value = 2.6;
    const proxAirGain = ctx.createGain();
    proxAirGain.gain.value = 0;
    proxAirSrc.connect(proxAirFilt);
    proxAirFilt.connect(proxAirGain);
    proxAirGain.connect(proxPan.node);
    proxAirSrc.start(0, 1.3);
    sources.push(proxAirSrc);

    // E) Continuous velocity-reactive charcoal-on-cotton-paper & coastal breeze drag foley bus
    const dragGain = ctx.createGain();
    dragGain.gain.value = 0;
    const dragPan = makePanner(ctx);
    dragGain.connect(dragPan.node);
    dragPan.node.connect(foleyGain);
    dragPan.node.connect(stoneHallSend);

    const dragPaperSrc = ctx.createBufferSource();
    dragPaperSrc.buffer = pinkBuf;
    dragPaperSrc.loop = true;
    const dragFormantFilter = ctx.createBiquadFilter();
    dragFormantFilter.type = "bandpass";
    dragFormantFilter.frequency.value = 680;
    dragFormantFilter.Q.value = 1.7;
    const dragPaperGain = ctx.createGain();
    dragPaperGain.gain.value = 0.8;
    dragPaperSrc.connect(dragFormantFilter);
    dragFormantFilter.connect(dragPaperGain);
    dragPaperGain.connect(dragGain);
    dragPaperSrc.start(0, 0.25);
    sources.push(dragPaperSrc);

    const dragCharcoalSrc = ctx.createBufferSource();
    dragCharcoalSrc.buffer = charcoalBuf;
    dragCharcoalSrc.loop = true;
    const dragToothFilter = ctx.createBiquadFilter();
    dragToothFilter.type = "bandpass";
    dragToothFilter.frequency.value = 1450;
    dragToothFilter.Q.value = 2.4;
    const dragCharcoalGain = ctx.createGain();
    dragCharcoalGain.gain.value = 0.55;
    dragCharcoalSrc.connect(dragToothFilter);
    dragToothFilter.connect(dragCharcoalGain);
    dragCharcoalGain.connect(dragGain);
    dragCharcoalSrc.start(0, 0.6);
    sources.push(dragCharcoalSrc);

    const dragBreezeSrc = ctx.createBufferSource();
    dragBreezeSrc.buffer = pinkBuf;
    dragBreezeSrc.loop = true;
    const dragBreezeFilter = ctx.createBiquadFilter();
    dragBreezeFilter.type = "bandpass";
    dragBreezeFilter.frequency.value = 520;
    dragBreezeFilter.Q.value = 0.9;
    const dragBreezeGain = ctx.createGain();
    dragBreezeGain.gain.value = 0.65;
    dragBreezeSrc.connect(dragBreezeFilter);
    dragBreezeFilter.connect(dragBreezeGain);
    dragBreezeGain.connect(dragGain);
    dragBreezeSrc.start(0, 2.0);
    sources.push(dragBreezeSrc);

    this.ctx = ctx;
    this.masterGain = master;
    this.ambientBus = ambientBus;
    this.foleyGain = foleyGain;
    this.mechanicBus = mechanicBus;
    this.analyser = analyser;
    this.fftBins = analyser ? new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount)) : null;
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
    this.airGain = airGain;
    this.airShimmerFilter = airShimmerFilter;
    this.proxOscA = proxOscA;
    this.proxOscB = proxOscB;
    this.proxGain = proxGain;
    this.proxAirGain = proxAirGain;
    this.proxFilter = proxFilter;
    this.proxPan = proxPan;
    this.dragGain = dragGain;
    this.dragPaperGain = dragPaperGain;
    this.dragCharcoalGain = dragCharcoalGain;
    this.dragBreezeGain = dragBreezeGain;
    this.dragFormantFilter = dragFormantFilter;
    this.dragToothFilter = dragToothFilter;
    this.dragBreezeFilter = dragBreezeFilter;
    this.dragPan = dragPan;
    this.radioStaticGain = radioStaticGain;
    this.radioFilter = radioFilter;
    this.radioCarrierOsc = radioCarrier;
    this.cavePresenceGain = cavePresenceGain;
    this.cavePresenceFilter = cavePresenceFilter;
    this.orbitSlots = orbitSlots;
    this.clickBuf = clickBuf;
    this.feltHammerBuf = feltHammerBuf;
    this.pinkBuf = pinkBuf;
    this.paperBuf = paperBuf;
    this.woodTapBuf = woodTapBuf;
    this.pebbleBuf = pebbleBuf;
    this.woodCreakBuf = woodCreakBuf;
    this.persistentSources = sources;
  }

  applySettings(settings: GameSettings): void {
    this.muted = settings.muted;
    this.volume = clamp(settings.masterVolume, 0, 1);
    this.ambientIntensity = clamp(settings.ambientIntensity, 0, 1);
    if (this.masterGain && this.ctx) {
      const target = this.muted ? 0 : this.volume * (this.ducked ? 0.38 : 1);
      this.masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.04);
    }
    this.applyGraphTargets(0.08);
  }

  /** Softly fades audio when an organic overlay (such as the chapter help sheet) is open. */
  setDucked(ducked: boolean): void {
    if (this.ducked === ducked) return;
    this.ducked = ducked;
    if (this.masterGain && this.ctx) {
      const target = this.muted ? 0 : this.volume * (this.ducked ? 0.38 : 1);
      this.masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.14);
    }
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
    if (!this.started || !this.ctx || !this.ambientBus || this.muted || this.ambientIntensity <= 0.0001) return;
    const now = this.ctx.currentTime;
    const scale = this.ambientIntensity;
    if (!honest) {
      // Gentle compassionate suspended fifth release rather than harsh silence
      const pal = resolveHarmonicPalette(this.sceneCtx.actId, this.sceneCtx.endingId);
      pal.susChord.slice(0, 3).forEach((freq, idx) => {
        this.spawnFeltPianoNote(freq, 0.022 * scale, -0.3 + idx * 0.3, now + idx * 0.09, 1.8);
      });
      return;
    }
    const plan = computeGroundedChimeBloom(truthsSpoken);
    plan.notes.forEach((freq, idx) => {
      if (!this.ctx || !this.ambientBus) return;
      const start = now + idx * plan.spreadSeconds;
      const pan = clamp(-0.7 + (idx / Math.max(1, plan.notes.length - 1)) * 1.4, -0.85, 0.85);
      this.spawnChimeNote(freq, start, 1.75, plan.gain * scale, pan);
    });
    this.playActRelease();
  }

  /** Warm ascending felt-piano & chime flourish when a chapter's lantern lights up. */
  playCompletionFlourish(screenX = 0.5): void {
    if (!this.started || !this.ctx || !this.ambientBus || this.muted || this.ambientIntensity <= 0.0001) return;
    const now = this.ctx.currentTime;
    const scale = this.ambientIntensity;
    const pal = resolveHarmonicPalette(this.sceneCtx.actId, this.sceneCtx.endingId);
    const rootPan = clamp((screenX - 0.5) * 0.9, -0.5, 0.5);
    const notes = [
      pal.melodyScale[0]!,
      pal.melodyScale[2]!,
      pal.melodyScale[4]!,
      pal.melodyScale[6] ?? pal.susChord[3]!,
    ];
    notes.forEach((freq, idx) => {
      const t = now + idx * 0.085;
      const pan = clamp(rootPan + (idx - 1.5) * 0.24, -0.75, 0.75);
      this.spawnFeltPianoNote(freq, (0.028 - idx * 0.002) * scale, pan, t, 2.2);
      this.spawnChimeNote(freq * 2, t + 0.03, 1.5, 0.011 * scale, -pan);
    });
  }

  /** Soft stereo-panned melodic beckoning cue tied to active interaction's screen X. */
  playBeckonCue(screenX: number, hintStep = 0): void {
    if (!this.started || !this.ctx || !this.ambientBus || this.muted || this.ambientIntensity <= 0.0001) return;
    const now = this.ctx.currentTime;
    if (now - this.lastBeckonTime < GUIDANCE_TUNING.beckonCooldownSec * 0.35) return;
    this.lastBeckonTime = now;
    const pal = resolveHarmonicPalette(this.sceneCtx.actId, this.sceneCtx.endingId);
    const pan = clamp((screenX - 0.5) * 1.7, -0.85, 0.85);
    const note = pal.melodyScale[(hintStep + 2) % pal.melodyScale.length]!;
    this.spawnFeltPianoNote(note, 0.026 * this.ambientIntensity, pan, now, 1.5);
    this.spawnChimeNote(note * 2, now + 0.045, 1.15, 0.011 * this.ambientIntensity, pan);
  }

  private nextVariation() {
    this.variationCounter++;
    const v = computeOrganicVariation(this.prngSeed + this.variationCounter * 7919);
    this.lastPitchCents = v.pitchCents;
    return v;
  }

  /** Velocity-reactive charcoal-on-cotton-paper grain & coastal breeze-brush drag foley. */
  updateDragFoley(
    velocity: number,
    pointerX: number,
    pointerDown: boolean,
    interactionKind: InteractionKind = "tap",
  ): void {
    const plan = computeDragFoleyPlan(
      velocity,
      pointerX,
      pointerDown,
      interactionKind,
      this.ambientIntensity,
      this.muted,
    );
    this.lastDragActive = plan.active;
    this.lastDragGain = plan.masterGain;

    if (!this.started || !this.ctx || !this.dragGain || !this.dragPan) return;
    const now = this.ctx.currentTime;
    if (!plan.active) {
      this.dragGain.gain.setTargetAtTime(0, now, 0.045);
      return;
    }
    this.dragGain.gain.setTargetAtTime(plan.masterGain, now, 0.032);
    this.dragPaperGain?.gain.setTargetAtTime(plan.paperGain, now, 0.05);
    this.dragCharcoalGain?.gain.setTargetAtTime(plan.charcoalGain, now, 0.05);
    this.dragBreezeGain?.gain.setTargetAtTime(plan.breezeGain, now, 0.06);
    this.dragFormantFilter?.frequency.setTargetAtTime(plan.formantHz, now, 0.045);
    this.dragFormantFilter?.Q.setTargetAtTime(plan.formantQ, now, 0.06);
    this.dragToothFilter?.frequency.setTargetAtTime(plan.toothHz, now, 0.045);
    this.dragBreezeFilter?.frequency.setTargetAtTime(plan.breezeHz, now, 0.06);
    this.dragPan.setPan(plan.pan, now, 0.035);
  }

  /** Subtle rising bowed-glass / acoustic string sigh when hovering, approaching, or dragging near the active subject. */
  updateProximityResonance(proximity: number, screenX: number, dragging: boolean): void {
    const plan = computeProximitySighPlan(
      proximity,
      screenX,
      dragging,
      this.sceneCtx.actId,
      this.sceneCtx.endingId,
      this.ambientIntensity,
      this.muted,
    );
    this.lastProxGain = plan.gain;

    if (
      !this.started ||
      !this.ctx ||
      !this.proxGain ||
      !this.proxOscA ||
      !this.proxOscB ||
      !this.proxFilter ||
      !this.proxPan
    ) {
      return;
    }
    const now = this.ctx.currentTime;
    if (!plan.active) {
      this.proxGain.gain.setTargetAtTime(0, now, 0.06);
      this.proxAirGain?.gain.setTargetAtTime(0, now, 0.06);
      return;
    }
    this.proxOscA.frequency.setTargetAtTime(plan.baseHz, now, 0.08);
    this.proxOscB.frequency.setTargetAtTime(plan.fifthHz, now, 0.08);
    this.proxFilter.frequency.setTargetAtTime(plan.filterHz, now, 0.08);
    this.proxGain.gain.setTargetAtTime(plan.gain, now, 0.09);
    this.proxAirGain?.gain.setTargetAtTime(plan.airGain, now, 0.09);
    this.proxPan.setPan(plan.pan, now, 0.06);
  }

  /** Whisper-soft bowed-glass harmonic sigh triggered when cursor first glides onto an interactive subject. */
  playHoverSigh(screenX: number, interactionKind: InteractionKind = "tap"): void {
    if (!this.started || !this.ctx || !this.foleyGain || this.muted || this.ambientIntensity <= 0.0001) return;
    const now = this.ctx.currentTime;
    if (now - this.lastHoverSighTime < 0.65) return;
    this.lastHoverSighTime = now;
    const v = this.nextVariation();
    const pal = resolveHarmonicPalette(this.sceneCtx.actId, this.sceneCtx.endingId);
    const freq = (pal.glassNotes[0] ?? pal.rootHz * 4) * v.pitchRatio;
    const pan = clamp((screenX - 0.5) * 1.5 + v.panJitter, -0.82, 0.82);
    const scale = this.ambientIntensity;

    // Gentle acoustic string/glass harmonic shimmer
    this.spawnBowedGlass(freq * (interactionKind === "dial" ? 1 : 0.5), 0.011 * scale, 1.35 * v.decayScale, pan);
    // Tiny breathy cotton-air whisper
    if (this.pinkBuf) {
      const air = this.ctx.createBufferSource();
      air.buffer = this.pinkBuf;
      const filt = this.ctx.createBiquadFilter();
      filt.type = "bandpass";
      filt.frequency.value = clamp(920 * v.filterScale, 550, 1550);
      filt.Q.value = 2.6;
      const env = this.ctx.createGain();
      env.gain.setValueAtTime(0.0001, now);
      env.gain.linearRampToValueAtTime(0.01 * scale, now + 0.14);
      env.gain.exponentialRampToValueAtTime(0.0001, now + 0.62 * v.decayScale);
      const panner = makePanner(this.ctx);
      panner.setPan(pan, now, 0.02);
      air.connect(filt);
      filt.connect(env);
      env.connect(panner.node);
      panner.node.connect(this.foleyGain);
      air.start(now, this.nextRand() * 2);
      air.stop(now + 0.68 * v.decayScale);
    }
  }

  /** Reassuring off-target nudge: cotton-paper brush + muffled wooden knock + whisper harmonic (zero error buzz!). */
  playGentleNudge(screenX: number): void {
    if (!this.started || !this.ctx || !this.foleyGain || this.muted || this.ambientIntensity <= 0.0001) return;
    const v = this.nextVariation();
    const plan = computeOffTargetNudgePlan(
      screenX,
      this.sceneCtx.actId,
      this.sceneCtx.endingId,
      v,
      this.ambientIntensity,
      this.muted,
    );
    if (!plan.active) return;

    this.foleyEvents++;
    this.lastFoleyLayer = "paper_wood";
    const now = this.ctx.currentTime;
    const panner = makePanner(this.ctx);
    panner.setPan(plan.pan, now, 0.01);
    panner.node.connect(this.foleyGain);
    if (this.stoneHallSend) {
      const send = this.ctx.createGain();
      send.gain.value = 0.24;
      panner.node.connect(send);
      send.connect(this.stoneHallSend);
    }

    // 1. Soft cotton-paper brush
    if (this.paperBuf) {
      const paper = this.ctx.createBufferSource();
      paper.buffer = this.paperBuf;
      const filt = this.ctx.createBiquadFilter();
      filt.type = "bandpass";
      filt.frequency.value = clamp(780 * v.filterScale, 480, 1280);
      filt.Q.value = 1.4;
      const env = this.ctx.createGain();
      env.gain.setValueAtTime(0.0001, now);
      env.gain.linearRampToValueAtTime(plan.brushGain, now + 0.018 * v.attackScale);
      env.gain.exponentialRampToValueAtTime(0.0001, now + 0.16 * v.decayScale);
      paper.connect(filt);
      filt.connect(env);
      env.connect(panner.node);
      paper.start(now, this.nextRand() * 0.04);
      paper.stop(now + 0.19 * v.decayScale);
    }

    // 2. Muffled wooden knock
    if (this.woodTapBuf) {
      const knock = this.ctx.createBufferSource();
      knock.buffer = this.woodTapBuf;
      const kFilt = this.ctx.createBiquadFilter();
      kFilt.type = "lowpass";
      kFilt.frequency.value = clamp(420 * v.filterScale, 260, 620);
      const kEnv = this.ctx.createGain();
      kEnv.gain.setValueAtTime(plan.knockGain, now + 0.004);
      kEnv.gain.exponentialRampToValueAtTime(0.0001, now + 0.068 * v.decayScale);
      knock.connect(kFilt);
      kFilt.connect(kEnv);
      kEnv.connect(panner.node);
      knock.start(now + 0.004);
      knock.stop(now + 0.08 * v.decayScale);
    }
    const body = this.ctx.createOscillator();
    const bodyEnv = this.ctx.createGain();
    body.type = "triangle";
    body.frequency.setValueAtTime(plan.knockFreqHz, now);
    body.frequency.exponentialRampToValueAtTime(plan.knockFreqHz * 0.72, now + 0.075);
    const bodyFilt = this.ctx.createBiquadFilter();
    bodyFilt.type = "lowpass";
    bodyFilt.frequency.value = 540;
    bodyEnv.gain.setValueAtTime(0.0001, now);
    bodyEnv.gain.linearRampToValueAtTime(plan.knockGain * 0.48, now + 0.006);
    bodyEnv.gain.exponentialRampToValueAtTime(0.0001, now + 0.095 * v.decayScale);
    body.connect(bodyFilt);
    bodyFilt.connect(bodyEnv);
    bodyEnv.connect(panner.node);
    body.start(now);
    body.stop(now + 0.11 * v.decayScale);

    // 3. Whisper-quiet Act-keyed felt harmonic ghost (warm & reassuring)
    this.spawnFeltPianoNote(plan.ghostHarmonicHz, plan.ghostGain, plan.pan, now + 0.01, 0.72 * v.decayScale, true);
  }

  /** Warm resonant harmonic lift on meaningful interaction or completion. */
  playHarmonicLift(screenX: number, stepIndex = 0, interactionKind: InteractionKind = "tap"): void {
    if (!this.started || !this.ctx || !this.foleyGain || this.muted || this.ambientIntensity <= 0.0001) return;
    const now = this.ctx.currentTime;
    const v = this.nextVariation();
    const pal = resolveHarmonicPalette(this.sceneCtx.actId, this.sceneCtx.endingId);
    const pan = clamp((screenX - 0.5) * 1.5 + v.panJitter, -0.78, 0.78);
    const root = pal.melodyScale[stepIndex % pal.melodyScale.length]! * v.pitchRatio;
    const scale = this.ambientIntensity;

    // Gentle damped felt-piano fifth bloom
    this.spawnFeltPianoNote(root, 0.028 * scale, pan, now, 1.35 * v.decayScale, true);
    this.spawnFeltPianoNote(
      root * 1.5,
      0.018 * scale,
      clamp(pan + 0.22, -0.82, 0.82),
      now + 0.068 * v.attackScale,
      1.55 * v.decayScale,
      true,
    );
    // Subtle soft glass-lantern overtone scaled to interaction flavour
    const overtoneGain = (interactionKind === "dial" || interactionKind === "hold" ? 0.014 : 0.01) * scale;
    this.spawnChimeNote(root * 2, now + 0.11, 1.2 * v.decayScale, overtoneGain, clamp(pan - 0.18, -0.82, 0.82));
  }

  /** Organic coastal breeze-breath + linen/paper flutter + distant wooden harbour creak + hopeful chord release. */
  playTransitionGust(gustStrength = 0.85, dirX = 0.35, actChanged = false, suppressChord = false): void {
    if (!this.started || !this.ctx || !this.foleyGain || this.muted || this.ambientIntensity <= 0.0001) return;
    const now = this.ctx.currentTime;
    // Prevent overlapping duplicate gusts within 120ms (unless it's an Act change)
    if (!actChanged && now - this.lastGustTime < 0.12) return;
    this.lastGustTime = now;

    const plan = computeTransitionGustPlan(gustStrength, dirX, actChanged, this.ambientIntensity, this.muted);
    if (!plan.active) return;

    const v = this.nextVariation();
    const dur = plan.durationSec * v.decayScale;
    const panner = makePanner(this.ctx);
    panner.setPan(plan.panStart, now, 0.01);
    panner.setPan(plan.panEnd, now + dur * 0.72, dur * 0.35);
    panner.node.connect(this.foleyGain);
    if (this.stoneHallSend) {
      const s = this.ctx.createGain();
      s.gain.value = 0.42;
      panner.node.connect(s);
      s.connect(this.stoneHallSend);
    }

    // 1. Coastal breeze breath sweeping across the stereo image
    if (this.pinkBuf) {
      const breeze = this.ctx.createBufferSource();
      breeze.buffer = this.pinkBuf;
      breeze.loop = true;
      const filt = this.ctx.createBiquadFilter();
      filt.type = "bandpass";
      filt.Q.value = 0.95;
      filt.frequency.setValueAtTime(340 * v.filterScale, now);
      filt.frequency.linearRampToValueAtTime(980 * v.filterScale, now + dur * 0.36);
      filt.frequency.exponentialRampToValueAtTime(290 * v.filterScale, now + dur);
      const env = this.ctx.createGain();
      env.gain.setValueAtTime(0.0001, now);
      env.gain.linearRampToValueAtTime(plan.breezeGain, now + dur * 0.28);
      env.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      breeze.connect(filt);
      filt.connect(env);
      env.connect(panner.node);
      breeze.start(now, this.nextRand() * 2);
      breeze.stop(now + dur + 0.08);
    }

    // 2. Soft linen / cotton-paper flutter
    if (this.paperBuf) {
      const flutter = this.ctx.createBufferSource();
      flutter.buffer = this.paperBuf;
      const fFilt = this.ctx.createBiquadFilter();
      fFilt.type = "bandpass";
      fFilt.frequency.setValueAtTime(1060 * v.filterScale, now);
      fFilt.Q.value = 1.6;
      const fEnv = this.ctx.createGain();
      fEnv.gain.setValueAtTime(0.0001, now + 0.03);
      fEnv.gain.linearRampToValueAtTime(plan.paperFlutterGain, now + 0.09);
      fEnv.gain.exponentialRampToValueAtTime(0.0001, now + Math.min(dur, 0.38));
      flutter.connect(fFilt);
      fFilt.connect(fEnv);
      fEnv.connect(panner.node);
      flutter.start(now + 0.02);
      flutter.stop(now + 0.44);
    }

    // 3. Distant wooden harbour creak on full Act/choice turns
    if (plan.playCreak && this.woodCreakBuf && plan.creakGain > 0.0001) {
      const creak = this.ctx.createBufferSource();
      creak.buffer = this.woodCreakBuf;
      const cFilt = this.ctx.createBiquadFilter();
      cFilt.type = "bandpass";
      cFilt.frequency.value = clamp(320 * v.filterScale, 210, 480);
      cFilt.Q.value = 3.6;
      const cEnv = this.ctx.createGain();
      cEnv.gain.setValueAtTime(0.0001, now + 0.08);
      cEnv.gain.linearRampToValueAtTime(plan.creakGain, now + 0.22);
      cEnv.gain.exponentialRampToValueAtTime(0.0001, now + 0.56);
      const cPan = makePanner(this.ctx);
      cPan.setPan(clamp(-plan.panEnd * 0.7, -0.78, 0.78), now, 0.02);
      creak.connect(cFilt);
      cFilt.connect(cEnv);
      cEnv.connect(cPan.node);
      cPan.node.connect(this.foleyGain);
      if (this.seaCaveSend) cPan.node.connect(this.seaCaveSend);
      creak.start(now + 0.08);
      creak.stop(now + 0.62);
    }

    // 4. Hopeful acoustic chord release
    if (!suppressChord && plan.playChord && plan.chordGain > 0.0001) {
      if (actChanged) {
        this.playActRelease();
      } else {
        const pal = resolveHarmonicPalette(this.sceneCtx.actId, this.sceneCtx.endingId);
        pal.releaseChord.slice(0, 3).forEach((freq, idx) => {
          this.spawnFeltPianoNote(
            freq * v.pitchRatio,
            plan.chordGain * (1 - idx * 0.16),
            clamp(-0.38 + idx * 0.36, -0.75, 0.75),
            now + idx * 0.085,
            1.75,
            true,
          );
        });
      }
    }
  }

  /** Whisper-soft cotton sketchbook page-turn rustle for Quiet Menu, Ledger, Chapter Map, and toggles. */
  playMenuFoley(action: MenuFoleyAction): void {
    if (!this.started || !this.ctx || !this.foleyGain || this.muted || this.ambientIntensity <= 0.0001) return;
    const v = this.nextVariation();
    const plan = computeMenuFoleyPlan(action, v, this.ambientIntensity, this.muted);
    if (!plan.active) return;

    this.foleyEvents++;
    this.lastFoleyLayer = "paper_wood";
    const now = this.ctx.currentTime;
    const panner = makePanner(this.ctx);
    panner.setPan(plan.pan, now, 0.01);
    panner.node.connect(this.foleyGain);

    if (this.paperBuf) {
      const rustle = this.ctx.createBufferSource();
      rustle.buffer = this.paperBuf;
      const filt = this.ctx.createBiquadFilter();
      filt.type = "bandpass";
      filt.frequency.value = plan.filterHz;
      filt.Q.value = action === "toggle" ? 2.2 : 1.5;
      const env = this.ctx.createGain();
      env.gain.setValueAtTime(0.0001, now);
      env.gain.linearRampToValueAtTime(plan.rustleGain, now + 0.022 * v.attackScale);
      env.gain.exponentialRampToValueAtTime(0.0001, now + plan.durationSec);
      rustle.connect(filt);
      filt.connect(env);
      env.connect(panner.node);
      rustle.start(now, this.nextRand() * 0.03);
      rustle.stop(now + plan.durationSec + 0.04);
    }

    if (this.woodTapBuf && plan.woodGain > 0.0001) {
      const tap = this.ctx.createBufferSource();
      tap.buffer = this.woodTapBuf;
      const tFilt = this.ctx.createBiquadFilter();
      tFilt.type = "lowpass";
      tFilt.frequency.value = clamp(520 * v.filterScale, 320, 820);
      const tEnv = this.ctx.createGain();
      tEnv.gain.setValueAtTime(plan.woodGain, now + 0.008);
      tEnv.gain.exponentialRampToValueAtTime(0.0001, now + 0.055 * v.decayScale);
      tap.connect(tFilt);
      tFilt.connect(tEnv);
      tEnv.connect(panner.node);
      tap.start(now + 0.008);
      tap.stop(now + 0.068 * v.decayScale);
    }
  }

  /** Hopeful harmonic release flowing seamlessly into the next beat or Act. */
  playActRelease(): void {
    if (!this.started || !this.ctx || !this.ambientBus || this.muted || this.ambientIntensity <= 0.0001) return;
    const now = this.ctx.currentTime;
    const pal = resolveHarmonicPalette(this.sceneCtx.actId, this.sceneCtx.endingId);
    const s = this.ambientIntensity;
    pal.releaseChord.forEach((freq, idx) => {
      const pan = clamp(-0.55 + (idx / Math.max(1, pal.releaseChord.length - 1)) * 1.1, -0.78, 0.78);
      this.spawnFeltPianoNote(freq, 0.026 * s, pan, now + idx * 0.075, 2.3);
    });
    this.spawnCelloSwell(pal.celloRoots[0] ?? pal.rootHz * 0.5, 0.032 * s, 3.2);
    this.spawnGhostlyBreathChoir(pal.choirFreqs[0] ?? pal.rootHz, 0.014 * s, 3.6);
  }

  /** Real-time AnalyserNode energy bands (bass, mid, high, shimmer, overall) for 60 fps audio-reactive visuals. */
  getAudioEnergy(): AudioEnergyBands {
    if (!this.started || !this.analyser || !this.fftBins || this.muted || this.ambientIntensity <= 0.0001 || this.ctx?.state !== "running") {
      this.smoothedBands = {
        bass: this.smoothedBands.bass * 0.88,
        mid: this.smoothedBands.mid * 0.88,
        high: this.smoothedBands.high * 0.88,
        shimmer: this.smoothedBands.shimmer * 0.88,
        energy: this.smoothedBands.energy * 0.88,
      };
      return this.smoothedBands;
    }
    this.analyser.getByteFrequencyData(this.fftBins);
    const bins = this.fftBins;
    const len = bins.length;
    const avg = (a: number, b: number) => {
      const hi = Math.min(len, b);
      if (hi <= a) return 0;
      let sum = 0;
      for (let i = a; i < hi; i++) sum += bins[i]! / 255;
      return sum / (hi - a);
    };
    const rawBass = clamp(avg(0, 6) * 2.2, 0, 1);
    const rawMid = clamp(avg(6, 26) * 2.6, 0, 1);
    const rawHigh = clamp(avg(26, Math.min(72, len)) * 3.4, 0, 1);
    const rawEnergy = clamp(rawBass * 0.45 + rawMid * 0.35 + rawHigh * 0.2, 0, 1);
    const rawShimmer = clamp(rawHigh * 0.65 + rawMid * 0.35, 0, 1);

    const k = 0.24;
    this.smoothedBands = {
      bass: this.smoothedBands.bass + (rawBass - this.smoothedBands.bass) * k,
      mid: this.smoothedBands.mid + (rawMid - this.smoothedBands.mid) * k,
      high: this.smoothedBands.high + (rawHigh - this.smoothedBands.high) * k,
      shimmer: this.smoothedBands.shimmer + (rawShimmer - this.smoothedBands.shimmer) * (k * 0.7),
      energy: this.smoothedBands.energy + (rawEnergy - this.smoothedBands.energy) * k,
    };
    return this.smoothedBands;
  }

  private applyGraphTargets(tau: number): void {
    if (!this.ctx || !this.stemNodes) return;
    const now = this.ctx.currentTime;
    const plan = computeStemTargets(this.stemWeights, this.ambientIntensity, this.sceneCtx);
    const silent = this.muted || this.ambientIntensity <= 0.0001;

    // True 0.0 silence across ALL ambient AND interaction buses when muted or ambientIntensity === 0
    this.ambientBus?.gain.setTargetAtTime(silent ? 0 : AUDIO_DEFAULTS.musicVolume, now, silent ? 0.03 : tau);
    this.mechanicBus?.gain.setTargetAtTime(silent ? 0 : AUDIO_DEFAULTS.musicVolume * 0.92, now, silent ? 0.03 : tau);
    this.foleyGain?.gain.setTargetAtTime(silent ? 0 : AUDIO_DEFAULTS.foleyVolume, now, silent ? 0.03 : tau);

    this.stemNodes.overbooked.gain.setTargetAtTime(silent ? 0 : plan.stemGains.overbooked, now, silent ? 0.03 : tau);
    this.stemNodes.dissociated.gain.setTargetAtTime(silent ? 0 : plan.stemGains.dissociated, now, silent ? 0.03 : tau);
    this.stemNodes.unspoken_storm.gain.setTargetAtTime(silent ? 0 : plan.stemGains.unspoken_storm, now, silent ? 0.03 : tau);
    this.stemNodes.grounded.gain.setTargetAtTime(silent ? 0 : plan.stemGains.grounded, now, silent ? 0.03 : tau);

    this.stoneHallSend?.gain.setTargetAtTime(silent ? 0 : plan.stoneHallSend, now, silent ? 0.03 : tau);
    this.seaCaveSend?.gain.setTargetAtTime(silent ? 0 : plan.seaCaveSend, now, silent ? 0.03 : tau);
    this.tapeDelaySend?.gain.setTargetAtTime(silent ? 0 : plan.tapeDelaySend, now, silent ? 0.03 : tau);
    this.tapeWowGainL?.gain.setTargetAtTime(silent ? 0 : plan.tapeWowDepth, now, silent ? 0.03 : tau * 1.5);
    this.tapeWowGainR?.gain.setTargetAtTime(silent ? 0 : -plan.tapeWowDepth, now, silent ? 0.03 : tau * 1.5);
    this.tapeFlutterGain?.gain.setTargetAtTime(silent ? 0 : plan.tapeFlutterDepth, now, silent ? 0.03 : tau * 1.5);
    this.tapeFbL?.gain.setTargetAtTime(silent ? 0 : plan.tapeFeedback, now, silent ? 0.03 : tau * 1.5);
    this.tapeFbR?.gain.setTargetAtTime(silent ? 0 : plan.tapeFeedback, now, silent ? 0.03 : tau * 1.5);

    this.stormRainGain?.gain.setTargetAtTime(silent ? 0 : plan.rainGain, now, silent ? 0.03 : tau);
    this.airGain?.gain.setTargetAtTime(silent ? 0 : plan.airGain, now, silent ? 0.03 : tau);
    this.airShimmerFilter?.frequency.setTargetAtTime(plan.airShimmerHz, now, 0.08);
    if (silent) {
      this.proxGain?.gain.setTargetAtTime(0, now, 0.03);
      this.proxAirGain?.gain.setTargetAtTime(0, now, 0.03);
      this.dragGain?.gain.setTargetAtTime(0, now, 0.03);
      this.lastDragActive = false;
      this.lastDragGain = 0;
      this.lastProxGain = 0;
    }

    // Switchboard City ghostly filtered radio-static harmonics
    this.radioStaticGain?.gain.setTargetAtTime(silent ? 0 : plan.radioStaticGain, now, silent ? 0.03 : 0.06);
    this.radioFilter?.frequency.setTargetAtTime(plan.radioFilterHz, now, 0.06);
    this.radioCarrierOsc?.frequency.setTargetAtTime(plan.radioFilterHz * 1.004, now, 0.06);

    // Echo Cartographer / Salt & Silence cave presence hum
    this.cavePresenceGain?.gain.setTargetAtTime(silent ? 0 : plan.cavePresenceGain, now, silent ? 0.03 : 0.08);
    this.cavePresenceFilter?.frequency.setTargetAtTime(
      220 + this.sceneCtx.voiceScarcity * 180 + this.sceneCtx.pointer.velocity * 260,
      now,
      0.08,
    );

    // Local Gravity Garden orbiting harmonic partial bank
    const activePartials =
      !silent && this.sceneCtx.sceneId === "local_gravity_garden" ? computeOrbitPartials(this.sceneCtx.orbits) : [];
    for (let i = 0; i < this.orbitSlots.length; i++) {
      const slot = this.orbitSlots[i]!;
      const spec = activePartials[i];
      if (spec) {
        slot.osc.type = spec.waveform;
        slot.osc.frequency.setTargetAtTime(spec.freqHz * spec.dopplerRatio, now, 0.05);
        slot.gain.gain.setTargetAtTime(spec.gain * plan.orbitScale, now, 0.08);
        slot.panner.setPan(spec.pan, now, 0.04);
      } else {
        slot.gain.gain.setTargetAtTime(0, now, silent ? 0.03 : 0.12);
      }
    }
  }

  /** Drives smooth stem crossfades, emotive felt-piano/cello/glass/choir layers, waiting shimmer, and movement-adaptive phrasing. */
  step(dt: number, idleSeconds = 0, targetHintX = 0.5, movementEnergy = 0): void {
    const safeDt = Math.max(0, Math.min(0.25, dt));
    const move = clamp(movementEnergy, 0, 1);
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
    if (intensity <= 0.0001) return;

    const pal = resolveHarmonicPalette(this.sceneCtx.actId, this.sceneCtx.endingId);
    const plan = computeStemTargets(this.stemWeights, intensity, this.sceneCtx);

    // 0. Universal expressive emotive layer: warm cello swells + bowed glass + ghostly wordless mist choir
    // Gentle movement nudges cello bloom and glass shimmer; stillness relaxes into long luminous breaths.
    const moveTempo = 1 + move * 0.32;
    this.celloAcc += safeDt * (1 + move * 0.16);
    const celloPeriod = this.sceneCtx.isEnding ? 5.6 : 6.4;
    if (this.celloAcc >= celloPeriod) {
      this.celloAcc = 0;
      const root = pal.celloRoots[this.celloStep % pal.celloRoots.length]!;
      this.spawnCelloSwell(root, (0.036 + move * 0.015) * intensity, 4.8 - move * 0.6);
      this.celloStep = (this.celloStep + 1) % pal.celloRoots.length;
    }

    this.glassAcc += safeDt * moveTempo;
    const glassPeriod = 4.2 + pal.warmth * 0.8;
    if (this.glassAcc >= glassPeriod) {
      this.glassAcc = 0;
      const note = pal.glassNotes[this.glassStep % pal.glassNotes.length]!;
      const pan = clamp(Math.sin(this.glassStep * 1.37) * 0.55 + (targetHintX - 0.5) * 0.5, -0.85, 0.85);
      this.spawnBowedGlass(note, (0.014 + move * 0.008) * intensity, 3.6, pan);
      this.glassStep = (this.glassStep + 1) % pal.glassNotes.length;
    }

    this.choirPadAcc += safeDt;
    if (this.choirPadAcc >= 7.8) {
      this.choirPadAcc = 0;
      const choirRoot = pal.choirFreqs[this.choirPadStep % pal.choirFreqs.length]!;
      this.spawnGhostlyBreathChoir(choirRoot, plan.choirGain, 5.4);
      this.choirPadStep = (this.choirPadStep + 1) % pal.choirFreqs.length;
    }

    // Gentle suspended sus2/9th shimmer when the player pauses quietly, softly panned toward the active target
    this.waitingShimmerCooldown = Math.max(0, this.waitingShimmerCooldown - safeDt);
    if (idleSeconds > GUIDANCE_TUNING.waitingShimmerDelaySec && !this.sceneCtx.isEnding) {
      this.idleShimmerAcc += safeDt;
      if (this.idleShimmerAcc >= 4.2 && this.waitingShimmerCooldown <= 0) {
        this.idleShimmerAcc = 0;
        this.waitingShimmerCooldown = 3.8;
        this.spawnWaitingSusShimmer(pal.susChord, targetHintX, 0.018 * intensity);
      }
    } else {
      this.idleShimmerAcc = 0;
    }

    // 1. Overbooked generative layer: off-kilter clockwork ticks + Act-keyed minor-9th felt-piano voicings
    const wOver = this.stemWeights.overbooked * intensity;
    if (wOver > 0.06) {
      this.tickAcc += safeDt;
      const tickPeriod = CLOCKWORK_INTERVALS[this.tickStep % CLOCKWORK_INTERVALS.length]!;
      if (this.tickAcc >= tickPeriod) {
        this.tickAcc = 0;
        this.spawnClockworkTick(wOver * 0.72, this.tickStep % 3 === 0);
        this.tickStep = (this.tickStep + 1) % 24;
      }

      this.pianoAcc += safeDt;
      if (this.pianoAcc >= 2.75) {
        this.pianoAcc = 0;
        const chord = pal.chords[this.pianoStep % pal.chords.length]!;
        this.spawnMinorNinthVoicing(chord, wOver);
        this.pianoStep = (this.pianoStep + 1) % 8;
      }
    }

    // 2. Drifting / Dissociated generative layer: ghostly inverted-envelope harmonic clouds
    const wDiss = this.stemWeights.dissociated * intensity;
    if (wDiss > 0.06) {
      this.cloudAcc += safeDt;
      if (this.cloudAcc >= 2.25) {
        this.cloudAcc = 0;
        const freq = pal.glassNotes[this.cloudStep % pal.glassNotes.length]!;
        this.spawnInvertedHarmonicCloud(freq, wDiss);
        this.cloudStep = (this.cloudStep + 1) % pal.glassNotes.length;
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
      if (this.foghornAcc >= 5.6) {
        this.foghornAcc = 0;
        const root = STORM_FOGHORN_NOTES[this.foghornStep % STORM_FOGHORN_NOTES.length]!;
        this.spawnFoghornBrassSwell(root, wStorm * 0.85);
        this.foghornStep = (this.foghornStep + 1) % STORM_FOGHORN_NOTES.length;
      }

      this.creakAcc += safeDt;
      if (this.creakAcc >= 3.8) {
        this.creakAcc = 0;
        this.spawnPierTimberCreak(wStorm * 0.72);
      }
    }

    // 4. Grounded / Ending generative layer: intimate sunlit felt-piano motifs + blooming wind-chime overtones
    const wGround = this.stemWeights.grounded * intensity;
    if (wGround > 0.06) {
      this.pianoAcc += safeDt;
      const melodyPeriod = this.sceneCtx.isEnding ? 1.85 : 1.48;
      if (this.pianoAcc >= melodyPeriod) {
        this.pianoAcc = 0;
        const note = pal.melodyScale[this.pianoStep % pal.melodyScale.length]!;
        this.spawnFeltPianoNote(note, wGround * 0.056, (this.nextRand() - 0.5) * 0.45, undefined, 1.8);
        // Tender fifth or ninth companion
        if (this.pianoStep % 2 === 0) {
          this.spawnFeltPianoNote(note * 1.5, wGround * 0.024, 0.36, this.ctx.currentTime + 0.07, 2.1);
        }
        this.pianoStep = (this.pianoStep + 1) % pal.melodyScale.length;
      }

      this.chimeAcc += safeDt;
      const chimeInterval = clamp(2.8 - Math.min(this.sceneCtx.truthsSpoken, 10) * 0.14, 1.15, 2.8);
      if (this.chimeAcc >= chimeInterval) {
        this.chimeAcc = 0;
        const bloom = computeGroundedChimeBloom(this.sceneCtx.truthsSpoken);
        const freq = bloom.notes[this.chimeStep % bloom.notes.length]!;
        this.spawnChimeNote(freq, this.ctx.currentTime, 1.55, bloom.gain * wGround, (this.nextRand() - 0.5) * 1.4);
        this.chimeStep = (this.chimeStep + 1) % bloom.notes.length;
      }
    }

    // 5. Mechanic-specific live audio weirdness ticks
    this.stepMechanicWeirdness(safeDt, intensity);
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

  /**
   * Tactile organic procedural foley cues tuned to the active Act's harmonic palette
   * with per-event micro-variation (pitch, filter cutoff, envelope, transient balance)
   * and interaction-kind shaping across all 19 mechanics.
   */
  playFoley(cue: FoleyCue, foleyCtx: FoleyContext = {}): void {
    if (!this.started || !this.ctx || !this.foleyGain || this.muted || this.ambientIntensity <= 0.0001) return;

    const screenX = clamp(foleyCtx.screenX ?? this.sceneCtx.pointer.x, 0, 1);
    const kind = foleyCtx.interactionKind ?? "tap";
    const progress = clamp(foleyCtx.progress ?? this.sceneCtx.progress, 0, 1);
    const variation = this.nextVariation();
    const scale = this.ambientIntensity;
    this.foleyEvents++;

    // Mechanic-specific signature acoustic behaviors
    if (cue === "rewind") {
      this.lastFoleyLayer = "brass_detent";
      this.playRewindWeirdness(Math.max(1, this.sceneCtx.rewindCount + 1));
      return;
    }

    if (
      (cue === "echo" || cue === "foghorn") &&
      (this.sceneCtx.sceneId === "echo_cartographer" || this.sceneCtx.sceneId === "salt_and_silence")
    ) {
      this.lastFoleyLayer = "cave_ping";
      const pal = resolveHarmonicPalette(this.sceneCtx.actId, this.sceneCtx.endingId);
      const baseHz = cue === "foghorn" ? pal.celloRoots[0]! * 2 : pal.melodyScale[3]!;
      this.playMultiTapCaveEcho(baseHz * variation.pitchRatio);
      return;
    }

    if ((cue === "plug" || cue === "brass") && this.sceneCtx.sceneId === "switchboard_city") {
      this.lastFoleyLayer = "switch_plug";
      this.playSwitchboardPatchFoley(cue === "plug");
      return;
    }

    if (cue === "water" && this.sceneCtx.sceneId === "symmetry_thief") {
      this.lastFoleyLayer = "water_ripple";
      this.spawnMirroredChord(this.sceneCtx.mirrorStolenCount, 0.86 * scale);
      // Soft sea-pebble plink accompanying the mirror water ripple
      this.spawnOrganicLayerVoice(
        computeInteractionFoleyProfile(
          "water",
          kind,
          this.sceneCtx.sceneId,
          this.sceneCtx.actId,
          this.sceneCtx.endingId,
          screenX,
          variation,
          progress,
        ),
        scale,
      );
      return;
    }

    if (cue === "bloom" && this.sceneCtx.sceneId === "choir_of_machines") {
      this.lastFoleyLayer = "print_block";
      const voices = computeChoirPolyrhythm(Math.max(1, this.sceneCtx.strayVoices));
      const latest = voices[voices.length - 1];
      if (latest) {
        this.spawnStrayChoirVoice(latest.freqHz * variation.pitchRatio, latest.timbre, latest.pan, scale);
        this.spawnStrayChoirVoice(latest.freqHz * 1.5 * variation.pitchRatio, "metallic", -latest.pan * 0.7, 0.62 * scale);
        return;
      }
    }

    if (cue === "brush" && this.sceneCtx.sceneId === "local_gravity_garden") {
      this.lastFoleyLayer = "sea_pebble";
      this.playSpiralWickGlissando();
      return;
    }

    if (cue === "foghorn") {
      this.lastFoleyLayer = "felt_bloom";
      const pal = resolveHarmonicPalette(this.sceneCtx.actId, this.sceneCtx.endingId);
      const hornHz = (pal.celloRoots[0] ?? 87.31) * variation.pitchRatio;
      this.spawnFoghornBrassSwell(hornHz, 0.92 * scale, true);
      return;
    }

    const profile = computeInteractionFoleyProfile(
      cue,
      kind,
      this.sceneCtx.sceneId,
      this.sceneCtx.actId,
      this.sceneCtx.endingId,
      screenX,
      variation,
      progress,
    );
    this.lastFoleyLayer = profile.layer;
    this.spawnOrganicLayerVoice(profile, scale);
  }

  /** Layered organic transient & acoustic chamber resonance renderer for every InteractionKind. */
  private spawnOrganicLayerVoice(
    profile: ReturnType<typeof computeInteractionFoleyProfile>,
    intensity: number,
  ): void {
    if (!this.ctx || !this.foleyGain || intensity <= 0.0001) return;
    const now = this.ctx.currentTime;
    const panner = makePanner(this.ctx);
    panner.setPan(profile.pan, now, 0.01);
    panner.node.connect(this.foleyGain);

    if (this.stoneHallSend && profile.hallSend > 0.05) {
      const hSend = this.ctx.createGain();
      hSend.gain.value = profile.hallSend * intensity;
      panner.node.connect(hSend);
      hSend.connect(this.stoneHallSend);
    }
    if (this.seaCaveSend && profile.caveSend > 0.05) {
      const cSend = this.ctx.createGain();
      cSend.gain.value = profile.caveSend * intensity;
      panner.node.connect(cSend);
      cSend.connect(this.seaCaveSend);
    }
    if (this.tapeDelaySend && profile.tapeSend > 0.05) {
      const tSend = this.ctx.createGain();
      tSend.gain.value = profile.tapeSend * intensity;
      panner.node.connect(tSend);
      tSend.connect(this.tapeDelaySend);
    }

    // 1. Cotton-paper rustle / vintage ledger page-turn / brush transient
    if (this.paperBuf && profile.paperMix > 0.002) {
      const pSrc = this.ctx.createBufferSource();
      pSrc.buffer = this.paperBuf;
      const pFilt = this.ctx.createBiquadFilter();
      pFilt.type = "bandpass";
      pFilt.frequency.value = profile.transientHz;
      pFilt.Q.value = profile.transientQ;
      const pEnv = this.ctx.createGain();
      const dur = Math.min(0.24, Math.max(0.065, profile.durationSec * 0.65));
      pEnv.gain.setValueAtTime(0.0001, now);
      pEnv.gain.linearRampToValueAtTime(profile.paperMix * intensity, now + profile.attackSec);
      pEnv.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      pSrc.connect(pFilt);
      pFilt.connect(pEnv);
      pEnv.connect(panner.node);
      pSrc.start(now, this.nextRand() * 0.035);
      pSrc.stop(now + dur + 0.03);
    }

    // 2. Warm wooden pencil-tap / timber body (or stick-slip creak buffer for wood_creak)
    if (profile.woodMix > 0.002) {
      const isCreak = profile.layer === "wood_creak";
      const srcBuf = isCreak ? this.woodCreakBuf : this.woodTapBuf;
      if (srcBuf) {
        const wSrc = this.ctx.createBufferSource();
        wSrc.buffer = srcBuf;
        const wFilt = this.ctx.createBiquadFilter();
        wFilt.type = "bandpass";
        wFilt.frequency.value = isCreak ? profile.transientHz * 0.55 : profile.woodFreqHz;
        wFilt.Q.value = isCreak ? 3.2 : 1.5;
        const wEnv = this.ctx.createGain();
        const wDur = isCreak ? Math.min(0.45, profile.durationSec) : 0.056;
        wEnv.gain.setValueAtTime(0.0001, now);
        wEnv.gain.linearRampToValueAtTime(profile.woodMix * intensity, now + (isCreak ? 0.055 : 0.004));
        wEnv.gain.exponentialRampToValueAtTime(0.0001, now + wDur);
        wSrc.connect(wFilt);
        wFilt.connect(wEnv);
        wEnv.connect(panner.node);
        wSrc.start(now);
        wSrc.stop(now + wDur + 0.03);
      }

      // Soft damped wood-body resonance (~260..520 Hz)
      const body = this.ctx.createOscillator();
      const bFilt = this.ctx.createBiquadFilter();
      const bEnv = this.ctx.createGain();
      body.type = "triangle";
      body.frequency.setValueAtTime(profile.woodFreqHz, now);
      body.frequency.exponentialRampToValueAtTime(profile.woodFreqHz * (isCreak ? 0.78 : 0.64), now + Math.min(0.16, profile.durationSec));
      bFilt.type = "lowpass";
      bFilt.frequency.value = Math.min(780, profile.woodFreqHz * 2.1);
      bEnv.gain.setValueAtTime(0.0001, now);
      bEnv.gain.linearRampToValueAtTime(profile.woodMix * 0.42 * intensity, now + profile.attackSec);
      bEnv.gain.exponentialRampToValueAtTime(0.0001, now + (isCreak ? profile.durationSec * 0.7 : 0.088));
      body.connect(bFilt);
      bFilt.connect(bEnv);
      bEnv.connect(panner.node);
      body.start(now);
      body.stop(now + (isCreak ? profile.durationSec * 0.74 : 0.11));
    }

    // 3. Rounded sea-pebble / ceramic lantern contact transient
    if (this.pebbleBuf && profile.pebbleMix > 0.002) {
      const peb = this.ctx.createBufferSource();
      peb.buffer = this.pebbleBuf;
      const pebFilt = this.ctx.createBiquadFilter();
      pebFilt.type = "bandpass";
      pebFilt.frequency.value = profile.transientHz;
      pebFilt.Q.value = 1.9;
      const pebEnv = this.ctx.createGain();
      pebEnv.gain.setValueAtTime(0.0001, now);
      pebEnv.gain.linearRampToValueAtTime(profile.pebbleMix * intensity, now + 0.003);
      pebEnv.gain.exponentialRampToValueAtTime(0.0001, now + 0.052);
      peb.connect(pebFilt);
      pebFilt.connect(pebEnv);
      pebEnv.connect(panner.node);
      peb.start(now);
      peb.stop(now + 0.065);
    }

    // 4. Damped felt-piano hammer + Act-keyed warm muted harmonic bloom
    if (profile.tonalMix > 0.002) {
      this.spawnFeltPianoNote(
        profile.harmonicHz,
        profile.tonalMix * intensity,
        profile.pan,
        now,
        Math.max(0.32, profile.durationSec),
        true,
      );
    }

    // 5. Soft glass-lantern clink / brushed brass harmonic glint
    if (profile.glassMix > 0.002) {
      const gOsc = this.ctx.createOscillator();
      const gEnv = this.ctx.createGain();
      gOsc.type = "sine";
      gOsc.frequency.setValueAtTime(profile.harmonicHz * profile.overtoneRatio, now);
      gEnv.gain.setValueAtTime(0.0001, now);
      gEnv.gain.linearRampToValueAtTime(profile.glassMix * intensity, now + Math.max(0.004, profile.attackSec * 1.4));
      gEnv.gain.exponentialRampToValueAtTime(0.0001, now + Math.max(0.18, profile.durationSec * 0.85));
      gOsc.connect(gEnv);
      gEnv.connect(panner.node);
      gOsc.start(now);
      gOsc.stop(now + Math.max(0.22, profile.durationSec * 0.9));
    }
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
    duration = 1.65,
    toFoley = false,
  ): void {
    const dest = toFoley ? this.foleyGain : this.ambientBus;
    if (!this.ctx || !dest) return;
    const now = startTime ?? this.ctx.currentTime;
    const body = this.ctx.createOscillator();
    const unison = this.ctx.createOscillator();
    const overtone = this.ctx.createOscillator();
    const uniGain = this.ctx.createGain();
    const ovGain = this.ctx.createGain();
    const filt = this.ctx.createBiquadFilter();
    const env = this.ctx.createGain();
    const panner = makePanner(this.ctx);
    panner.setPan(pan, now, 0.01);

    body.type = "sine";
    unison.type = "sine";
    overtone.type = "triangle";
    body.frequency.setValueAtTime(fundamental, now);
    unison.frequency.setValueAtTime(fundamental, now);
    unison.detune.value = 3.2; // warm piano string unison shimmer
    overtone.frequency.setValueAtTime(fundamental * 2, now);
    uniGain.gain.value = 0.42;
    ovGain.gain.value = 0.14;

    filt.type = "lowpass";
    filt.frequency.setValueAtTime(Math.min(1850, fundamental * 4.2), now);
    filt.frequency.exponentialRampToValueAtTime(Math.max(220, fundamental * 1.15), now + duration * 0.8);

    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(Math.max(0.001, peakGain), now + 0.022);
    env.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    // Authentic low-passed wool-felt hammer thump
    if (this.feltHammerBuf) {
      const hammer = this.ctx.createBufferSource();
      hammer.buffer = this.feltHammerBuf;
      const hFilt = this.ctx.createBiquadFilter();
      hFilt.type = "lowpass";
      hFilt.frequency.value = 320 + fundamental * 0.45;
      const hGain = this.ctx.createGain();
      hGain.gain.setValueAtTime(peakGain * 0.65, now);
      hGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.038);
      hammer.connect(hFilt);
      hFilt.connect(hGain);
      hGain.connect(panner.node);
      hammer.start(now);
      hammer.stop(now + 0.045);
    }

    body.connect(filt);
    unison.connect(uniGain);
    uniGain.connect(filt);
    overtone.connect(ovGain);
    ovGain.connect(filt);
    filt.connect(env);
    env.connect(panner.node);
    panner.node.connect(dest);
    if (this.stoneHallSend && this.ambientIntensity > 0.0001) panner.node.connect(this.stoneHallSend);
    if (this.tapeDelaySend && this.ambientIntensity > 0.0001) panner.node.connect(this.tapeDelaySend);

    body.start(now);
    unison.start(now);
    overtone.start(now);
    body.stop(now + duration + 0.05);
    unison.stop(now + duration + 0.05);
    overtone.stop(now + duration + 0.05);
  }

  /** Warm resonant cello / low string swell with delayed musical vibrato & wooden-body formant filtering. */
  private spawnCelloSwell(rootHz: number, peakGain: number, duration = 4.6): void {
    if (!this.ctx || !this.ambientBus || peakGain <= 0.0001) return;
    const now = this.ctx.currentTime;
    const oscA = this.ctx.createOscillator();
    const oscB = this.ctx.createOscillator();
    const vibrato = this.ctx.createOscillator();
    const vibDepth = this.ctx.createGain();
    const bodyFilt = this.ctx.createBiquadFilter();
    const formantFilt = this.ctx.createBiquadFilter();
    const env = this.ctx.createGain();
    const panner = makePanner(this.ctx);
    panner.setPan(-0.28 + this.nextRand() * 0.56, now, 0.05);

    oscA.type = "sawtooth";
    oscB.type = "triangle";
    oscA.frequency.setValueAtTime(rootHz, now);
    oscB.frequency.setValueAtTime(rootHz * 1.003, now);

    // Delayed warm vibrato (blooms gently after bow settles)
    vibrato.type = "sine";
    vibrato.frequency.value = 4.9;
    vibDepth.gain.setValueAtTime(0.05, now);
    vibDepth.gain.linearRampToValueAtTime(rootHz * 0.0055, now + duration * 0.45);
    vibrato.connect(vibDepth);
    vibDepth.connect(oscA.frequency);
    vibDepth.connect(oscB.frequency);

    bodyFilt.type = "lowpass";
    bodyFilt.frequency.setValueAtTime(240, now);
    bodyFilt.frequency.linearRampToValueAtTime(490, now + duration * 0.42);
    bodyFilt.frequency.exponentialRampToValueAtTime(210, now + duration);
    bodyFilt.Q.value = 1.2;

    formantFilt.type = "peaking";
    formantFilt.frequency.value = 340;
    formantFilt.Q.value = 1.6;

    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(Math.max(0.0008, peakGain), now + duration * 0.36);
    env.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    oscA.connect(bodyFilt);
    oscB.connect(bodyFilt);
    bodyFilt.connect(formantFilt);
    formantFilt.connect(env);
    env.connect(panner.node);
    panner.node.connect(this.ambientBus);
    if (this.stoneHallSend) panner.node.connect(this.stoneHallSend);
    if (this.seaCaveSend) panner.node.connect(this.seaCaveSend);

    oscA.start(now);
    oscB.start(now);
    vibrato.start(now);
    oscA.stop(now + duration + 0.08);
    oscB.stop(now + duration + 0.08);
    vibrato.stop(now + duration + 0.08);
  }

  /** Bowed glass harmonic overtone floating gently into the foggy sea-cave. */
  private spawnBowedGlass(freq: number, peakGain: number, duration = 3.6, pan = 0): void {
    if (!this.ctx || !this.ambientBus || peakGain <= 0.0001) return;
    const now = this.ctx.currentTime;
    const oscA = this.ctx.createOscillator();
    const oscB = this.ctx.createOscillator();
    const bGain = this.ctx.createGain();
    const env = this.ctx.createGain();
    const panner = makePanner(this.ctx);
    panner.setPan(clamp(pan, -0.86, 0.86), now, 0.04);

    oscA.type = "sine";
    oscB.type = "sine";
    oscA.frequency.setValueAtTime(freq, now);
    oscB.frequency.setValueAtTime(freq * 2.0, now);
    oscB.detune.value = -4.2;
    bGain.gain.value = 0.24;

    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(Math.max(0.0005, peakGain), now + duration * 0.42);
    env.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    oscA.connect(env);
    oscB.connect(bGain);
    bGain.connect(env);
    env.connect(panner.node);
    panner.node.connect(this.ambientBus);
    if (this.seaCaveSend) panner.node.connect(this.seaCaveSend);
    if (this.tapeDelaySend) panner.node.connect(this.tapeDelaySend);

    oscA.start(now);
    oscB.start(now);
    oscA.stop(now + duration + 0.08);
    oscB.stop(now + duration + 0.08);
  }

  /**
   * Subtle, ghostly, strictly wordless atmospheric formant/breath/choir mist texture.
   * Zero intelligible speech, zero TTS — pure slowly morphing vowel-resonance air buried in sea-cave reverb.
   */
  private spawnGhostlyBreathChoir(rootHz: number, peakGain: number, duration = 5.4): void {
    if (!this.ctx || !this.ambientBus || peakGain <= 0.0001) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(rootHz * 2, now);

    const mix = this.ctx.createGain();
    mix.gain.value = 0.42;

    const f1 = this.ctx.createBiquadFilter();
    f1.type = "bandpass";
    f1.Q.value = 5.5;
    // Morph gently oo -> ah -> mm (strictly non-verbal mist breath)
    f1.frequency.setValueAtTime(310, now);
    f1.frequency.linearRampToValueAtTime(520, now + duration * 0.45);
    f1.frequency.linearRampToValueAtTime(290, now + duration);

    const f2 = this.ctx.createBiquadFilter();
    f2.type = "bandpass";
    f2.Q.value = 6.2;
    f2.frequency.setValueAtTime(760, now);
    f2.frequency.linearRampToValueAtTime(1060, now + duration * 0.5);
    f2.frequency.linearRampToValueAtTime(700, now + duration);

    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(Math.max(0.0004, peakGain), now + duration * 0.44);
    env.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    const panner = makePanner(this.ctx);
    panner.setPan((this.nextRand() - 0.5) * 1.1, now, 0.05);

    osc.connect(mix);
    if (this.pinkBuf) {
      const breath = this.ctx.createBufferSource();
      breath.buffer = this.pinkBuf;
      breath.loop = true;
      const bGain = this.ctx.createGain();
      bGain.gain.value = 0.28;
      breath.connect(bGain);
      bGain.connect(mix);
      breath.start(now, this.nextRand() * 2);
      breath.stop(now + duration + 0.08);
    }

    mix.connect(f1);
    mix.connect(f2);
    f1.connect(env);
    f2.connect(env);
    env.connect(panner.node);
    panner.node.connect(this.ambientBus);
    if (this.seaCaveSend) panner.node.connect(this.seaCaveSend);

    osc.start(now);
    osc.stop(now + duration + 0.08);
  }

  /** Gentle suspended sus2/9th shimmer panned softly toward the active target when the player waits. */
  private spawnWaitingSusShimmer(susChord: readonly number[], targetX: number, peakGain: number): void {
    if (!this.ctx || !this.ambientBus || peakGain <= 0.0001) return;
    const now = this.ctx.currentTime;
    const basePan = clamp((targetX - 0.5) * 1.5, -0.78, 0.78);
    susChord.forEach((freq, idx) => {
      const pan = clamp(basePan + (idx - 1.5) * 0.14, -0.85, 0.85);
      this.spawnBowedGlass(freq, peakGain * 0.72, 2.9, pan);
      this.spawnFeltPianoNote(freq, peakGain * 0.55, pan, now + idx * 0.16, 2.4);
    });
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
    if (!this.ctx || !this.foleyGain || this.ambientIntensity <= 0.0001) return;
    const now = this.ctx.currentTime;
    const scale = this.ambientIntensity;
    const plan = computeEchoParameters(this.sceneCtx.voiceScarcity, this.sceneCtx.caveDepth);

    // Subtle organic sea-pebble / ceramic cave tap initiating the reflection
    if (this.pebbleBuf) {
      const peb = this.ctx.createBufferSource();
      peb.buffer = this.pebbleBuf;
      const pFilt = this.ctx.createBiquadFilter();
      pFilt.type = "bandpass";
      pFilt.frequency.value = plan.filterHz * 0.72;
      pFilt.Q.value = 1.8;
      const pEnv = this.ctx.createGain();
      pEnv.gain.setValueAtTime(0.055 * scale, now);
      pEnv.gain.exponentialRampToValueAtTime(0.0001, now + 0.052);
      peb.connect(pFilt);
      pFilt.connect(pEnv);
      pEnv.connect(this.foleyGain);
      peb.start(now);
      peb.stop(now + 0.064);
    }

    // Initial direct acoustic bell/glass tone
    this.spawnEchoTap(baseFreq, now, 0.066 * scale, 0, plan.filterHz, 0.34, plan.caveSend);

    // Multi-tap spatial cave reflections bouncing L <-> R with scarcity-driven decay & pitch shift
    for (const tap of plan.taps) {
      const tapStart = now + tap.delaySeconds;
      const tapFreq = baseFreq * tap.pitchRatio;
      const tapFilt = Math.max(380, plan.filterHz * Math.pow(0.84, tap.delaySeconds * 2.2));
      this.spawnEchoTap(
        tapFreq,
        tapStart,
        0.072 * tap.gain * scale,
        tap.pan,
        tapFilt,
        0.34 + plan.baseDecay * 0.24,
        plan.caveSend,
      );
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
    const overtone = this.ctx.createOscillator();
    const ovGain = this.ctx.createGain();
    const filt = this.ctx.createBiquadFilter();
    const env = this.ctx.createGain();
    const panner = makePanner(this.ctx);
    panner.setPan(pan, startTime, 0.01);

    osc.type = "sine";
    osc.frequency.setValueAtTime(freq, startTime);
    osc.frequency.exponentialRampToValueAtTime(freq * 1.006, startTime + dur);

    overtone.type = "sine";
    overtone.frequency.setValueAtTime(freq * 2.0, startTime);
    overtone.detune.value = -3.8;
    ovGain.gain.value = 0.2;

    filt.type = "lowpass";
    filt.frequency.value = filterHz;

    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(Math.max(0.0005, peakGain), startTime + 0.016);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + dur);

    osc.connect(filt);
    overtone.connect(ovGain);
    ovGain.connect(filt);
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
    overtone.start(startTime);
    osc.stop(startTime + dur + 0.03);
    overtone.stop(startTime + dur + 0.03);
  }

  /** Switchboard City: tactile brass sleeve click + cloth cord rustle + warm damped relay detents. */
  private playSwitchboardPatchFoley(isPlugIn: boolean): void {
    if (!this.ctx || !this.foleyGain || this.ambientIntensity <= 0.0001) return;
    const now = this.ctx.currentTime;
    const v = this.nextVariation();
    const scale = this.ambientIntensity;

    // 1. Tactile brass jack contact
    if (this.clickBuf) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.clickBuf;
      const filt = this.ctx.createBiquadFilter();
      filt.type = "bandpass";
      filt.frequency.value = (isPlugIn ? 1980 : 2540) * v.filterScale;
      filt.Q.value = 3.0;
      const env = this.ctx.createGain();
      env.gain.setValueAtTime(0.11 * scale, now);
      env.gain.exponentialRampToValueAtTime(0.0001, now + 0.048 * v.decayScale);
      src.connect(filt);
      filt.connect(env);
      env.connect(this.foleyGain);
      src.start(now);
      src.stop(now + 0.058 * v.decayScale);
    }

    // 2. Soft braided-cloth cord rustle against wooden board
    if (this.paperBuf) {
      const cord = this.ctx.createBufferSource();
      cord.buffer = this.paperBuf;
      const cFilt = this.ctx.createBiquadFilter();
      cFilt.type = "bandpass";
      cFilt.frequency.value = 880 * v.filterScale;
      cFilt.Q.value = 1.6;
      const cEnv = this.ctx.createGain();
      cEnv.gain.setValueAtTime(0.0001, now);
      cEnv.gain.linearRampToValueAtTime(0.036 * scale, now + 0.012);
      cEnv.gain.exponentialRampToValueAtTime(0.0001, now + 0.11 * v.decayScale);
      cord.connect(cFilt);
      cFilt.connect(cEnv);
      cEnv.connect(this.foleyGain);
      cord.start(now, this.nextRand() * 0.03);
      cord.stop(now + 0.13 * v.decayScale);
    }

    // 3. Resonant damped brass sleeve body
    const ring = this.ctx.createOscillator();
    const ringEnv = this.ctx.createGain();
    ring.type = "triangle";
    ring.frequency.setValueAtTime((isPlugIn ? 480 : 790) * v.pitchRatio, now);
    ring.frequency.exponentialRampToValueAtTime((isPlugIn ? 190 : 495) * v.pitchRatio, now + 0.08);
    ringEnv.gain.setValueAtTime(0.058 * scale, now);
    ringEnv.gain.exponentialRampToValueAtTime(0.0001, now + 0.092 * v.decayScale);
    ring.connect(ringEnv);
    ringEnv.connect(this.foleyGain);
    ring.start(now);
    ring.stop(now + 0.105 * v.decayScale);

    // 4. Organic rotary dial detents (warm wooden/brass impulse train instead of harsh square wave)
    if (isPlugIn) {
      const pulses = 4 + (this.sceneCtx.crossPatchedCount % 3);
      for (let i = 0; i < pulses; i++) {
        const t = now + 0.082 + i * (0.064 + this.nextRand() * 0.008);
        if (this.woodTapBuf) {
          const pSrc = this.ctx.createBufferSource();
          pSrc.buffer = this.woodTapBuf;
          const pFilt = this.ctx.createBiquadFilter();
          pFilt.type = "bandpass";
          pFilt.frequency.value = (1180 + i * 52) * v.filterScale;
          pFilt.Q.value = 3.2;
          const pEnv = this.ctx.createGain();
          pEnv.gain.setValueAtTime(0.034 * scale, t);
          pEnv.gain.exponentialRampToValueAtTime(0.0001, t + 0.026);
          pSrc.connect(pFilt);
          pFilt.connect(pEnv);
          pEnv.connect(this.foleyGain);
          if (this.tapeDelaySend) pEnv.connect(this.tapeDelaySend);
          pSrc.start(t);
          pSrc.stop(t + 0.032);
        }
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

  /** Local Gravity Garden: sea-pebble tap + soft descending bowed-glass swirl into the clay lantern. */
  private playSpiralWickGlissando(): void {
    if (!this.ctx || !this.foleyGain || this.ambientIntensity <= 0.0001) return;
    const now = this.ctx.currentTime;
    const v = this.nextVariation();
    const scale = this.ambientIntensity;
    const pal = resolveHarmonicPalette(this.sceneCtx.actId, this.sceneCtx.endingId);
    const startHz = (pal.glassNotes[0] ?? 587.33) * v.pitchRatio;
    const endHz = (pal.rootHz * 1.5) * v.pitchRatio;

    if (this.pebbleBuf) {
      const peb = this.ctx.createBufferSource();
      peb.buffer = this.pebbleBuf;
      const pEnv = this.ctx.createGain();
      pEnv.gain.setValueAtTime(0.055 * scale, now);
      pEnv.gain.exponentialRampToValueAtTime(0.0001, now + 0.048);
      peb.connect(pEnv);
      pEnv.connect(this.foleyGain);
      peb.start(now);
      peb.stop(now + 0.058);
    }

    const osc = this.ctx.createOscillator();
    const filt = this.ctx.createBiquadFilter();
    const env = this.ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(startHz, now);
    osc.frequency.exponentialRampToValueAtTime(endHz, now + 0.44 * v.decayScale);
    filt.type = "lowpass";
    filt.frequency.value = 1150 * v.filterScale;
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(0.036 * scale, now + 0.025);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 0.46 * v.decayScale);
    osc.connect(filt);
    filt.connect(env);
    env.connect(this.foleyGain);
    if (this.stoneHallSend) env.connect(this.stoneHallSend);
    if (this.tapeDelaySend) env.connect(this.tapeDelaySend);
    osc.start(now);
    osc.stop(now + 0.5 * v.decayScale);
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
      activeOrbitVoices:
        this.sceneCtx.sceneId === "local_gravity_garden" ? Math.min(6, this.sceneCtx.orbits.length) : 0,
      foleyEvents: this.foleyEvents,
      lastFoleyLayer: this.lastFoleyLayer,
      lastPitchCents: this.lastPitchCents,
      dragActive: this.lastDragActive,
      dragGain: this.lastDragGain,
      proxGain: this.lastProxGain,
      energy: { ...this.smoothedBands },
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
    this.ambientBus = null;
    this.foleyGain = null;
    this.mechanicBus = null;
    this.analyser = null;
    this.fftBins = null;
    this.smoothedBands = SILENT_ENERGY_BANDS;
    this.stoneHallSend = null;
    this.seaCaveSend = null;
    this.tapeDelaySend = null;
    this.tapeWowGainL = null;
    this.tapeWowGainR = null;
    this.tapeFlutterGain = null;
    this.tapeFbL = null;
    this.tapeFbR = null;
    this.stormRainGain = null;
    this.airGain = null;
    this.airShimmerFilter = null;
    this.proxOscA = null;
    this.proxOscB = null;
    this.proxGain = null;
    this.proxAirGain = null;
    this.proxFilter = null;
    this.proxPan = null;
    this.dragGain = null;
    this.dragPaperGain = null;
    this.dragCharcoalGain = null;
    this.dragBreezeGain = null;
    this.dragFormantFilter = null;
    this.dragToothFilter = null;
    this.dragBreezeFilter = null;
    this.dragPan = null;
    this.radioStaticGain = null;
    this.radioFilter = null;
    this.radioCarrierOsc = null;
    this.cavePresenceGain = null;
    this.cavePresenceFilter = null;
    this.clickBuf = null;
    this.feltHammerBuf = null;
    this.pinkBuf = null;
    this.paperBuf = null;
    this.woodTapBuf = null;
    this.pebbleBuf = null;
    this.woodCreakBuf = null;
    this.lastDragActive = false;
    this.lastDragGain = 0;
    this.lastProxGain = 0;
    this.started = false;
  }
}
