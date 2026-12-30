import { hz, subOf } from "@demos/audio";
import { configureTonePlayback, DropRig, HarmonicEngine, LoopVoice } from "@demos/audio/tone";
import * as Tone from "tone";
import type { MooKind, OptionalAssetManifest } from "../content/assets.ts";
import type { HighlandActionId } from "../content/audio.ts";
import { type HighlandMood, HighlandScore, type HighlandStep, type MusicalState } from "./score.ts";

interface MooFormantProfile {
  readonly durationSec: number;
  readonly pitchStartHz: number;
  readonly pitchPeakHz: number;
  readonly pitchPeakAt: number;
  readonly pitchEndHz: number;
  readonly vibratoHz: number;
  readonly vibratoDepthHz: number;
  readonly breathGain: number;
  readonly gain: number;
  readonly f1: readonly [number, number, number, number]; // [start, peak, end, Q]
  readonly f2: readonly [number, number, number, number];
  readonly f3: readonly [number, number, number, number];
}

const MOO_PROFILES: Record<MooKind, MooFormantProfile> = {
  // Warm contented "Mmm-oooo" when brushed or befriended
  happy: {
    durationSec: 0.9,
    pitchStartHz: 185,
    pitchPeakHz: 220,
    pitchPeakAt: 0.28,
    pitchEndHz: 208,
    vibratoHz: 4.8,
    vibratoDepthHz: 1.3,
    breathGain: 0.012,
    gain: 0.3,
    f1: [290, 480, 370, 1.1],
    f2: [700, 980, 790, 1.3],
    f3: [1150, 1300, 1150, 1.0],
  },
  // Short, playful questioning "Mrr-oo?" when tangled or nudged
  grumpy: {
    durationSec: 0.65,
    pitchStartHz: 196,
    pitchPeakHz: 233,
    pitchPeakAt: 0.32,
    pitchEndHz: 226,
    vibratoHz: 5.2,
    vibratoDepthHz: 1.3,
    breathGain: 0.015,
    gain: 0.28,
    f1: [300, 470, 380, 1.1],
    f2: [720, 960, 820, 1.3],
    f3: [1150, 1280, 1150, 1.0],
  },
  // Cheerful bouncy Highland "Moo-ooo!" on mower or rival bumps
  charge: {
    durationSec: 0.95,
    pitchStartHz: 175,
    pitchPeakHz: 208,
    pitchPeakAt: 0.3,
    pitchEndHz: 196,
    vibratoHz: 5.0,
    vibratoDepthHz: 1.2,
    breathGain: 0.015,
    gain: 0.3,
    f1: [290, 490, 370, 1.1],
    f2: [700, 980, 780, 1.3],
    f3: [1120, 1280, 1120, 1.0],
  },
  // Cute calf "Mrr-ooo!" for Gen 2/3 lineage calves
  calf: {
    durationSec: 0.78,
    pitchStartHz: 250,
    pitchPeakHz: 294,
    pitchPeakAt: 0.3,
    pitchEndHz: 285,
    vibratoHz: 5.4,
    vibratoDepthHz: 1.7,
    breathGain: 0.01,
    gain: 0.28,
    f1: [340, 560, 430, 1.1],
    f2: [850, 1150, 950, 1.3],
    f3: [1250, 1400, 1250, 1.0],
  },
};

function mooPitchCurve(prof: MooFormantProfile, pitchJitter: number): Float32Array<ArrayBuffer> {
  const curve = new Float32Array(new ArrayBuffer(65 * 4));
  const smooth = (x: number): number => {
    const c = Math.max(0, Math.min(1, x));
    return 0.5 - 0.5 * Math.cos(Math.PI * c);
  };
  for (let i = 0; i < curve.length; i++) {
    const u = i / (curve.length - 1);
    const rise = smooth(u / prof.pitchPeakAt);
    const fall = smooth((u - 0.68) / 0.32);
    const pitch =
      prof.pitchStartHz +
      (prof.pitchPeakHz - prof.pitchStartHz) * rise +
      (prof.pitchEndHz - prof.pitchPeakHz) * fall;
    curve[i] = pitch * pitchJitter;
  }
  return curve;
}

/** Release held voices before a new attack so Tone never drops a note with a polyphony warning. */
function playPoly(
  synth: Tone.PolySynth<Tone.Synth> | null,
  notes: Tone.Unit.Frequency | readonly Tone.Unit.Frequency[],
  duration: Tone.Unit.Time,
  time: Tone.Unit.Time,
  velocity: number,
): void {
  if (!synth) return;
  const needed = Array.isArray(notes) ? notes.length : 1;
  if (synth.activeVoices + needed > synth.maxPolyphony) synth.releaseAll(time);
  synth.triggerAttackRelease(notes as Tone.Unit.Frequency | Tone.Unit.Frequency[], duration, time, velocity);
}

const INITIAL_MOOD: HighlandMood = {
  scene: "title",
  danger: 0,
  anger: 0,
  tideLevel: 0,
  calming: false,
  raging: false,
  telegraphing: false,
  grooming: false,
  victorious: false,
};

/**
 * Live Tone.js 5-state adaptive coastal-folk soundtrack + tactile foley + expressive Highland Cow Moo
 * system for Highland Fury (ZERO human spoken voice / TTS dialogue, ZERO Stable Audio 3 sounds).
 *
 * States:
 *  1. `croft`    — windswept sea-mist bed & sparse Mixolydian coastal plucks
 *  2. `grooming` — warm offbeat folk-weird grooming groove when brushing/feeding
 *  3. `raid`     — urgent weathered-tin clatter & chord-locked mower bass tension
 *  4. `rage`     — live 2-bar `LoopVoice` + `DropRig` ultra-bass drop on Highland Rage Charge
 *  5. `fanfare`  — Seaside Fair Golden Bell victory fanfare
 *
 * Highland Cow Moos (`happy`, `grumpy`, `charge`, `calf`):
 *  - Plays optional recorded `../assets/audio/moos/moo_*.ogg` samples when present in `manifest.json`
 *  - Seamlessly falls back to a lush multi-formant procedural WebAudio vocal-tract moo synthesizer
 */
export class HighlandAudio {
  readonly score: HighlandScore;
  private mood: HighlandMood = INITIAL_MOOD;
  private muted = false;
  private started = false;
  private step = 0;
  private transportId: number | null = null;
  private latestTime = 0;
  private lastBrushTime = 0;
  private lastBlastTime = 0;
  private lastPunchTime = 0;
  private lastTinTime = 0;
  private lastMooMs = 0;
  private mooSeed = 17;

  private readonly nodes: Tone.ToneAudioNode[] = [];
  private readonly mooBuffers = new Map<MooKind, AudioBuffer>();
  private readonly activeMooSources = new Set<AudioScheduledSourceNode>();
  private readonly pendingMooTimers = new Set<ReturnType<typeof setTimeout>>();
  private mooNoiseBuffer: AudioBuffer | null = null;
  private master: Tone.Gain | null = null;
  private shade: Tone.Filter | null = null;
  private windNoise: Tone.Noise | null = null;
  private windGain: Tone.Gain | null = null;
  private windFilter: Tone.Filter | null = null;
  private bass: Tone.MonoSynth | null = null;
  private pluck: Tone.PolySynth<Tone.Synth> | null = null;
  private fanfareVoice: Tone.PolySynth<Tone.Synth> | null = null;
  private drone: Tone.PolySynth<Tone.Synth> | null = null;
  private sfx: Tone.PolySynth<Tone.Synth> | null = null;
  private sfxPunch: Tone.MembraneSynth | null = null;
  private brushSwish: Tone.NoiseSynth | null = null;
  private tinClatter: Tone.MetalSynth | null = null;
  private kick: Tone.MembraneSynth | null = null;
  private snare: Tone.NoiseSynth | null = null;
  private hat: Tone.NoiseSynth | null = null;
  private blast: Tone.NoiseSynth | null = null;
  private engineVoice: HarmonicEngine | null = null;
  private loopVoice: LoopVoice | null = null;
  private dropRig: DropRig | null = null;

  constructor(seed: number, muted = false) {
    this.score = new HighlandScore(seed);
    this.muted = muted;
  }

  get isMuted(): boolean {
    return this.muted;
  }

  get isRunning(): boolean {
    return this.started && !this.muted;
  }

  get diagnostics(): {
    bpm: number;
    state: MusicalState;
    groove: number;
    drop: number;
    occupiedSteps: number;
    mooSamplesLoaded: number;
    muted: boolean;
  } {
    return {
      bpm: this.score.tune.bpm,
      state: this.score.lastState,
      groove: Number(this.score.session.looper.grooveQuality.toFixed(2)),
      drop: Number(this.score.session.drop.drop.toFixed(2)),
      occupiedSteps: this.score.session.looper.shape.occupiedSteps.length,
      mooSamplesLoaded: this.mooBuffers.size,
      muted: this.muted,
    };
  }

  /**
   * Optional Highland cow moo sample loader (`../assets/audio/moos/moo_*.ogg`).
   * Only fetches entries present in the Zod-validated `manifest.moos` map (zero 404s when absent).
   */
  async loadOptionalMoos(manifest: OptionalAssetManifest): Promise<void> {
    if (typeof fetch !== "function") return;
    const entries = Object.entries(manifest.moos).filter(
      (entry): entry is [MooKind, string] => typeof entry[1] === "string" && entry[1].length > 0,
    );
    if (entries.length === 0) return;

    const rawCtx = Tone.getContext().rawContext as AudioContext | undefined;
    if (!rawCtx || typeof rawCtx.decodeAudioData !== "function") return;

    await Promise.all(
      entries.map(async ([kind, url]) => {
        try {
          const res = await fetch(url, { cache: "no-cache" });
          if (!res.ok) return;
          const bytes = await res.arrayBuffer();
          const decoded = await rawCtx.decodeAudioData(bytes.slice(0));
          this.mooBuffers.set(kind, decoded);
        } catch {
          // Optional moo sample unavailable — procedural formant-filtered cow moo synth takes over seamlessly.
        }
      }),
    );
  }

  /**
   * Plays an expressive Highland cow moo (`happy`, `grumpy`, `charge`, or `calf`):
   * - Uses loaded `moo_*.ogg` buffer when available (with organic pitch variation)
   * - Otherwise synthesizes a lush multi-formant procedural WebAudio bovine vocalization
   */
  playMoo(kind: MooKind, cooldownMs = 650, delayMs = 0): void {
    if (!this.started || this.muted) return;
    const nowMs = Date.now();
    if (delayMs === 0 && nowMs - this.lastMooMs < cooldownMs) return;
    if (delayMs === 0) this.lastMooMs = nowMs;

    if (delayMs > 0) {
      const rawCtx = Tone.getContext().rawContext as AudioContext | undefined;
      if (rawCtx && typeof rawCtx.createBufferSource === "function") {
        const buffer = this.mooBuffers.get(kind);
        this.mooSeed = (this.mooSeed * 1664525 + 1013904223) >>> 0;
        const pitchJitter = 0.975 + ((this.mooSeed % 1000) / 1000) * 0.05;
        if (buffer) this.playMooBuffer(buffer, kind, pitchJitter, delayMs / 1000);
        else this.playProceduralMoo(kind, pitchJitter, delayMs / 1000);
        return;
      }
      const timer = setTimeout(() => {
        this.pendingMooTimers.delete(timer);
        this.playMoo(kind, 0, 0);
      }, delayMs);
      this.pendingMooTimers.add(timer);
      return;
    }

    // Subtle organic per-moo pitch variation (±2.5%) so every cow feels individually alive
    this.mooSeed = (this.mooSeed * 1664525 + 1013904223) >>> 0;
    const pitchJitter = 0.975 + ((this.mooSeed % 1000) / 1000) * 0.05;

    const buffer = this.mooBuffers.get(kind);
    if (buffer) {
      this.playMooBuffer(buffer, kind, pitchJitter);
    } else {
      this.playProceduralMoo(kind, pitchJitter);
    }
  }

  private playMooBuffer(buffer: AudioBuffer, kind: MooKind, pitchJitter: number, delaySec = 0): void {
    try {
      const rawCtx = Tone.getContext().rawContext as AudioContext;
      const src = rawCtx.createBufferSource();
      const gain = rawCtx.createGain();
      gain.gain.value = kind === "charge" ? 0.62 : 0.58;
      src.buffer = buffer;
      src.playbackRate.value = pitchJitter;
      src.connect(gain);
      gain.connect(rawCtx.destination);
      this.activeMooSources.add(src);
      src.onended = () => {
        this.activeMooSources.delete(src);
        try {
          src.disconnect();
          gain.disconnect();
        } catch {
          // Already disconnected.
        }
      };
      src.start(rawCtx.currentTime + 0.02 + delaySec);
    } catch {
      // Ignore Web Audio sample playback issues in headless tabs.
    }
  }

  private playProceduralMoo(kind: MooKind, pitchJitter: number, delaySec = 0): void {
    try {
      const rawCtx = Tone.getContext().rawContext as AudioContext | undefined;
      if (!rawCtx || typeof rawCtx.createOscillator !== "function") return;

      const prof = MOO_PROFILES[kind];
      const t0 = rawCtx.currentTime + 0.02 + delaySec;
      const dur = prof.durationSec;
      const tPeak = t0 + dur * prof.pitchPeakAt;
      const tEnd = t0 + dur;

      // 1. Rounded harmonic voices with a gentle, cheerful pitch contour
      const oscA = rawCtx.createOscillator();
      const oscB = rawCtx.createOscillator();
      const warmOsc = rawCtx.createOscillator();
      const lfo = rawCtx.createOscillator();
      const lfoGain = rawCtx.createGain();

      const harmonics = new Float32Array([0, 1, 0.62, 0.4, 0.24, 0.14, 0.08, 0.04, 0.02]);
      const softWave = rawCtx.createPeriodicWave(new Float32Array(harmonics.length), harmonics);
      oscA.setPeriodicWave(softWave);
      oscB.setPeriodicWave(softWave);
      warmOsc.type = "sine";
      oscB.detune.value = 2;

      for (const osc of [oscA, oscB, warmOsc]) {
        osc.frequency.setValueCurveAtTime(mooPitchCurve(prof, pitchJitter), t0, dur);
      }

      lfo.type = "sine";
      lfo.frequency.value = prof.vibratoHz;
      lfoGain.gain.setValueAtTime(0, t0);
      lfoGain.gain.linearRampToValueAtTime(prof.vibratoDepthHz, tPeak);
      lfoGain.gain.linearRampToValueAtTime(prof.vibratoDepthHz * 0.5, tEnd);
      lfo.connect(lfoGain);
      lfoGain.connect(oscA.frequency);
      lfoGain.connect(oscB.frequency);

      // 2. Very soft breath beneath the warm vowel
      if (!this.mooNoiseBuffer) {
        const len = Math.max(1, Math.floor(rawCtx.sampleRate * 1.1));
        const buf = rawCtx.createBuffer(1, len, rawCtx.sampleRate);
        const ch = buf.getChannelData(0);
        let b0 = 0;
        let b1 = 0;
        for (let i = 0; i < len; i++) {
          const white = Math.random() * 2 - 1;
          b0 = 0.96 * b0 + white * 0.04;
          b1 = 0.85 * b1 + white * 0.15;
          ch[i] = (b0 + b1) * 1.4;
        }
        this.mooNoiseBuffer = buf;
      }
      const breathSrc = rawCtx.createBufferSource();
      breathSrc.buffer = this.mooNoiseBuffer;
      const breathFilter = rawCtx.createBiquadFilter();
      breathFilter.type = "bandpass";
      breathFilter.frequency.value = kind === "calf" ? 1350 : 840;
      breathFilter.Q.value = 0.8;
      const breathGain = rawCtx.createGain();
      breathGain.gain.setValueAtTime(0.001, t0);
      breathGain.gain.linearRampToValueAtTime(prof.breathGain, t0 + 0.08);
      breathGain.gain.exponentialRampToValueAtTime(0.001, tEnd);
      breathSrc.connect(breathFilter);
      breathFilter.connect(breathGain);

      // 3. Clean, broad vocal-tract formants ("Mmm-ooooh")
      const glottalMix = rawCtx.createGain();
      const oscAGain = rawCtx.createGain();
      const oscBGain = rawCtx.createGain();
      const warmGain = rawCtx.createGain();
      oscAGain.gain.value = 0.55;
      oscBGain.gain.value = 0.42;
      warmGain.gain.value = 0.22;
      oscA.connect(oscAGain);
      oscB.connect(oscBGain);
      warmOsc.connect(warmGain);
      oscAGain.connect(glottalMix);
      oscBGain.connect(glottalMix);
      warmGain.connect(glottalMix);

      const shaper = rawCtx.createGain();
      glottalMix.connect(shaper);

      const formantSum = rawCtx.createGain();
      breathGain.connect(formantSum);

      const formantSpecs: readonly [readonly [number, number, number, number], number][] = [
        [prof.f1, 1.0],
        [prof.f2, 0.45],
        [prof.f3, 0.06],
      ];
      const formantNodes: AudioNode[] = [];
      for (const [[s, pk, e, q], level] of formantSpecs) {
        const filt = rawCtx.createBiquadFilter();
        filt.type = "bandpass";
        filt.Q.value = q;
        filt.frequency.setValueAtTime(s, t0);
        filt.frequency.exponentialRampToValueAtTime(pk, tPeak);
        filt.frequency.exponentialRampToValueAtTime(e, tEnd);
        const fg = rawCtx.createGain();
        fg.gain.value = level;
        shaper.connect(filt);
        filt.connect(fg);
        fg.connect(formantSum);
        formantNodes.push(filt, fg);
      }

      // Warm nasal lowpass rolloff + organic amplitude envelope
      const warmth = rawCtx.createBiquadFilter();
      warmth.type = "lowpass";
      warmth.frequency.value = kind === "calf" ? 1750 : 1600;
      warmth.Q.value = 0;
      const env = rawCtx.createGain();
      const attack = kind === "grumpy" ? 0.07 : kind === "calf" ? 0.075 : 0.085;
      const releaseStart = dur - 0.28;
      const envelope = new Float32Array(new ArrayBuffer(129 * 4));
      for (let i = 0; i < envelope.length; i++) {
        const t = (i / (envelope.length - 1)) * dur;
        const rise = 0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, t / attack));
        const release =
          t <= releaseStart
            ? 1
            : 0.5 + 0.5 * Math.cos(Math.PI * Math.min(1, (t - releaseStart) / 0.28));
        envelope[i] = prof.gain * rise * release;
      }
      env.gain.setValueAtTime(0, t0);
      env.gain.setValueCurveAtTime(envelope, t0, dur);

      formantSum.connect(warmth);
      warmth.connect(env);
      env.connect(rawCtx.destination);

      const sources: AudioScheduledSourceNode[] = [oscA, oscB, warmOsc, lfo, breathSrc];
      for (const s of sources) {
        this.activeMooSources.add(s);
        s.start(t0);
        s.stop(tEnd + 0.03);
      }
      oscA.onended = () => {
        for (const s of sources) this.activeMooSources.delete(s);
        const all: AudioNode[] = [
          ...sources,
          lfoGain,
          breathFilter,
          breathGain,
          oscAGain,
          oscBGain,
          warmGain,
          glottalMix,
          shaper,
          formantSum,
          ...formantNodes,
          warmth,
          env,
        ];
        for (const n of all) {
          try {
            n.disconnect();
          } catch {
            // Already disconnected.
          }
        }
      };
    } catch {
      // Ignore procedural moo synthesis issues in headless tabs without Web Audio.
    }
  }

  async unlock(): Promise<void> {
    if (this.started) {
      if (!this.muted) {
        try {
          await Tone.start();
        } catch {
          // Headless / blocked AudioContext: stay silent without failing.
        }
      }
      return;
    }
    try {
      configureTonePlayback();
      await Tone.start();
      this.buildGraph();
      this.started = true;
      this.applyMute();
    } catch {
      // Headless environment without audio hardware.
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    this.applyMute();
  }

  toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  update(dt: number, mood: HighlandMood): void {
    this.mood = mood;
    const beats = this.beats;
    this.score.update(dt, beats, mood);
    if (!this.started) return;

    try {
      if (this.shade) {
        const targetHz = this.muted
          ? 180
          : Math.max(
              380,
              950 +
                mood.danger * 4200 +
                mood.anger * 2600 +
                mood.tideLevel * 600 +
                (mood.grooming ? 650 : 0) +
                (mood.victorious ? 1400 : 0) -
                (mood.calming ? 450 : 0),
            );
        this.shade.frequency.rampTo(targetHz, 0.16);
      }
      if (this.windGain && this.windFilter) {
        const windAmp = mood.victorious ? 0.025 : 0.045 + mood.tideLevel * 0.045;
        this.windGain.gain.rampTo(this.muted ? 0 : windAmp, 0.35);
        this.windFilter.frequency.rampTo(420 + mood.tideLevel * 520, 0.4);
      }
      if (this.dropRig) {
        this.dropRig.wind(this.score.session.drop.build * 0.55, this.score.tune.root + 12);
      }
    } catch {
      // Ignore Web Audio ramp jitter in throttled tabs.
    }
  }

  trigger(id: HighlandActionId, strength = 1, lift = 0): void {
    const plan = this.score.trigger(id, this.beats, strength, lift);
    if (id === "rageCharge") {
      this.score.session.unleash();
    }
    if (!this.started || this.muted || !this.sfx) return;

    try {
      const now = Tone.immediate() + 0.012 + plan.delay;

      if (id === "brush" && this.brushSwish) {
        const t = Math.max(now, this.lastBrushTime + 0.04);
        this.lastBrushTime = t;
        this.brushSwish.triggerAttackRelease("16n", t, 0.62 * plan.strength);
        if (lift >= 1 && this.sfx) {
          const pent = [0, 2, 4, 7, 9, 12];
          const step = pent[Math.min(pent.length - 1, Math.round(lift))]!;
          playPoly(this.sfx, hz(this.score.tune.root + 12 + step), "16n", t + 0.03, 0.24);
        }
      }

      if (id === "snort" && this.sfxPunch && this.brushSwish) {
        const t = Math.max(now, this.lastPunchTime + 0.04);
        this.lastPunchTime = t;
        this.sfxPunch.triggerAttackRelease(hz(this.score.tune.root + 3), "16n", t, 0.52);
        this.brushSwish.triggerAttackRelease("32n", t + 0.04, 0.35);
        return;
      }

      if (id === "rageCharge" && this.dropRig) {
        this.dropRig.hit(now, subOf(this.score.tune.root), 0.94);
      }

      if (id === "shotgunBlast" && this.blast && this.sfxPunch) {
        const t = Math.max(now, this.lastBlastTime + 0.035, this.lastPunchTime + 0.035);
        this.lastBlastTime = t;
        this.lastPunchTime = t;
        this.blast.triggerAttackRelease("16n", t, 0.8 * plan.strength);
        this.sfxPunch.triggerAttackRelease(hz(plan.notes[0] ?? this.score.tune.root), "8n", t, 0.88);
        return;
      }

      if ((id === "mowerBonk" || id === "rivalCrash") && this.tinClatter) {
        const tt = Math.max(now, this.lastTinTime + 0.04);
        this.lastTinTime = tt;
        this.tinClatter.triggerAttackRelease("32n", tt, 0.45 * plan.strength);
      }

      if ((id === "hurt" || id === "mowerBonk" || id === "rivalCrash") && this.sfxPunch) {
        const t = Math.max(now, this.lastPunchTime + 0.035);
        this.lastPunchTime = t;
        this.sfxPunch.triggerAttackRelease(hz(plan.notes[0] ?? this.score.tune.root), "8n", t, 0.82);
      }

      const dur = id === "win" || id === "gateOpen" ? "4n" : id === "shotgunWarn" ? "16n" : "8n";
      for (const [idx, midi] of plan.notes.entries()) {
        playPoly(this.sfx, hz(midi), dur, now + idx * 0.032, 0.42 * plan.strength);
      }
    } catch {
      // Never allow audio scheduling jitter to disrupt simulation.
    }
  }

  /**
   * Fires a resonant 3-part harmonic Highland cow MOO SHOCKWAVE chorus!
   * Plays layered warm tenor (`charge`), warm alto (`happy`), and high soprano (`calf`) cow moos
   * (using zoto's recorded `moo_*.ogg` samples when loaded, or our 3-formant vocal-tract synthesizer).
   * Strictly ZERO human spoken voice.
   */
  playHerdMooChorus(cowCount = 3): void {
    if (!this.started || this.muted) return;
    // Bypass per-kind cooldown cleanly by staggering 3 distinct harmonic moo parts!
    this.playMoo("charge", 0);
    this.playMoo("happy", 65);
    this.playMoo("calf", 130);
    if (cowCount >= 5) {
      this.playMoo("grumpy", 190);
    }
    try {
      const now = Tone.immediate() + 0.02;
      if (this.dropRig) {
        this.dropRig.hit(now, subOf(this.score.tune.root), 0.78);
      }
      if (this.fanfareVoice) {
        const root = this.score.tune.root + 12;
        playPoly(this.fanfareVoice, [hz(root), hz(root + 7), hz(root + 12)], "4n", now + 0.04, 0.45);
      }
    } catch {
      // Ignore Web Audio jitter.
    }
  }

  /** Crisp 60 fps blue-gold Static Puffball wool-lightning zap crackle! */
  playStaticZap(): void {
    if (!this.started || this.muted) return;
    try {
      const now = Tone.immediate() + 0.01;
      if (this.tinClatter) {
        const t = Math.max(now, this.lastTinTime + 0.035);
        this.lastTinTime = t;
        this.tinClatter.triggerAttackRelease("64n", t, 0.5);
      }
      if (this.sfx) {
        const r = this.score.tune.root + 24;
        playPoly(this.sfx, hz(r), "32n", now, 0.36);
        playPoly(this.sfx, hz(r + 7), "32n", now + 0.03, 0.32);
      }
    } catch {
      // Ignore Web Audio jitter.
    }
  }

  /** Quirky eccentric Judge-o-Matic brass flank-trumpet toot (procedural only, zero voice!). */
  playTrumpetToot(): void {
    if (!this.started || this.muted || !this.fanfareVoice) return;
    try {
      const now = Tone.immediate() + 0.01;
      const root = this.score.tune.root + 5;
      playPoly(this.fanfareVoice, [hz(root), hz(root + 4)], "16n", now, 0.34);
      playPoly(this.fanfareVoice, [hz(root + 7), hz(root + 11)], "8n", now + 0.14, 0.4);
    } catch {
      // Ignore Web Audio jitter.
    }
  }

  /** Bright organic-weird folk sparkle chime when a Highland cow awakens or inherits a mutation! */
  playMutationChime(): void {
    if (!this.started || this.muted || !this.pluck) return;
    try {
      const now = Tone.immediate() + 0.01;
      const r = this.score.tune.root + 12;
      const notes = [r, r + 4, r + 7, r + 14];
      for (let i = 0; i < notes.length; i++) {
        playPoly(this.pluck, hz(notes[i]!), "8n", now + i * 0.055, 0.55);
      }
    } catch {
      // Ignore Web Audio jitter.
    }
  }

  /** Boinging brass coil spring snap when breaking Lord Archibald's Judge-o-Matic Carriage! */
  playBossSpringSnap(): void {
    if (!this.started || this.muted) return;
    try {
      const now = Tone.immediate() + 0.01;
      if (this.tinClatter) {
        const t = Math.max(now, this.lastTinTime + 0.04);
        this.lastTinTime = t;
        this.tinClatter.triggerAttackRelease("16n", t, 0.72);
      }
      if (this.sfxPunch) {
        const t = Math.max(now, this.lastPunchTime + 0.04);
        this.lastPunchTime = t;
        this.sfxPunch.triggerAttackRelease(hz(this.score.tune.root - 5), "8n", t, 0.9);
      }
      if (this.sfx) {
        const r = this.score.tune.root + 7;
        playPoly(this.sfx, hz(r), "16n", now, 0.55);
        playPoly(this.sfx, hz(r + 12), "8n", now + 0.05, 0.52);
      }
    } catch {
      // Ignore Web Audio jitter.
    }
  }

  /** Soft wooden click when swapping tactile brushes (`1` / `2` / `3`). */
  playBrushSwap(): void {
    if (!this.started || this.muted || !this.brushSwish) return;
    try {
      const now = Math.max(Tone.immediate() + 0.01, this.lastBrushTime + 0.04);
      this.lastBrushTime = now;
      this.brushSwish.triggerAttackRelease("32n", now, 0.35);
    } catch {
      // Ignore Web Audio jitter.
    }
  }

  dispose(): void {
    for (const timer of this.pendingMooTimers) clearTimeout(timer);
    this.pendingMooTimers.clear();
    for (const src of this.activeMooSources) {
      try {
        src.stop();
        src.disconnect();
      } catch {
        // Already stopped.
      }
    }
    this.activeMooSources.clear();
    this.mooBuffers.clear();
    this.mooNoiseBuffer = null;

    if (this.transportId !== null) {
      try {
        const transport = Tone.getTransport();
        transport.clear(this.transportId);
        transport.stop();
      } catch {
        // Ignore teardown issues when AudioContext was never initialized.
      }
      this.transportId = null;
    }
    try {
      this.windNoise?.stop();
    } catch {
      // Ignore already-stopped noise source.
    }
    this.engineVoice?.dispose();
    this.loopVoice?.dispose();
    this.dropRig?.dispose();
    for (const node of this.nodes) {
      try {
        node.dispose();
      } catch {
        // Ignore already-disposed nodes.
      }
    }
    this.nodes.length = 0;
    this.engineVoice = null;
    this.loopVoice = null;
    this.dropRig = null;
    this.master = null;
    this.shade = null;
    this.windNoise = null;
    this.windGain = null;
    this.windFilter = null;
    this.bass = null;
    this.pluck = null;
    this.fanfareVoice = null;
    this.drone = null;
    this.sfx = null;
    this.sfxPunch = null;
    this.brushSwish = null;
    this.tinClatter = null;
    this.kick = null;
    this.snare = null;
    this.hat = null;
    this.blast = null;
    this.started = false;
  }

  private get beats(): number {
    if (!this.started) return 0;
    try {
      const transport = Tone.getTransport();
      return transport.state === "started" ? Math.max(0, transport.getTicksAtTime(Tone.immediate()) / transport.PPQ) : 0;
    } catch {
      return 0;
    }
  }

  private applyMute(): void {
    if (!this.master) return;
    this.master.gain.rampTo(this.muted ? 0 : 0.72, 0.06);
  }

  private buildGraph(): void {
    const keep = <T extends Tone.ToneAudioNode>(node: T): T => {
      this.nodes.push(node);
      return node;
    };
    const limiter = keep(new Tone.Limiter(-2).toDestination());
    this.master = keep(new Tone.Gain(this.muted ? 0 : 0.72).connect(limiter));
    this.shade = keep(new Tone.Filter(1800, "lowpass", -12).connect(this.master));
    const echo = keep(new Tone.FeedbackDelay({ delayTime: "8n.", feedback: 0.24, wet: 0.24 }).connect(this.master));

    // Organic coastal sea-mist wind bed
    this.windFilter = keep(new Tone.Filter(520, "bandpass", -12).connect(this.master));
    this.windFilter.Q.value = 0.85;
    this.windGain = keep(new Tone.Gain(this.muted ? 0 : 0.05).connect(this.windFilter));
    this.windNoise = keep(new Tone.Noise("pink").connect(this.windGain));
    this.windNoise.start();

    this.bass = keep(
      new Tone.MonoSynth({
        oscillator: { type: "triangle" },
        filter: { type: "lowpass", rolloff: -12, Q: 2.0 },
        envelope: { attack: 0.01, decay: 0.2, sustain: 0.35, release: 0.14 },
        filterEnvelope: { attack: 0.008, decay: 0.16, sustain: 0.22, release: 0.1, baseFrequency: 160, octaves: 2.0 },
        volume: -10,
      }).connect(this.shade),
    );

    this.pluck = keep(
      new Tone.PolySynth({
        voice: Tone.Synth,
        maxPolyphony: 12,
        options: {
          oscillator: { type: "triangle8" },
          envelope: { attack: 0.006, decay: 0.18, sustain: 0.06, release: 0.24 },
        },
      }).connect(this.shade),
    );
    this.pluck.volume.value = -13;
    this.pluck.connect(echo);

    this.fanfareVoice = keep(
      new Tone.PolySynth({
        voice: Tone.Synth,
        maxPolyphony: 12,
        options: {
          oscillator: { type: "sawtooth4" },
          envelope: { attack: 0.012, decay: 0.24, sustain: 0.22, release: 0.36 },
        },
      }).connect(this.shade),
    );
    this.fanfareVoice.volume.value = -12;
    this.fanfareVoice.connect(echo);

    this.drone = keep(
      new Tone.PolySynth({
        voice: Tone.Synth,
        maxPolyphony: 12,
        options: {
          oscillator: { type: "sine" },
          envelope: { attack: 0.45, decay: 0.6, sustain: 0.52, release: 1.3 },
        },
      }).connect(this.shade),
    );
    this.drone.volume.value = -21;

    this.sfx = keep(
      new Tone.PolySynth({
        voice: Tone.Synth,
        maxPolyphony: 16,
        options: {
          oscillator: { type: "triangle" },
          envelope: { attack: 0.004, decay: 0.15, sustain: 0.05, release: 0.18 },
        },
      }).connect(this.master),
    );
    this.sfx.volume.value = -8;
    this.sfx.connect(echo);

    this.sfxPunch = keep(
      new Tone.MembraneSynth({
        pitchDecay: 0.035,
        octaves: 3.5,
        envelope: { attack: 0.002, decay: 0.2, sustain: 0, release: 0.05 },
        volume: -9,
      }).connect(this.master),
    );

    const brushBand = keep(new Tone.Filter(1450, "bandpass", -12).connect(this.master));
    brushBand.Q.value = 1.4;
    this.brushSwish = keep(
      new Tone.NoiseSynth({
        noise: { type: "pink" },
        envelope: { attack: 0.015, decay: 0.13, sustain: 0 },
        volume: -10,
      }).connect(brushBand),
    );

    const tinBand = keep(new Tone.Filter(2100, "bandpass", -12).connect(this.master));
    tinBand.Q.value = 2.0;
    this.tinClatter = keep(
      new Tone.MetalSynth({
        envelope: { attack: 0.001, decay: 0.085, release: 0.03 },
        harmonicity: 5.2,
        modulationIndex: 22,
        resonance: 1800,
        octaves: 1.2,
        volume: -16,
      }).connect(tinBand),
    );

    this.kick = keep(
      new Tone.MembraneSynth({
        pitchDecay: 0.03,
        octaves: 4,
        envelope: { attack: 0.001, decay: 0.22, sustain: 0, release: 0.04 },
        volume: -9,
      }).connect(this.master),
    );
    const snareBand = keep(new Tone.Filter(1650, "bandpass", -12).connect(this.master));
    this.snare = keep(
      new Tone.NoiseSynth({
        noise: { type: "white" },
        envelope: { attack: 0.001, decay: 0.11, sustain: 0 },
        volume: -15,
      }).connect(snareBand),
    );
    const hatHigh = keep(new Tone.Filter(6800, "highpass", -12).connect(this.master));
    this.hat = keep(
      new Tone.NoiseSynth({
        noise: { type: "white" },
        envelope: { attack: 0.001, decay: 0.04, sustain: 0 },
        volume: -20,
      }).connect(hatHigh),
    );
    const blastLow = keep(new Tone.Filter(880, "lowpass", -12).connect(this.master));
    this.blast = keep(
      new Tone.NoiseSynth({
        noise: { type: "brown" },
        envelope: { attack: 0.002, decay: 0.18, sustain: 0 },
        volume: -7,
      }).connect(blastLow),
    );

    this.engineVoice = new HarmonicEngine(
      this.score.tune,
      {
        envelope: { attack: 0.008, decay: 0.16, sustain: 0.38, release: 0.1 },
        filterEnvelope: { decay: 0.14, octaves: 1.8 },
        distortion: 0.28,
      },
      this.shade,
      [echo],
    );
    this.loopVoice = new LoopVoice(this.shade, echo);
    this.dropRig = new DropRig(this.score.tune, this.master, this.shade);

    const transport = Tone.getTransport();
    transport.stop().cancel(0);
    transport.bpm.value = this.score.tune.bpm;
    transport.position = 0;
    this.step = 0;
    this.latestTime = 0;
    this.transportId = transport.scheduleRepeat(
      (due) => {
        const time = Math.max(due, Tone.immediate() + 0.02);
        if (time <= this.latestTime) return;
        if (due < Tone.immediate() - 0.08) return;
        this.latestTime = time;
        const stepData = this.score.at(this.step++, this.mood);
        this.playStep(stepData, time);
      },
      "16n",
      0,
    );
    transport.start("+0.05");
  }

  private playStep(s: HighlandStep, time: number): void {
    if (this.muted) return;
    const beat = 60 / this.score.tune.bpm;
    const sixteenth = beat * 0.25;
    if (s.kick > 0 && this.kick) {
      this.kick.triggerAttackRelease(hz(this.score.tune.root), 0.16, time, s.kick);
    }
    if (s.snare > 0 && this.snare) {
      this.snare.triggerAttackRelease(0.1, time, s.snare);
    }
    if (s.hat > 0 && this.hat) {
      this.hat.triggerAttackRelease(0.035, time, s.hat);
    }
    if (s.tinClatter > 0 && this.tinClatter) {
      const tt = Math.max(time, this.lastTinTime + 0.04);
      this.lastTinTime = tt;
      this.tinClatter.triggerAttackRelease("32n", tt, s.tinClatter * 0.35);
    }
    if (s.bass && this.bass) {
      this.bass.filterEnvelope.baseFrequency = Math.min(2600, s.cutoffHz * 0.45);
      this.bass.triggerAttackRelease(hz(s.bass.midi), beat * 0.36, time, s.bass.strength);
    }
    if (s.pluck && this.pluck) {
      playPoly(this.pluck, hz(s.pluck.midi), beat * 0.26, time, s.pluck.strength);
    }
    if (s.fanfare && this.fanfareVoice) {
      playPoly(this.fanfareVoice, hz(s.fanfare.midi), beat * 0.42, time, s.fanfare.strength);
    }
    if (s.drone && this.drone) {
      playPoly(this.drone, s.drone.map(hz), beat * 3.6, time, 0.52);
    }
    if (s.engine && this.engineVoice) {
      this.engineVoice.play(s.engine, time, sixteenth);
    }
    if (s.groove?.loop && this.loopVoice) {
      this.loopVoice.play(s.groove.loop, time, beat);
    }
    if (s.groove?.sub && this.dropRig) {
      this.dropRig.play(s.groove.sub, time, beat);
    }
  }
}
