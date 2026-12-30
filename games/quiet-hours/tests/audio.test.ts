import { SeededRng } from "@demos/core";
import { afterEach, describe, expect, it } from "vitest";
import {
  HELP_DUCK_RATIO,
  QuietHoursAudio,
  helpDuckMasterTarget,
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
  computeChoirPolyrhythm,
  computeDragFoleyPlan,
  computeEchoParameters,
  computeGroundedChimeBloom,
  computeInteractionFoleyProfile,
  computeMenuFoleyPlan,
  computeMirrorIntervals,
  computeOffTargetNudgePlan,
  computeOrbitPartials,
  computeOrganicVariation,
  computeProximitySighPlan,
  computeRewindWeirdness,
  computeStemTargets,
  computeTransitionGustPlan,
  createDefaultSceneContext,
  createStemWeights,
  extractAudioSceneContext,
  resolveHarmonicPalette,
  stepStemWeights,
} from "../src/audio/index.ts";
import { EMOTIONAL_STATES, MECHANICS, SCENE_ORDER } from "../src/content/index.ts";
import {
  type FoleyCue,
  MECHANIC_REGISTRY,
  createInitialNarrativeState,
  defaultSettings,
} from "../src/world/index.ts";

class MockAudioParam {
  value = 0;
  setValueAtTime(v: number, _t: number) {
    this.value = v;
  }
  linearRampToValueAtTime(v: number, _t: number) {
    this.value = v;
  }
  cancelScheduledValues(_t: number) {}
  exponentialRampToValueAtTime(v: number, _t: number) {
    this.value = v;
  }
  setTargetAtTime(v: number, _t: number, _tau: number) {
    this.value = v;
  }
}

class MockNode {
  connected: unknown[] = [];
  disconnected = false;
  connect(dest: unknown) {
    this.connected.push(dest);
    return dest;
  }
  disconnect() {
    this.disconnected = true;
  }
}

class MockAudioBuffer {
  readonly numberOfChannels: number;
  readonly length: number;
  readonly sampleRate: number;
  readonly duration: number;
  private readonly channels: Float32Array[];

  constructor(channels: number, length: number, sampleRate: number) {
    this.numberOfChannels = channels;
    this.length = length;
    this.sampleRate = sampleRate;
    this.duration = length / sampleRate;
    this.channels = Array.from({ length: channels }, () => new Float32Array(length));
  }

  getChannelData(ch: number): Float32Array {
    return this.channels[ch]!;
  }
}

class MockAudioContext {
  sampleRate = 8000;
  currentTime = 0;
  state: "running" | "suspended" | "closed" = "running";
  destination = new MockNode();
  createdNodes = 0;
  stoppedSources = 0;

  createBuffer(channels: number, length: number, sampleRate: number) {
    return new MockAudioBuffer(channels, length, sampleRate);
  }
  createGain() {
    this.createdNodes++;
    return Object.assign(new MockNode(), { gain: new MockAudioParam() });
  }
  createOscillator() {
    this.createdNodes++;
    return Object.assign(new MockNode(), {
      type: "sine",
      frequency: new MockAudioParam(),
      detune: new MockAudioParam(),
      start: () => {},
      stop: () => {
        this.stoppedSources++;
      },
    });
  }
  createBufferSource() {
    this.createdNodes++;
    return Object.assign(new MockNode(), {
      buffer: null as unknown,
      loop: false,
      start: () => {},
      stop: () => {
        this.stoppedSources++;
      },
    });
  }
  createBiquadFilter() {
    this.createdNodes++;
    return Object.assign(new MockNode(), {
      type: "lowpass",
      frequency: new MockAudioParam(),
      Q: new MockAudioParam(),
    });
  }
  createConvolver() {
    this.createdNodes++;
    return Object.assign(new MockNode(), { buffer: null as unknown });
  }
  createDelay(_maxDelay = 1) {
    this.createdNodes++;
    return Object.assign(new MockNode(), { delayTime: new MockAudioParam() });
  }
  createStereoPanner() {
    this.createdNodes++;
    return Object.assign(new MockNode(), { pan: new MockAudioParam() });
  }
  createDynamicsCompressor() {
    this.createdNodes++;
    return Object.assign(new MockNode(), {
      threshold: new MockAudioParam(),
      knee: new MockAudioParam(),
      ratio: new MockAudioParam(),
      attack: new MockAudioParam(),
      release: new MockAudioParam(),
    });
  }
  createAnalyser() {
    this.createdNodes++;
    return Object.assign(new MockNode(), {
      fftSize: 256,
      smoothingTimeConstant: 0.82,
      frequencyBinCount: 128,
      getByteFrequencyData: (arr: Uint8Array) => {
        arr.fill(64);
      },
    });
  }
  async resume() {
    this.state = "running";
  }
  async close() {
    this.state = "closed";
  }
}

describe("adaptive ambient audio state & DSP math", () => {
  it("crossfades smoothly across all 4 emotional stems while preserving unit sum", () => {
    let w = createStemWeights("overbooked");
    expect(w.overbooked).toBe(1);
    expect(w.grounded).toBe(0);

    for (const target of EMOTIONAL_STATES) {
      // Mid-fade check: target rises, previous decays, sum stays 1
      w = stepStemWeights(w, target, 0.35, 1.6);
      const midSum = w.overbooked + w.dissociated + w.unspoken_storm + w.grounded;
      expect(midSum).toBeCloseTo(1, 4);

      // Full convergence after several crossfade intervals
      for (let i = 0; i < 40; i++) {
        w = stepStemWeights(w, target, 0.2, 1.6);
      }
      expect(w[target]).toBeGreaterThan(0.99);
      const endSum = w.overbooked + w.dissociated + w.unspoken_storm + w.grounded;
      expect(endSum).toBeCloseTo(1, 4);
    }
  });

  it("scales stem gains and FX sends with ambientIntensity and pointer velocity", () => {
    const weights = createStemWeights("dissociated");
    const calmCtx = createDefaultSceneContext("dissociated");
    const fastCtx = {
      ...calmCtx,
      pointer: { x: 0.8, y: 0.3, velocity: 0.9, down: true },
    };

    const quietPlan = computeStemTargets(weights, 0, calmCtx);
    const fullPlan = computeStemTargets(weights, 1, calmCtx);
    const fastPlan = computeStemTargets(weights, 1, fastCtx);

    expect(quietPlan.stemGains.dissociated).toBe(0);
    expect(fullPlan.stemGains.dissociated).toBe(1);
    expect(fullPlan.seaCaveSend).toBeGreaterThan(quietPlan.seaCaveSend);
    expect(fastPlan.airShimmerHz).toBeGreaterThan(fullPlan.airShimmerHz);
    expect(fastPlan.tapeWowDepth).toBeGreaterThan(fullPlan.tapeWowDepth);
  });

  it("escalates Borrowed Hours rewind weirdness with every rewind loop", () => {
    const pass1 = computeRewindWeirdness(1);
    const pass2 = computeRewindWeirdness(2);
    const pass4 = computeRewindWeirdness(4);

    expect(pass2.dissonance).toBeGreaterThan(pass1.dissonance);
    expect(pass4.dissonance).toBeGreaterThan(pass2.dissonance);
    expect(pass4.chimeFreqs.length).toBeGreaterThan(pass1.chimeFreqs.length);
    expect(pass4.flutterBoost).toBeGreaterThan(pass1.flutterBoost);
    expect(pass4.backwardsTickChance).toBeGreaterThan(pass1.backwardsTickChance);
  });

  it("spawns eccentric polyrhythmic tuned voices for missed beats in Choir of Machines", () => {
    expect(computeChoirPolyrhythm(0)).toHaveLength(0);
    const voices = computeChoirPolyrhythm(5);
    expect(voices).toHaveLength(5);
    const uniquePeriods = new Set(voices.map((v) => v.periodSeconds));
    expect(uniquePeriods.size).toBe(5);
    expect(voices.some((v) => v.timbre === "metallic")).toBe(true);
    expect(voices.some((v) => v.timbre === "woodblock")).toBe(true);
  });

  it("shifts multi-tap spatial cave echo decay and pitch with noise-well scarcity", () => {
    const fullJar = computeEchoParameters(0.05, 0.5);
    const scarceJar = computeEchoParameters(0.95, 1.0);

    expect(fullJar.taps).toHaveLength(6);
    expect(scarceJar.taps).toHaveLength(6);
    expect(scarceJar.baseDecay).toBeGreaterThan(fullJar.baseDecay);
    expect(scarceJar.taps[5]!.delaySeconds).toBeGreaterThan(fullJar.taps[5]!.delaySeconds);
    expect(scarceJar.taps[5]!.pitchRatio).toBeLessThan(fullJar.taps[5]!.pitchRatio);
    expect(scarceJar.caveSend).toBeGreaterThan(fullJar.caveSend);
  });

  it("raises rain level on the Storm Pane and thins it as breaths land", () => {
    const state = createInitialNarrativeState(1984);
    const sim = MECHANIC_REGISTRY.storm_pane(new SeededRng(1), state);
    const stormCtx = extractAudioSceneContext(sim.snapshot(), state);
    expect(stormCtx.rainLevel).toBeGreaterThan(0.5);
    sim.driveForStance("honest", () => {});
    const clearCtx = extractAudioSceneContext(sim.snapshot(), state);
    expect(clearCtx.rainLevel).toBeLessThan(stormCtx.rainLevel);
  });

  it("computes mirrored interval chords for Symmetry Thief and orbiting harmonic partials for Local Gravity Garden", () => {
    const intact = computeMirrorIntervals(0);
    const scarred = computeMirrorIntervals(3);
    expect(scarred.detuneCents).toBeGreaterThan(intact.detuneCents);
    expect(scarred.panSpread).toBeGreaterThan(intact.panSpread);

    const partials = computeOrbitPartials([
      { kind: "stone", radius: 0.17, angle: 0, spiraling: false },
      { kind: "rain", radius: 0.245, angle: Math.PI, spiraling: false },
      { kind: "seed", radius: 0.32, angle: Math.PI * 0.5, spiraling: false },
    ]);
    expect(partials).toHaveLength(3);
    expect(partials[0]!.pan).toBeGreaterThan(0.5);
    expect(partials[1]!.pan).toBeLessThan(-0.5);
    expect(partials[2]!.dopplerRatio).toBeGreaterThan(1);

    const lowBloom = computeGroundedChimeBloom(0);
    const highBloom = computeGroundedChimeBloom(12);
    expect(highBloom.notes.length).toBeGreaterThan(lowBloom.notes.length);
  });

  it("resolves audio emotion into a gentle grounded harmonic bed on every ending screen", () => {
    const state = {
      ...createInitialNarrativeState(1984),
      emotionalState: "unspoken_storm" as const,
      activeEnding: "dawn" as const,
    };
    const stormSim = MECHANIC_REGISTRY.open_door(new SeededRng(9), state);
    const ctx = extractAudioSceneContext(stormSim.snapshot(), state, undefined, true);
    expect(ctx.isEnding).toBe(true);
    expect(ctx.emotion).toBe("grounded");
    expect(ctx.rewindCount).toBe(0);
    expect(ctx.crossPatchedCount).toBe(0);
    expect(ctx.rainLevel).toBeLessThan(0.05);
  });

  it("synthesizes deterministic non-zero impulse responses and time-reversed pocket-watch chimes", () => {
    const mockCtx = new MockAudioContext() as unknown as AudioContext;
    const stone = buildStoneHallImpulse(mockCtx);
    const cave = buildSeaCaveImpulse(mockCtx);
    const pink = buildPinkNoiseBuffer(mockCtx);
    const click = buildClickNoiseBuffer(mockCtx);
    const rev = buildReverseChimeBuffer(mockCtx, 880, 0.5, 0.5);

    expect(stone.numberOfChannels).toBe(2);
    expect(cave.length).toBeGreaterThan(stone.length);
    expect(pink.numberOfChannels).toBe(2);
    expect(click.length).toBeGreaterThan(0);

    // Reverse chime must swell upward: late samples carry stronger energy than earliest samples
    const revData = rev.getChannelData(0);
    let earlyEnergy = 0;
    let lateEnergy = 0;
    const slice = Math.floor(revData.length * 0.15);
    for (let i = 0; i < slice; i++) earlyEnergy += Math.abs(revData[i]!);
    for (let i = revData.length - slice; i < revData.length; i++) lateEnergy += Math.abs(revData[i]!);
    expect(lateEnergy).toBeGreaterThan(earlyEnergy * 2);
  });
});

describe("QuietHoursAudio WebAudio lifecycle integration", () => {
  const originalWindow = globalThis.window;

  afterEach(() => {
    Object.defineProperty(globalThis, "window", { value: originalWindow, configurable: true, writable: true });
  });

  it("unlocks cleanly, morphs stems, runs all mechanic weirdness scenes & foley cues, and disposes cleanly", () => {
    Object.defineProperty(globalThis, "window", {
      value: { AudioContext: MockAudioContext },
      configurable: true,
      writable: true,
    });

    const audio = new QuietHoursAudio();
    const settings = defaultSettings(false);
    audio.applySettings(settings);
    audio.unlock();
    expect(audio.running).toBe(true);

    const state = createInitialNarrativeState(1984);
    const weirdScenes = ["unquiet_bed", "crowded_table", "dark_hall", "storm_pane", "open_door"] as const;

    for (const id of weirdScenes) {
      const sim = MECHANIC_REGISTRY[id](new SeededRng(42), state);
      sim.driveForStance("honest", () => {});
      const snap = sim.snapshot();
      audio.syncScene(snap, state, { x: 0.65, y: 0.45, velocity: 0.5, down: true });
      for (let i = 0; i < 40; i++) {
        audio.step(0.1);
      }
    }

    const cues: readonly FoleyCue[] = [
      "brush",
      "brass",
      "plug",
      "foghorn",
      "rain",
      "rewind",
      "bloom",
      "press",
      "echo",
      "creak",
      "water",
    ];
    for (const cue of cues) {
      audio.playFoley(cue);
    }
    audio.triggerChoiceBloom(true, 8);
    audio.playBeckonCue(0.7, 1);
    audio.updateProximityResonance(0.8, 0.72, true);
    audio.playGentleNudge(0.2);
    audio.playHarmonicLift(0.7, 2);
    audio.playActRelease();
    audio.step(0.1, 5.2, 0.65, 0.75);

    const energy = audio.getAudioEnergy();
    expect(energy.energy).toBeGreaterThanOrEqual(0);
    expect(energy.energy).toBeLessThanOrEqual(1);

    const summary = audio.getStateSummary();
    expect(summary.running).toBe(true);
    expect(summary.ambientIntensity).toBe(settings.ambientIntensity);
    expect(summary.activeOrbitVoices).toBe(0);

    audio.applySettings({ ...settings, muted: true, ambientIntensity: 0.35 });
    expect(audio.getStateSummary().muted).toBe(true);
    expect(audio.getStateSummary().ambientIntensity).toBe(0.35);

    audio.dispose();
    expect(audio.running).toBe(false);
  });

  it("yields exact 0.0 across every ambient bus when ambientIntensity is 0", () => {
    const w = createStemWeights("grounded");
    const ctx = {
      ...createDefaultSceneContext(),
      actId: "act3" as const,
      rainLevel: 1.0,
      caveDepth: 1.0,
      crossPatchedCount: 4,
      mirrorStolenCount: 3,
      rewindCount: 4,
    };
    const plan = computeStemTargets(w, 0, ctx);
    for (const s of EMOTIONAL_STATES) {
      expect(plan.stemGains[s]).toBe(0);
    }
    expect(plan.stoneHallSend).toBe(0);
    expect(plan.seaCaveSend).toBe(0);
    expect(plan.tapeDelaySend).toBe(0);
    expect(plan.airGain).toBe(0);
    expect(plan.rainGain).toBe(0);
    expect(plan.choirGain).toBe(0);
    expect(plan.orbitScale).toBe(0);
    expect(plan.radioStaticGain).toBe(0);
    expect(plan.cavePresenceGain).toBe(0);
    expect(plan.tapeWowDepth).toBe(0);
    expect(plan.tapeFlutterDepth).toBe(0);
    expect(plan.tapeFeedback).toBe(0);
  });

  it("resolves distinct harmonic palettes across Acts I-V and endings", () => {
    const p1 = resolveHarmonicPalette("act1", null);
    const p5 = resolveHarmonicPalette("act5", null);
    const pEnd = resolveHarmonicPalette("act5", "dawn");
    expect(p1.id).not.toBe(p5.id);
    expect(pEnd.id).toBeTruthy();
  });
});

describe("organic interaction foley palette & true silence guarantees", () => {
  const originalWindow = globalThis.window;

  afterEach(() => {
    Object.defineProperty(globalThis, "window", { value: originalWindow, configurable: true, writable: true });
  });

  it("synthesizes non-zero organic DSP buffers (paper rustle, charcoal grain, wood tap, pebble, creak)", () => {
    const mockCtx = new MockAudioContext() as unknown as AudioContext;
    const buffers = [
      buildFeltHammerBuffer(mockCtx),
      buildWoodTapBuffer(mockCtx),
      buildPaperRustleBuffer(mockCtx),
      buildCharcoalGrainBuffer(mockCtx),
      buildPebbleTapBuffer(mockCtx),
      buildWoodCreakBuffer(mockCtx),
    ];
    for (const buf of buffers) {
      expect(buf.length).toBeGreaterThan(0);
      const data = buf.getChannelData(0);
      let energy = 0;
      for (let i = 0; i < data.length; i++) energy += Math.abs(data[i]!);
      expect(energy).toBeGreaterThan(0.5);
    }
    expect(buffers[3]!.numberOfChannels).toBe(2); // stereo charcoal grain
  });

  it("produces non-repeating micro-variation within ±6–14 cents and ±8–15% filter cutoff across 12 booth taps", () => {
    const seenCents = new Set<number>();
    const seenFilters = new Set<number>();
    for (let i = 1; i <= 12; i++) {
      const v = computeOrganicVariation(4182 + i * 7919);
      const absCents = Math.abs(v.pitchCents);
      expect(absCents).toBeGreaterThanOrEqual(6);
      expect(absCents).toBeLessThanOrEqual(14);
      const absFiltDelta = Math.abs(v.filterScale - 1);
      expect(absFiltDelta).toBeGreaterThanOrEqual(0.08);
      expect(absFiltDelta).toBeLessThanOrEqual(0.1501);
      expect(v.attackScale).toBeGreaterThanOrEqual(0.84);
      expect(v.attackScale).toBeLessThanOrEqual(1.22);
      expect(v.decayScale).toBeGreaterThanOrEqual(0.86);
      expect(v.decayScale).toBeLessThanOrEqual(1.18);
      seenCents.add(v.pitchCents);
      seenFilters.add(v.filterScale);
    }
    expect(seenCents.size).toBeGreaterThanOrEqual(10);
    expect(seenFilters.size).toBeGreaterThanOrEqual(10);
  });

  it("scales velocity-reactive charcoal/breeze drag foley and hits exact 0.0 on stillness, mute, or ambientIntensity === 0", () => {
    const still = computeDragFoleyPlan(0, 0.5, true, "trace", 0.8, false);
    const muted = computeDragFoleyPlan(0.9, 0.8, true, "trace", 0.8, true);
    const zeroAmb = computeDragFoleyPlan(0.9, 0.8, true, "drag", 0, false);
    expect(still.masterGain).toBe(0);
    expect(muted.masterGain).toBe(0);
    expect(zeroAmb.masterGain).toBe(0);
    expect(still.active).toBe(false);
    expect(muted.active).toBe(false);
    expect(zeroAmb.active).toBe(false);

    const slowHover = computeDragFoleyPlan(0.2, 0.2, false, "drag", 0.8, false);
    const fastTrace = computeDragFoleyPlan(0.9, 0.85, true, "trace", 0.8, false);
    expect(fastTrace.masterGain).toBeGreaterThan(slowHover.masterGain);
    expect(fastTrace.charcoalGain).toBeGreaterThan(slowHover.charcoalGain);
    expect(fastTrace.formantHz).toBeGreaterThanOrEqual(450);
    expect(fastTrace.formantHz).toBeLessThanOrEqual(1600);
    expect(slowHover.pan).toBeLessThan(0);
    expect(fastTrace.pan).toBeGreaterThan(0);
  });

  it("maps every night-house stage to an organic wood/paper/felt/glass/pebble profile", () => {
    const state = createInitialNarrativeState(1984);
    const v = computeOrganicVariation(12345);
    const seenLayers = new Set<string>();

    for (const id of SCENE_ORDER) {
      const sim = MECHANIC_REGISTRY[id](new SeededRng(7), state);
      const snap = sim.snapshot();
      const kind = snap.interactionKind ?? "tap";
      const actId = MECHANICS[id].actId;
      for (const cue of ["brush", "brass", "plug", "rain", "water", "creak", "echo", "press", "bloom"] as const) {
        const p = computeInteractionFoleyProfile(cue, kind, id, actId, null, 0.5, v, 0.3);
        expect(p.woodFreqHz).toBeGreaterThanOrEqual(260);
        expect(p.woodFreqHz).toBeLessThanOrEqual(520);
        expect(p.harmonicHz).toBeGreaterThan(60);
        seenLayers.add(p.layer);
      }
    }

    expect(seenLayers.has("paper_wood")).toBe(true);
    expect(seenLayers.has("brass_detent")).toBe(true);
    expect(seenLayers.has("glass_brass")).toBe(true);
    expect(seenLayers.has("sea_pebble")).toBe(true);
    expect(seenLayers.has("water_ripple")).toBe(true);
    expect(seenLayers.has("wood_creak")).toBe(true);
    expect(seenLayers.has("switch_plug")).toBe(true);
    expect(seenLayers.has("print_block")).toBe(true);
    expect(seenLayers.has("cave_ping")).toBe(true);
    expect(seenLayers.has("felt_bloom")).toBe(true);
  });

  it("returns exact 0.0 for off-target nudges, proximity sighs, menu rustles, and transition gusts when muted or ambientIntensity === 0", () => {
    const v = computeOrganicVariation(99);
    for (const [amb, muted] of [
      [0, false],
      [0.8, true],
      [0, true],
    ] as const) {
      const nudge = computeOffTargetNudgePlan(0.3, "act1", null, v, amb, muted);
      expect(nudge.active).toBe(false);
      expect(nudge.brushGain).toBe(0);
      expect(nudge.knockGain).toBe(0);
      expect(nudge.ghostGain).toBe(0);

      const sigh = computeProximitySighPlan(0.9, 0.7, true, "act2", null, amb, muted);
      expect(sigh.active).toBe(false);
      expect(sigh.gain).toBe(0);
      expect(sigh.airGain).toBe(0);

      const menu = computeMenuFoleyPlan("open", v, amb, muted);
      expect(menu.active).toBe(false);
      expect(menu.rustleGain).toBe(0);
      expect(menu.woodGain).toBe(0);

      const gust = computeTransitionGustPlan(1, 0.8, true, amb, muted);
      expect(gust.active).toBe(false);
      expect(gust.breezeGain).toBe(0);
      expect(gust.paperFlutterGain).toBe(0);
      expect(gust.creakGain).toBe(0);
      expect(gust.chordGain).toBe(0);
    }

    const activeGust = computeTransitionGustPlan(1, 0.8, true, 0.8, false);
    expect(activeGust.playCreak).toBe(true);
    expect(activeGust.playChord).toBe(true);
    expect(activeGust.panStart).toBeLessThan(0);
    expect(activeGust.panEnd).toBeGreaterThan(0);
  });

  it("drives organic interaction methods live and spawns zero interaction nodes when muted or ambientIntensity === 0", () => {
    let lastCtx: MockAudioContext | null = null;
    class TrackingMockAudioContext extends MockAudioContext {
      constructor() {
        super();
        lastCtx = this;
      }
    }
    Object.defineProperty(globalThis, "window", {
      value: { AudioContext: TrackingMockAudioContext },
      configurable: true,
      writable: true,
    });

    const audio = new QuietHoursAudio();
    const settings = defaultSettings(false);
    audio.applySettings(settings);
    audio.unlock();
    expect(lastCtx).not.toBeNull();

    // Repeated booth toggles produce varying pitch micro-deviations
    const pitches = new Set<number>();
    for (let i = 0; i < 8; i++) {
      audio.playFoley(i % 2 === 0 ? "brass" : "brush", { screenX: 0.2 + i * 0.08, interactionKind: "tap" });
      pitches.add(audio.getStateSummary().lastPitchCents);
    }
    expect(pitches.size).toBeGreaterThanOrEqual(6);

    audio.updateDragFoley(0.75, 0.8, true, "trace");
    expect(audio.getStateSummary().dragActive).toBe(true);
    expect(audio.getStateSummary().dragGain).toBeGreaterThan(0);

    audio.updateProximityResonance(0.85, 0.72, false);
    expect(audio.getStateSummary().proxGain).toBeGreaterThan(0);

    audio.playHoverSigh(0.72, "drag");
    audio.playGentleNudge(0.18);
    audio.playHarmonicLift(0.66, 2, "dial");
    audio.playTransitionGust(1, 0.5, true);
    audio.playMenuFoley("open");
    audio.playMenuFoley("tab");
    audio.playMenuFoley("close");

    // Stillness drops drag gain cleanly to exact 0
    audio.updateDragFoley(0, 0.8, false, "trace");
    expect(audio.getStateSummary().dragActive).toBe(false);
    expect(audio.getStateSummary().dragGain).toBe(0);

    // ambientIntensity === 0 guarantees exact 0.0 across every interaction & ambient bus and zero spawned nodes
    audio.applySettings({ ...settings, ambientIntensity: 0, muted: false });
    const nodesAtZero = lastCtx!.createdNodes;
    audio.updateDragFoley(0.95, 0.8, true, "trace");
    audio.updateProximityResonance(1, 0.8, true);
    audio.playHoverSigh(0.8, "tap");
    audio.playFoley("brass", { screenX: 0.5, interactionKind: "dial" });
    audio.playGentleNudge(0.3);
    audio.playHarmonicLift(0.6, 1, "tap");
    audio.playTransitionGust(1, 0.5, true);
    audio.playMenuFoley("open");
    expect(audio.getStateSummary().dragGain).toBe(0);
    expect(audio.getStateSummary().proxGain).toBe(0);
    expect(lastCtx!.createdNodes).toBe(nodesAtZero);

    // muted === true guarantees exact 0.0 and zero spawned nodes
    audio.applySettings({ ...settings, ambientIntensity: 0.9, muted: true });
    const nodesAtMute = lastCtx!.createdNodes;
    audio.playFoley("bloom", { screenX: 0.5, interactionKind: "hold" });
    audio.playGentleNudge(0.2);
    audio.playTransitionGust(1, -0.5, true);
    audio.playMenuFoley("close");
    expect(audio.getStateSummary().dragGain).toBe(0);
    expect(audio.getStateSummary().proxGain).toBe(0);
    expect(lastCtx!.createdNodes).toBe(nodesAtMute);

    audio.dispose();
  });

  it("ducks the master under the help overlay and restores it, without a later sync cancelling the duck", () => {
    expect(helpDuckMasterTarget(0.8, false, true)).toBeCloseTo(0.8 * HELP_DUCK_RATIO);
    expect(helpDuckMasterTarget(0.8, false, false)).toBeCloseTo(0.8);
    expect(helpDuckMasterTarget(0.8, true, true)).toBe(0);

    Object.defineProperty(globalThis, "window", {
      value: { AudioContext: MockAudioContext },
      configurable: true,
      writable: true,
    });
    const audio = new QuietHoursAudio();
    audio.applySettings({ ...defaultSettings(false), masterVolume: 0.8, muted: false, ambientIntensity: 0.7 });
    audio.unlock();
    const openGain = audio.getStateSummary().masterGain;
    expect(openGain).toBeGreaterThan(0.5);
    audio.setDucked(true);
    expect(audio.getStateSummary().ducked).toBe(true);
    expect(audio.getStateSummary().masterGain).toBeCloseTo(openGain * HELP_DUCK_RATIO);
    audio.syncScene(
      MECHANIC_REGISTRY.unquiet_bed(new SeededRng(1), createInitialNarrativeState()).snapshot(),
      createInitialNarrativeState(),
    );
    expect(audio.getStateSummary().ducked).toBe(true);
    expect(audio.getStateSummary().masterGain).toBeCloseTo(openGain * HELP_DUCK_RATIO);
    audio.setDucked(false);
    expect(audio.getStateSummary().ducked).toBe(false);
    expect(audio.getStateSummary().masterGain).toBeCloseTo(openGain);
    audio.dispose();
  });
});
