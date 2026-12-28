import { SeededRng } from "@demos/core";
import { afterEach, describe, expect, it } from "vitest";
import {
  ACT_HARMONIC_PALETTES,
  ENDING_HARMONIC_PALETTES,
  QuietHoursAudio,
  TITLE_PALETTE,
  analyzeAnalyserBins,
  buildClickNoiseBuffer,
  buildPinkNoiseBuffer,
  buildReverseChimeBuffer,
  buildSeaCaveImpulse,
  buildStoneHallImpulse,
  computeChoirPolyrhythm,
  computeEchoParameters,
  computeGroundedChimeBloom,
  computeMirrorIntervals,
  computeMusicalGuidanceCue,
  computeOrbitPartials,
  computeRewindWeirdness,
  computeStemTargets,
  computeSyntheticReactivity,
  createAudioReactivityFrame,
  createDefaultSceneContext,
  createStemWeights,
  extractAudioSceneContext,
  pickInKeyPitch,
  pickMotifNote,
  resolveHarmonicPalette,
  stepStemWeights,
} from "../src/audio/index.ts";
import { EMOTIONAL_STATES } from "../src/content/index.ts";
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
  private readonly channels: Float32Array[];

  constructor(channels: number, length: number, sampleRate: number) {
    this.numberOfChannels = channels;
    this.length = length;
    this.sampleRate = sampleRate;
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
      frequencyBinCount: 128,
      smoothingTimeConstant: 0.82,
      getByteFrequencyData(arr: Uint8Array) {
        for (let i = 0; i < arr.length; i++) {
          arr[i] = i < 8 ? 165 : i < 42 ? 120 : 75;
        }
      },
      getByteTimeDomainData(arr: Uint8Array) {
        for (let i = 0; i < arr.length; i++) {
          arr[i] = Math.round(128 + Math.sin((i / arr.length) * Math.PI * 4) * 58);
        }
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

  it("silences ALL continuous ambient stems and mechanic buses cleanly when ambientIntensity is 0", () => {
    const weights = createStemWeights("dissociated");
    const state = createInitialNarrativeState(1984);

    // Switchboard City cross-patched + Echo Cartographer scarce cave must both report zero gain at ambientIntensity = 0
    const swSim = MECHANIC_REGISTRY.switchboard_city(new SeededRng(3), state);
    const swCtx = extractAudioSceneContext(swSim.snapshot(), state, { x: 0.7, y: 0.5, velocity: 0.8, down: true });
    const swZero = computeStemTargets(weights, 0, swCtx);
    expect(swZero.stemGains).toEqual({ overbooked: 0, dissociated: 0, unspoken_storm: 0, grounded: 0 });
    expect(swZero.radioStaticGain).toBe(0);
    expect(swZero.cavePresenceGain).toBe(0);

    const echoSim = MECHANIC_REGISTRY.echo_cartographer(new SeededRng(4), state);
    const echoCtx = extractAudioSceneContext(echoSim.snapshot(), state, { x: 0.5, y: 0.5, velocity: 0.9, down: true });
    const echoZero = computeStemTargets(createStemWeights("unspoken_storm"), 0, echoCtx);
    expect(echoZero.stemGains).toEqual({ overbooked: 0, dissociated: 0, unspoken_storm: 0, grounded: 0 });
    expect(echoZero.cavePresenceGain).toBe(0);
    expect(echoZero.radioStaticGain).toBe(0);
  });

  it("normalizes AnalyserNode frequency & time bins into a zero-allocation 0..1 AudioReactivityFrame and falls back to synthetic breath", () => {
    const frame = createAudioReactivityFrame();
    const synth = computeSyntheticReactivity(1.25, "grounded", 0.4, frame);
    expect(synth).toBe(frame);
    expect(synth.live).toBe(false);
    for (const val of [synth.bass, synth.mid, synth.high, synth.rms, synth.transient, synth.breath]) {
      expect(val).toBeGreaterThanOrEqual(0);
      expect(val).toBeLessThanOrEqual(1);
    }
    expect(synth.breath).toBeGreaterThan(0.1);
    expect(synth.waveform).toHaveLength(32);
    for (const sample of synth.waveform) {
      expect(sample).toBeGreaterThanOrEqual(-1);
      expect(sample).toBeLessThanOrEqual(1);
    }

    const freq = new Uint8Array(128);
    const time = new Uint8Array(256);
    freq.fill(180, 1, 10); // bass
    freq.fill(140, 10, 48); // mid
    freq.fill(110, 48, 120); // high
    for (let i = 0; i < time.length; i++) {
      time[i] = Math.round(128 + Math.sin(i * 0.25) * 90);
    }

    const live = analyzeAnalyserBins(freq, time, 48000, 2.0, 1 / 60, 0.5, "unspoken_storm", frame);
    expect(live).toBe(frame); // exact same reference (zero per-frame allocation)
    expect(live.live).toBe(true);
    expect(live.bass).toBeGreaterThan(0.15);
    expect(live.mid).toBeGreaterThan(0.15);
    expect(live.high).toBeGreaterThan(0.15);
    expect(live.rms).toBeGreaterThan(0.15);
    expect(live.transient).toBeGreaterThanOrEqual(0.5);
    for (const val of [live.bass, live.mid, live.high, live.rms, live.transient, live.breath]) {
      expect(val).toBeGreaterThanOrEqual(0);
      expect(val).toBeLessThanOrEqual(1);
    }
  });

  it("shifts harmonic keys across Title, all 5 Acts, and all 4 Endings and computes stereo musical guidance cues", () => {
    expect(resolveHarmonicPalette("title", "act1", null).id).toBe(TITLE_PALETTE.id);
    for (const act of ["act1", "act2", "act3", "act4", "act5"] as const) {
      const p = resolveHarmonicPalette("play", act, null);
      expect(p.id).toBe(ACT_HARMONIC_PALETTES[act].id);
      expect(p.pianoScaleHz.length).toBeGreaterThanOrEqual(8);
      expect(p.celloRootHz).toBeGreaterThan(50);
      const note = pickMotifNote(p, 3, "grounded", 0.75);
      expect(note.freq).toBeGreaterThan(100);
      expect(pickInKeyPitch(p, 0.5, true)).toBeGreaterThan(400);
    }
    for (const ending of ["shared_harbour", "honest_morning", "borrowed_loop", "quiet_fracture"] as const) {
      expect(resolveHarmonicPalette("ending", "act5", ending).id).toBe(ENDING_HARMONIC_PALETTES[ending].id);
    }

    const state = createInitialNarrativeState(1984);
    const sim = MECHANIC_REGISTRY.booked_floor(new SeededRng(11), state);
    const snap = sim.snapshot();
    const pal = resolveHarmonicPalette("play", "act1", null);
    const farCue = computeMusicalGuidanceCue(snap.primitives, 0.02, 0.02, 0, false, pal);
    const nearCue = computeMusicalGuidanceCue(snap.primitives, farCue.targetX, farCue.targetY, 0.5, false, pal);
    const readyCue = computeMusicalGuidanceCue(snap.primitives, farCue.targetX, farCue.targetY, 1, true, pal);

    expect(farCue.hasTarget).toBe(true);
    expect(nearCue.proximity).toBeGreaterThan(farCue.proximity);
    expect(nearCue.proximity).toBeGreaterThan(0.8);
    expect(farCue.waitingTension).toBeGreaterThan(0);
    expect(readyCue.waitingTension).toBe(0);
    expect(farCue.pan).toBeGreaterThanOrEqual(-0.75);
    expect(farCue.pan).toBeLessThanOrEqual(0.75);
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

  it("drives Switchboard City radio-static harmonics when cross-patched and clears when wired straight", () => {
    const state = createInitialNarrativeState(1984);
    const sim = MECHANIC_REGISTRY.switchboard_city(new SeededRng(1), state);
    const crossSnap = sim.snapshot();
    const crossCtx = extractAudioSceneContext(crossSnap, state);
    const crossPlan = computeStemTargets(createStemWeights("dissociated"), 0.8, crossCtx);
    expect(crossCtx.crossPatchedCount).toBe(4);
    expect(crossPlan.radioStaticGain).toBeGreaterThan(0);

    sim.invokeAction("wire_honest", () => {});
    const straightSnap = sim.snapshot();
    const straightCtx = extractAudioSceneContext(straightSnap, state);
    const straightPlan = computeStemTargets(createStemWeights("grounded"), 0.8, straightCtx);
    expect(straightCtx.crossPatchedCount).toBe(0);
    expect(straightPlan.radioStaticGain).toBe(0);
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
      activeEnding: "quiet_fracture" as const,
    };
    const stormSim = MECHANIC_REGISTRY.borrowed_hours(new SeededRng(9), state);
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

    // Before unlock, sampleReactivity returns a graceful synthetic coastal breath curve
    const preUnlock = audio.sampleReactivity(1 / 60);
    expect(preUnlock.live).toBe(false);
    expect(preUnlock.breath).toBeGreaterThan(0);

    audio.unlock();
    expect(audio.running).toBe(true);

    // Once unlocked and unmuted, sampleReactivity reads the live AnalyserNode (zero-allocation reuse)
    const liveFrame = audio.sampleReactivity(1 / 60);
    expect(liveFrame).toBe(preUnlock);
    expect(liveFrame.live).toBe(true);
    expect(liveFrame.bass).toBeGreaterThan(0);
    expect(audio.getStateSummary().analyserAttached).toBe(true);

    const state = createInitialNarrativeState(1984);
    const weirdScenes = [
      "borrowed_hours",
      "choir_of_machines",
      "echo_cartographer",
      "salt_and_silence",
      "switchboard_city",
      "symmetry_thief",
      "local_gravity_garden",
    ] as const;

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
    audio.triggerWelcomeBreath(0.5);
    audio.triggerSceneTransitionBloom("play", "act4", null);
    audio.playGentleNudge(0.4);
    audio.playProgressLift(0.65, -0.2);
    audio.triggerReadyLift(0.25);
    audio.playHoverDetent(0.6, 0.2);
    audio.playPaperRustle(0.7, 0.25);
    const guideRes = audio.syncMusicalGuidance(
      "play",
      "act5",
      null,
      MECHANIC_REGISTRY.local_gravity_garden(new SeededRng(99), state).snapshot().primitives,
      0.5,
      0.5,
      0.4,
      false,
      5.5,
    );
    expect(guideRes.cue.hasTarget).toBe(true);

    const summary = audio.getStateSummary();
    expect(summary.running).toBe(true);
    expect(summary.ambientIntensity).toBe(settings.ambientIntensity);
    expect(summary.activeOrbitVoices).toBe(3);
    expect(summary.musicBusActive).toBe(true);
    expect(summary.activeKey.length).toBeGreaterThan(0);

    // Setting ambientIntensity to 0 must cleanly silence ALL continuous ambient & music buses
    audio.applySettings({ ...settings, ambientIntensity: 0 });
    expect(audio.getStateSummary().ambientIntensity).toBe(0);
    expect(audio.getStateSummary().musicBusActive).toBe(false);
    audio.step(0.1);

    // Muting falls back smoothly to the synthetic coastal breath curve
    audio.applySettings({ ...settings, muted: true, ambientIntensity: 0.35 });
    expect(audio.getStateSummary().muted).toBe(true);
    expect(audio.getStateSummary().ambientIntensity).toBe(0.35);
    const mutedFrame = audio.sampleReactivity(1 / 60);
    expect(mutedFrame.live).toBe(false);
    expect(mutedFrame.breath).toBeGreaterThan(0);

    audio.dispose();
    expect(audio.running).toBe(false);
  });
});
